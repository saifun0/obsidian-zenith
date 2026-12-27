import { beforeEach, describe, expect, it } from 'vitest';
import type { FileEntity, PrevSyncRecord } from '../src/modules/sync/fileSyncTypes';
import {
    findRenames,
    originOf,
    type PathChange,
    type RenameClues,
} from '../src/modules/sync/services/renames';
import type { EngineOptions } from '../src/modules/sync/services/SyncEngine';
import { MemoryBaseStore } from './support/memoryBaseStore';
import { MemoryServer, MemoryVault, World, type Knows } from './support/syncBench';

const file = (key: string, over: Partial<FileEntity> = {}): FileEntity => ({
    key,
    size: 10,
    mtimeCli: 1_234,
    ...over,
});
const record = (key: string, remote: Partial<PrevSyncRecord['remote']> = {}): PrevSyncRecord => ({
    key,
    local: { size: 10, mtime: 1_234 },
    remote: { size: 10, mtime: 5_000, etag: 'r1', ...remote },
});
const clues = (over: Partial<RenameClues> = {}): RenameClues => ({
    sameHere: async () => false,
    sameThere: async () => false,
    movesHere: true,
    movesThere: true,
    etagIsHash: false,
    leaveAlone: () => false,
    maxFileSize: 0,
    mtimeToleranceMs: 2000,
    ...over,
});

describe('finding renamed files', () => {
    const there = file('a.md', { etag: 'r1' });
    const told = { originOf: (key: string) => (key === 'b.md' ? 'a.md' : null) };

    it('believes Obsidian, however the note was edited since', async () => {
        const mine = [file('b.md', { size: 99, mtimeCli: 9_000 })];
        expect(await findRenames(mine, [there], [record('a.md')], clues(told))).toEqual([
            { from: 'a.md', to: 'b.md', local: 'b.md', remote: 'a.md' },
        ]);
    });

    it('believes a size and a time only once the contents agree', async () => {
        const find = (same: boolean) =>
            findRenames(
                [file('b.md')],
                [there],
                [record('a.md')],
                clues({ sameHere: async () => same })
            );
        expect(await find(false)).toEqual([]);
        expect(await find(true)).toHaveLength(1);
    });

    it('does not choose between two that look alike', async () => {
        const find = (mine: FileEntity[]) =>
            findRenames(mine, [there], [record('a.md')], clues({ sameHere: async () => true }));
        expect(await find([file('b.md'), file('c.md')])).toEqual([]);
    });

    it('knows a file on the server by its id, and says whether it was edited', async () => {
        const prev = [record('a.md', { id: 'id1', hash: 'h1' })];
        const find = (hash: string) =>
            findRenames([file('a.md')], [file('b.md', { id: 'id1', hash })], prev, clues());
        const moved = { from: 'a.md', to: 'b.md', local: 'a.md', remote: 'b.md' };
        expect(await find('h1')).toEqual([{ ...moved, untouched: true }]);
        expect(await find('h2')).toEqual([moved]);
    });

    it('knows it by its contents, and by an etag only where that is a hash', async () => {
        const theirs = [file('b.md', { etag: 'md5' })];
        const prev = [record('a.md', { etag: 'md5' })];
        const find = (etagIsHash: boolean) =>
            findRenames([file('a.md')], theirs, prev, clues({ etagIsHash }));
        expect(await find(true)).toHaveLength(1);
        expect(await find(false)).toEqual([]);
    });

    it('downloads for proof only when an edit here is waiting, and not without end', async () => {
        const theirs = Array.from({ length: 30 }, (_, i) => file(`new ${i}.md`));
        let looks = 0;
        const sameThere = async () => {
            looks++;
            return false;
        };
        await findRenames([file('a.md')], theirs, [record('a.md')], clues({ sameThere }));
        expect(looks).toBe(0);
        const edited = [file('a.md', { mtimeCli: 9_000 })];
        await findRenames(edited, theirs, [record('a.md')], clues({ sameThere }));
        expect(looks).toBe(10);
    });

    it('takes the name on the server when both sides chose one', async () => {
        const prev = [record('a.md', { id: 'id1' })];
        const renames = await findRenames(
            [file('b.md')],
            [file('c.md', { id: 'id1' })],
            prev,
            clues(told)
        );
        expect(renames).toEqual([{ from: 'a.md', to: 'c.md', local: 'b.md', remote: 'c.md' }]);
    });

    it('leaves alone a name that is taken, one of another case, and what is out of scope', async () => {
        const find = (theirs: FileEntity[], over: Partial<RenameClues> = {}) =>
            findRenames([file('b.md')], theirs, [record('a.md')], clues({ ...told, ...over }));
        expect(await find([there, file('B.md')])).toEqual([]);
        expect(await find([there], { leaveAlone: (key) => key === 'b.md' })).toEqual([]);
        expect(await find([there], { maxFileSize: 5 })).toEqual([]);
        const upper = { originOf: () => 'a.md' };
        expect(await findRenames([file('A.md')], [there], [record('a.md')], clues(upper))).toEqual(
            []
        );
    });

    it('leaves it to an upload where the server cannot rename and nothing waits there', async () => {
        const find = (theirs: FileEntity) =>
            findRenames(
                [file('b.md')],
                [theirs],
                [record('a.md')],
                clues({ ...told, movesThere: false })
            );
        expect(await find(there)).toEqual([]);
        expect(await find(file('a.md', { etag: 'r2' }))).toHaveLength(1);
    });
});

describe('what a path was called before', () => {
    const known = (path: string) => path === 'Old/a.md';
    it('goes back through every name in between, folders included', () => {
        const changes: PathChange[] = [
            { from: 'Old/a.md', to: 'Old/b.md' },
            { from: 'Old', to: 'New' },
            { from: 'New/b.md', to: 'New/c.md' },
        ];
        expect(originOf('New/c.md', changes, known)).toBe('Old/a.md');
        expect(originOf('New/x.md', changes, known)).toBeNull();
    });
});

// ── With the real engine ─────────────────────────────

let now = 0;
let requests: string[] = [];
let server: MemoryServer;
const clock = () => (now += 5000);

function serverThatKnows(knows: Knows): void {
    now = 1_700_000_000_123;
    requests = [];
    server = new MemoryServer(
        clock,
        async () => undefined,
        (op) => {
            requests.push(op);
            return null;
        },
        knows
    );
}

function device(name: string, more: Partial<EngineOptions> = {}) {
    const vault = new MemoryVault(clock);
    const changes: PathChange[] = [];
    const bases = new MemoryBaseStore();
    return {
        vault,
        async sync() {
            const engine = new World({ seed: 1 }).engineOf(name, vault, server.connect(), {
                bases,
                pathChanges: () => changes,
                ...more,
            });
            const plan = await engine.plan(now);
            const result = await engine.apply(plan, { force: true });
            expect(result.failed).toEqual([]);
            return plan;
        },
        async rename(from: string, to: string) {
            await vault.rename(from, to);
            changes.push({ from, to });
        },
    };
}

describe('a note renamed here and edited there', () => {
    const NOTE = 'one\n\ntwo\n\nthree';

    for (const knows of ['id', 'hash', 'nothing'] as const) {
        it(`is one note, whoever syncs first (server knows ${knows})`, async () => {
            for (const renamerFirst of [true, false]) {
                serverThatKnows(knows);
                const [a, b] = [device('devA'), device('devB')];
                a.vault.put('Draft.md', NOTE);
                await a.sync();
                await b.sync();

                await a.rename('Draft.md', 'Ideas/Plan.md');
                b.vault.put('Draft.md', NOTE.replace('three', 'three, edited'));
                for (const one of renamerFirst ? [a, b, a, b] : [b, a, b, a]) await one.sync();

                for (const { vault } of [a, b]) {
                    expect(vault.notes()).toEqual(['Ideas/Plan.md']);
                    expect(vault.text('Ideas/Plan.md')).toBe('one\n\ntwo\n\nthree, edited');
                }
                expect([...server.objects.keys()]).toEqual(['Ideas/Plan.md']);
            }
        });
    }

    it('keeps the edits made on both devices', async () => {
        serverThatKnows('id');
        const [a, b] = [device('devA'), device('devB')];
        a.vault.put('Draft.md', NOTE);
        await a.sync();
        await b.sync();
        await a.rename('Draft.md', 'Plan.md');
        a.vault.put('Plan.md', NOTE.replace('one', 'one, here'));
        b.vault.put('Draft.md', NOTE.replace('three', 'three, there'));
        for (const one of [b, a, b]) await one.sync();
        expect(b.vault.notes()).toEqual(['Plan.md']);
        expect(b.vault.text('Plan.md')).toBe('one, here\n\ntwo\n\nthree, there');
    });
});

describe('a renamed file', () => {
    beforeEach(() => serverThatKnows('id'));

    it('is neither uploaded nor downloaded again', async () => {
        const [a, b] = [device('devA'), device('devB')];
        a.vault.put('photo.png', 'a big picture');
        await a.sync();
        await b.sync();
        await a.rename('photo.png', 'Trip/photo.png');
        requests = [];
        const here = await a.sync();
        const there = await b.sync();
        expect(here.items.map((i) => i.decision)).toEqual(['local_is_renamed_then_move_remote']);
        expect(there.items.map((i) => i.decision)).toEqual(['remote_is_renamed_then_move_local']);
        expect(here.stats).toMatchObject({ push: 1, deleteRemote: 0 });
        expect(there.stats).toMatchObject({ pull: 1, deleteLocal: 0 });
        expect(requests.filter((op) => op === 'read' || op === 'write')).toEqual([]);
        expect(b.vault.trash).toEqual([]);
        expect((await a.sync()).actionable + (await b.sync()).actionable).toBe(0);
    });

    it('waits while somebody is typing in it', async () => {
        const a = device('devA');
        let typing = '';
        const b = device('devB', { busy: (path) => path === typing });
        a.vault.put('a.md', 'one');
        await a.sync();
        await b.sync();
        await a.rename('a.md', 'b.md');
        await a.sync();
        typing = 'a.md';
        await b.sync();
        expect(b.vault.notes()).toEqual(['a.md']);
        typing = '';
        await b.sync();
        expect(b.vault.notes()).toEqual(['b.md']);
    });

    it('is on record under its new name even if the edit after it fails', async () => {
        const [a, b] = [device('devA'), device('devB')];
        a.vault.put('a.md', 'one');
        await a.sync();
        await b.sync();
        await a.rename('a.md', 'b.md');
        a.vault.put('b.md', 'one, edited');
        const engine = new World({ seed: 1 }).engineOf(
            'devA',
            a.vault,
            {
                ...server.connect(),
                write: () => Promise.reject(new Error('no space')),
            },
            { pathChanges: () => [{ from: 'a.md', to: 'b.md' }] }
        );
        const result = await engine.apply(await engine.plan(now), { force: true });
        expect(result.failed).toHaveLength(1);
        expect(server.text('b.md')).toBe('one');
        const next = await a.sync();
        expect(next.items.map((i) => [i.key, i.decision])).toEqual([
            ['b.md', 'local_is_modified_then_push'],
        ]);
        await b.sync();
        expect(b.vault.text('b.md')).toBe('one, edited');
    });
});
