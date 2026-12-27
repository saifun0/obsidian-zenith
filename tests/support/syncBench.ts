import type { ModuleFs } from '../../src/core/moduleFs';
import type { FileEntity, SyncPlanItem } from '../../src/modules/sync/fileSyncTypes';
import { PrevSyncStore } from '../../src/modules/sync/services/prevSyncStore';
import {
    RemoteChangedError,
    type ExpectedVersion,
    type SyncRemote,
} from '../../src/modules/sync/services/remotes/types';
import {
    KeptListing,
    type ListingChange,
} from '../../src/modules/sync/services/remotes/keptListing';
import { SyncEngine, type EngineOptions } from '../../src/modules/sync/services/SyncEngine';
import type { SyncPaths } from '../../src/modules/sync/syncTypes';
import type { PathChange } from '../../src/modules/sync/services/renames';
import { MemoryBaseStore } from './memoryBaseStore';

/**
 * A bench for the sync engine: a server in memory, a few devices with vaults of
 * their own, and a random but repeatable life for all of them.
 *
 * A mistake in sync deletes notes, and it hides in the order things happen, not
 * in any one function. So the bench runs the real engine and checks what a
 * person would: see `World.verify`.
 *
 * Every line typed is unique, which is what makes "nothing was lost" checkable:
 * a line that nobody deleted must be somewhere when it is all over.
 */

const PLUGIN_DIR = '.obsidian/plugins/zenith';

export const benchPaths: SyncPaths = {
    root: `${PLUGIN_DIR}/sync`,
    outboxDir: `${PLUGIN_DIR}/sync/outbox`,
    outbox: (id) => `${PLUGIN_DIR}/sync/outbox/${id}.json`,
    baseDir: (self) => `${PLUGIN_DIR}/sync/base/${self}`,
    base: (self, peer) => `${PLUGIN_DIR}/sync/base/${self}/${peer}.json`,
    local: (id) => `${PLUGIN_DIR}/sync/local/${id}.json`,
    prev: (device, remote) => `${PLUGIN_DIR}/sync/prev/${device}/${remote}.json`,
    journal: (id) => `${PLUGIN_DIR}/sync/journal/${id}.jsonl`,
};

const encode = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const decode = (data: ArrayBuffer) => new TextDecoder().decode(data);

/** mulberry32: small, and the same run for the same seed everywhere. */
export class Rng {
    constructor(private state: number) {}
    next(): number {
        this.state = (this.state + 0x6d2b79f5) | 0;
        let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    int(limit: number): number {
        return Math.floor(this.next() * limit);
    }
    chance(p: number): boolean {
        return this.next() < p;
    }
    pick<T>(from: readonly T[]): T {
        return from[this.int(from.length)];
    }
}

// ── A vault ──────────────────────────────────────────

interface LocalFile {
    data: ArrayBuffer;
    mtime: number;
}

export class MemoryVault implements ModuleFs {
    readonly files = new Map<string, LocalFile>();
    /** The vault as Obsidian's own index has it, which may be a moment behind. */
    index: { path: string; size: number; mtime: number }[] = [];
    /** What sync sent to the trash. A person's own deletion does not go here. */
    readonly trash: { path: string; text: string }[] = [];

    constructor(private readonly clock: () => number) {}

    private clean = (path: string) => path.replace(/^\/+|\/+$/g, '');
    private under(path: string): string[] {
        const root = this.clean(path);
        return [...this.files.keys()].filter(
            (f) => !root || f === root || f.startsWith(`${root}/`)
        );
    }

    text(path: string): string {
        const file = this.files.get(path);
        return file ? decode(file.data) : '';
    }
    put(path: string, text: string): void {
        this.files.set(path, { data: encode(text), mtime: this.clock() });
    }
    /** Obsidian catches up with the disk. */
    reindex(): void {
        this.index = this.notes().map((path) => {
            const { data, mtime } = this.files.get(path)!;
            return { path, size: data.byteLength, mtime };
        });
    }
    notes(): string[] {
        return [...this.files.keys()].filter((f) => !f.startsWith('.obsidian/')).sort();
    }

    exists = async (path: string) => this.under(path).length > 0;
    read = async (path: string) => this.text(this.clean(path));
    write = async (path: string, data: string) => this.put(this.clean(path), data);
    listFolders = async () => [];
    listFiles = async (path: string) => {
        const root = `${this.clean(path)}/`;
        return this.under(path)
            .filter((f) => f.startsWith(root) && !f.slice(root.length).includes('/'))
            .map((f) => f.slice(root.length));
    };
    mkdirp = async () => undefined;
    removeDir = async () => undefined;
    removeFile = async (path: string) => void this.files.delete(this.clean(path));
    stat = async (path: string) => {
        const file = this.files.get(this.clean(path));
        if (!file) return null;
        return { type: 'file' as const, ctime: 0, mtime: file.mtime, size: file.data.byteLength };
    };
    readBinary = async (path: string) => {
        const file = this.files.get(this.clean(path));
        if (!file) throw new Error(`no such file: ${path}`);
        return file.data;
    };
    writeBinary = async (path: string, data: ArrayBuffer) =>
        void this.files.set(this.clean(path), { data, mtime: this.clock() });
    rename = async (from: string, to: string) => {
        const file = this.files.get(this.clean(from));
        if (!file || this.files.has(this.clean(to))) throw new Error(`cannot rename: ${from}`);
        this.files.delete(this.clean(from));
        this.files.set(this.clean(to), file);
    };
    trashFile = async (path: string) => {
        const key = this.clean(path);
        if (!this.files.has(key)) return;
        this.trash.push({ path: key, text: this.text(key) });
        this.files.delete(key);
    };
    walk = async (path: string) => this.under(path);
}

// ── A server ─────────────────────────────────────────

interface Stored {
    data: ArrayBuffer;
    rev: number;
    mtimeCli: number;
    mtimeSvr: number;
    id: string;
}

/** What a server can say of a renamed file: nothing, its contents, or that it is the same one. */
export type Knows = 'nothing' | 'hash' | 'id';

/** What can go wrong with a request. `lost-reply`: done, but we never heard. */
export type Fault = 'refused' | 'lost-reply';

export class MemoryServer {
    readonly objects = new Map<string, Stored>();
    /** Everything that ever happened to a path, in order: what a cursor points into. */
    private readonly journal: string[] = [];
    private rev = 0;

    constructor(
        private readonly clock: () => number,
        /** Waited on before every request: where other devices get to act. */
        private readonly turn: () => Promise<void>,
        private readonly fault: (op: string) => Fault | null,
        private readonly knows: Knows = 'nothing'
    ) {}

    text(key: string): string {
        const object = this.objects.get(key);
        return object ? decode(object.data) : '';
    }

    private entity(key: string, o: Stored): FileEntity {
        return {
            key,
            size: o.data.byteLength,
            mtimeCli: o.mtimeCli,
            mtimeSvr: o.mtimeSvr,
            etag: `r${o.rev}`,
            ...(this.knows === 'nothing' ? {} : { hash: `#${decode(o.data)}` }),
            ...(this.knows === 'id' ? { id: o.id } : {}),
        };
    }

    /** One request: its turn, what it does, and what may go wrong around it. */
    private async request<T>(op: string, act: () => T): Promise<T> {
        await this.turn();
        const fault = this.fault(op);
        if (fault === 'refused') throw new Error('429 too many requests');
        const result = act();
        if (fault === 'lost-reply') throw new Error('connection reset');
        return result;
    }

    /** As Dropbox does it: the condition is judged when the write lands. */
    private expect(key: string, expected?: ExpectedVersion): void {
        const object = this.objects.get(key);
        if (!expected || !object) return;
        if (expected === 'absent' || expected.etag !== `r${object.rev}`)
            throw new RemoteChangedError();
    }

    /** What a server answers to "what changed since": each path once, as it is now. */
    private since(cursor: number): ListingChange[] {
        return [...new Set(this.journal.slice(cursor))].map((key) => {
            const object = this.objects.get(key);
            return object
                ? { kind: 'file', key, file: this.entity(key, object) }
                : { kind: 'gone', key };
        });
    }

    /** With `kept`, a server that is asked for changes, as Dropbox is. */
    connect(kept?: KeptListing): SyncRemote {
        const all = () => [...this.objects].map(([key, object]) => this.entity(key, object));
        const remote = { ...this.whole(all), ...this.known() };
        if (!kept) return remote;
        return {
            ...remote,
            changed: () => this.request('list', () => this.journal.length > Number(kept.cursor)),
            list: (fresh) =>
                this.request('list', () => {
                    const cursor = fresh ? null : kept.cursorFor('bench', 0);
                    const next = String(this.journal.length);
                    if (cursor === null) kept.replace('bench', all(), next, 0);
                    else kept.apply(this.since(Number(cursor)), next);
                    return kept.all();
                }),
        };
    }

    private known(): Partial<SyncRemote> {
        if (this.knows === 'nothing') return {};
        const hashOf = async (data: ArrayBuffer) => `#${decode(data)}`;
        if (this.knows === 'hash') return { hashOf };
        return {
            hashOf,
            move: (from, to) =>
                this.request('move', () => {
                    const object = this.objects.get(from);
                    if (!object || this.objects.has(to)) throw new RemoteChangedError();
                    // The same file, and yet another version of it.
                    const moved = { ...object, rev: ++this.rev, mtimeSvr: this.clock() };
                    this.objects.delete(from);
                    this.objects.set(to, moved);
                    this.journal.push(from, to);
                    return this.entity(to, moved);
                }),
        };
    }

    private whole(all: () => FileEntity[]): SyncRemote {
        return {
            kind: 'dropbox',
            guardsWrites: true,
            id: 'bench',
            checkConnection: async () => ({ ok: true }),
            list: () => this.request('list', all),
            stat: (key) =>
                this.request('stat', () => {
                    const object = this.objects.get(key);
                    return object ? this.entity(key, object) : null;
                }),
            readBinary: (key) =>
                this.request('read', () => {
                    const object = this.objects.get(key);
                    if (!object) throw new Error(`409 not_found: ${key}`);
                    return object.data;
                }),
            write: (key, data, mtimeCli, expected) =>
                this.request('write', () => {
                    this.expect(key, expected);
                    const rev = ++this.rev;
                    const id = this.objects.get(key)?.id ?? `id${rev}`;
                    const object = { data, rev, mtimeCli, mtimeSvr: this.clock(), id };
                    this.objects.set(key, object);
                    this.journal.push(key);
                    return this.entity(key, object);
                }),
            remove: (key, expected) =>
                this.request('remove', () => {
                    this.expect(key, expected);
                    this.objects.delete(key);
                    this.journal.push(key);
                }),
        };
    }
}

// ── A world with a few devices in it ─────────────────

export interface WorldOptions {
    seed: number;
    devices?: number;
    steps?: number;
    /** Runs overlap, and people type while they go on. */
    overlap?: boolean;
    /** How often a request fails. */
    faults?: number;
    conflictAction?: EngineOptions['conflictAction'];
    /** Without the last agreed text of each note, as after the system cleared it. */
    noBases?: boolean;
    /**
     * Runs that ask the server only for changes and glance at Obsidian's index,
     * which lags; a note somebody has just typed in is left alone.
     */
    quick?: boolean;
    /** Files are renamed as often as they are edited, on a server that knows this much of it. */
    renames?: Knows;
}

interface Device {
    name: string;
    vault: MemoryVault;
    bases?: MemoryBaseStore;
    kept?: KeptListing;
    /** What Obsidian said was renamed; gone when it is restarted. */
    pathChanges: PathChange[];
    walked?: boolean;
    /** The note being typed in, and since when it is not. */
    typing?: { path: string; until: number };
}

const PATHS = [
    'Inbox.md',
    'Journal/2026-09-24.md',
    'Journal/2026-09-25.md',
    'Projects/Move.md',
    'a.txt',
];

export class World {
    readonly devices: Device[];
    readonly server: MemoryServer;
    readonly log: string[] = [];
    /** Notes merged into one, and notes left as two. */
    merges = 0;
    copies = 0;
    /** Files that arrived under a new name instead of being made anew. */
    followed = 0;
    now = Date.UTC(2026, 8, 24, 9, 0, 0);

    private readonly rng: Rng;
    private readonly waiting: (() => void)[] = [];
    private readonly typed = new Set<string>();
    /** Lines a person removed, by an edit or along with their note. */
    private readonly dropped = new Set<string>();
    /** Paths a person deleted or renamed away, on any device. */
    private readonly removed = new Set<string>();
    private readonly created = new Set<string>();
    private quiet = false;
    private lines = 0;

    constructor(private readonly opts: WorldOptions) {
        this.rng = new Rng(opts.seed);
        this.devices = Array.from({ length: opts.devices ?? 2 }, (_, i) => ({
            name: `dev${'ABC'[i]}`,
            vault: new MemoryVault(() => this.now),
            bases: opts.noBases ? undefined : new MemoryBaseStore(),
            kept: opts.quick ? new KeptListing() : undefined,
            pathChanges: [],
        }));
        this.server = new MemoryServer(
            () => this.now,
            () => new Promise((resolve) => this.waiting.push(resolve)),
            (op) => {
                if (this.quiet || !this.rng.chance(opts.faults ?? 0)) return null;
                const writes = op === 'write' || op === 'remove' || op === 'move';
                return writes && this.rng.chance(0.5) ? 'lost-reply' : 'refused';
            },
            opts.renames
        );
    }

    // ── What people do ───────────────────────────────

    private newLine(): string {
        const line = `line-${++this.lines}`;
        this.typed.add(line);
        return line;
    }

    private drop(text: string, except = ''): void {
        const kept = new Set(except.split('\n'));
        for (const line of text.split('\n')) if (!kept.has(line)) this.dropped.add(line);
    }

    /** One thing one person does on one device. */
    act(device: Device): void {
        this.now += 1000 + this.rng.int(60_000);
        const { vault, name } = device;
        const have = vault.notes();
        const what = have.length === 0 ? 0 : this.rng.int(this.opts.renames ? 14 : 10);

        if (what < 3) {
            const path = this.rng.pick(PATHS);
            if (vault.files.has(path)) return this.append(device, path);
            vault.put(path, [this.newLine(), this.newLine()].join('\n'));
            this.created.add(path);
            this.log.push(`${name} создаёт ${path}: ${vault.text(path).replace('\n', ', ')}`);
        } else if (what < 7) {
            this.append(device, this.rng.pick(have));
        } else if (what < 8) {
            const path = this.rng.pick(have);
            const before = vault.text(path);
            const lines = before.split('\n');
            lines[this.rng.int(lines.length)] = this.newLine();
            vault.put(path, lines.join('\n'));
            this.drop(before, vault.text(path));
            this.log.push(`${name} правит ${path}: ${lines.join(', ')}`);
        } else if (what < 9) {
            const path = this.rng.pick(have);
            this.drop(vault.text(path));
            this.removed.add(path);
            vault.files.delete(path);
            this.log.push(`${name} удаляет ${path}`);
        } else {
            const from = this.rng.pick(have);
            const to = from.replace(/(\.\w+)$/, ` ${this.rng.int(3)}$1`);
            const file = vault.files.get(from);
            if (!file || vault.files.has(to)) return;
            vault.files.delete(from);
            vault.files.set(to, file);
            this.removed.add(from);
            this.created.add(to);
            device.pathChanges.push({ from, to });
            // Obsidian was closed, or restarted before anything was synced.
            if (this.opts.renames && this.rng.chance(0.2)) device.pathChanges = [];
            this.log.push(`${name} переименовывает ${from} в ${to}`);
        }
    }

    private append(device: Device, path: string): void {
        const line = this.newLine();
        device.vault.put(path, `${device.vault.text(path)}\n${line}`);
        device.typing = { path, until: this.now + 1000 };
        this.log.push(`${device.name} дописывает ${path}: ${line}`);
    }

    // ── Runs ─────────────────────────────────────────

    /** The real engine, set up the way the plugin does it. */
    engineOf(
        name: string,
        vault: MemoryVault,
        remote: SyncRemote,
        more: Partial<EngineOptions> = {}
    ): SyncEngine {
        return new SyncEngine(vault, remote, new PrevSyncStore(vault, benchPaths), name, {
            localRoot: '',
            includeConfigDir: false,
            configDir: '.obsidian',
            userExcludes: [],
            pluginDir: PLUGIN_DIR,
            carrySettings: false,
            conflictAction: this.opts.conflictAction ?? 'smart',
            protectModifyRatio: 1,
            maxFileSize: 0,
            concurrency: 3,
            deviceLabel: name,
            ...more,
        });
    }

    /** A run, as the plugin makes one. How many items it had to deal with. */
    async sync(device: Device, signal?: AbortSignal): Promise<number> {
        try {
            const { name, vault, bases, kept } = device;
            const engine = this.engineOf(name, vault, this.server.connect(kept), {
                bases,
                ...(this.opts.renames ? { pathChanges: () => device.pathChanges } : {}),
                ...(kept
                    ? {
                          index: () => vault.index,
                          busy: (path) =>
                              device.typing?.path === path && this.now < device.typing.until,
                      }
                    : {}),
            });
            // Obsidian sees most edits at once, and some only later.
            if (kept && (this.quiet || this.rng.chance(0.7))) vault.reindex();
            const quick = !!kept && !!device.walked && this.rng.chance(0.8);
            const plan = await engine.plan(this.now, { quick });
            device.walked = true;
            const todo = plan.items.filter((i) => i.decision !== 'equal');
            const line = ({ key, decision, renamed: r }: SyncPlanItem) =>
                `${key} ${decision}${r ? ` (здесь ${r.local}, там ${r.remote})` : ''}`;
            this.log.push(`${device.name} начинает: ${todo.map(line).join('; ') || 'нечего'}`);
            for (const { key, renamed } of todo) {
                if (!renamed) continue;
                this.followed++;
                // Two names for one file: the one that lost is nobody's loss.
                for (const old of [renamed.local, renamed.remote]) {
                    if (old !== key) this.removed.add(old);
                }
            }
            const onlySend = !!kept && !this.quiet && this.rng.chance(0.1);
            const result = await engine.apply(plan, { force: true, signal, onlySend });
            if (result.failed.length > 0) kept?.forget();
            await engine.keepAgreed();
            this.merges += result.merges.filter((m) => m.outcome === 'merged').length;
            this.copies += result.merges.filter((m) => m.outcome === 'kept_both').length;
            for (const f of result.failed)
                this.log.push(`${device.name} не вышло ${f.key}: ${f.error}`);
            return plan.actionable + result.failed.length + result.pending.length;
        } catch (err) {
            this.log.push(
                `${device.name} прервано: ${err instanceof Error ? err.message : String(err)}`
            );
            return 1;
        }
    }

    /** Let requests through one at a time, in an order the seed decides. */
    private async drive(runs: Promise<unknown>[]): Promise<void> {
        let going = runs.length;
        for (const run of runs) void run.finally(() => going--);
        while (going > 0) {
            await new Promise((resolve) => setImmediate(resolve));
            if (this.waiting.length === 0) continue;
            const at = this.opts.overlap ? this.rng.int(this.waiting.length) : 0;
            this.waiting.splice(at, 1)[0]();
            this.now += 200;
            if (this.opts.overlap && !this.quiet && this.rng.chance(0.15)) {
                this.act(this.rng.pick(this.devices));
            }
        }
    }

    /** The whole life, then peace: runs until a round of them changes nothing. */
    async live(): Promise<void> {
        for (let step = 0; step < (this.opts.steps ?? 25); step++) {
            if (this.rng.chance(0.65)) {
                this.act(this.rng.pick(this.devices));
                continue;
            }
            const who = this.opts.overlap ? this.devices : [this.rng.pick(this.devices)];
            const abort = new AbortController();
            if (this.rng.chance(0.15)) abort.abort();
            await this.drive(who.map((device) => this.sync(device, abort.signal)));
        }

        this.quiet = true;
        this.log.push('— правки кончились —');
        for (let round = 0; round < 12; round++) {
            let work = 0;
            for (const device of this.devices) {
                this.now += 60_000;
                const run = this.sync(device);
                await this.drive([run]);
                work += await run;
            }
            if (work === 0) return;
        }
        throw new Error('Не сходится: и через двенадцать кругов есть что передавать.');
    }

    // ── What has to be true afterwards ───────────────

    /** What is wrong, in words; empty when all is well. */
    verify(): string[] {
        const wrong: string[] = [];
        const onServer = [...this.server.objects.keys()].sort();

        for (const { name, vault } of this.devices) {
            const notes = vault.notes();
            for (const path of new Set([...notes, ...onServer])) {
                if (!vault.files.has(path)) wrong.push(`${name}: нет ${path}, а на сервере есть`);
                else if (!this.server.objects.has(path))
                    wrong.push(`${name}: ${path} нет на сервере`);
                else if (vault.text(path) !== this.server.text(path))
                    wrong.push(`${name}: ${path} отличается`);
            }
        }

        const kept = new Set(onServer.flatMap((key) => this.server.text(key).split('\n')));
        for (const line of this.typed) {
            if (!kept.has(line) && !this.dropped.has(line)) wrong.push(`пропала ${line}`);
        }
        for (const path of this.created) {
            if (!this.removed.has(path) && !this.server.objects.has(path))
                wrong.push(`пропал ${path}`);
        }
        return wrong;
    }
}

/** One life, from its seed. What went wrong comes with everything that led to it. */
export async function runWorld(opts: WorldOptions): Promise<string | null> {
    const world = new World(opts);
    let wrong: string[];
    try {
        await world.live();
        wrong = world.verify();
    } catch (err) {
        wrong = [err instanceof Error ? err.message : String(err)];
    }
    if (wrong.length === 0) return null;
    return `зерно ${opts.seed}: ${wrong.join('; ')}\n  ${world.log.join('\n  ')}`;
}
