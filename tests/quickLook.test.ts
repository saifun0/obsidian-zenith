import { beforeEach, describe, expect, it } from 'vitest';
import { KeptListing } from '../src/modules/sync/services/remotes/keptListing';
import type { SyncRemote } from '../src/modules/sync/services/remotes/types';
import type { EngineOptions, LookOptions } from '../src/modules/sync/services/SyncEngine';
import { MemoryServer, MemoryVault, World } from './support/syncBench';

/** One device and a server that is asked for changes, with every request counted. */
let now = 0;
let requests: string[] = [];
let vault: MemoryVault;
let server: MemoryServer;
let kept: KeptListing;

beforeEach(() => {
    now = 1_700_000_000_123;
    requests = [];
    const clock = () => (now += 5000);
    vault = new MemoryVault(clock);
    server = new MemoryServer(
        clock,
        async () => undefined,
        (op) => {
            requests.push(op);
            return null;
        }
    );
    kept = new KeptListing();
});

function engine(remote: Partial<SyncRemote> = {}, more: Partial<EngineOptions> = {}) {
    return new World({ seed: 1 }).engineOf(
        'devA',
        vault,
        { ...server.connect(kept), ...remote },
        {
            index: () => vault.index,
            ...more,
        }
    );
}

async function run(look: LookOptions = {}, more: Partial<EngineOptions> = {}, onlySend = false) {
    const one = engine({}, more);
    const plan = await one.plan(now, look);
    return one.apply(plan, { force: true, onlySend });
}

const other = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const write = (key: string, text: string) =>
    server.connect().write(key, other(text), (now += 5000));

describe('a list made of changes', () => {
    it('is not taken at its word when a note would be deleted here', async () => {
        vault.put('a.md', 'one');
        await run();
        // Its own upload is read back as a change.
        await run();
        // The list lost the note, and the server did not.
        kept.apply([{ kind: 'gone', key: 'a.md' }], kept.cursor ?? '');
        requests = [];
        const plan = await engine().plan(now);
        expect(plan.stats.deleteLocal).toBe(0);
        expect(requests).toEqual(['list', 'list']);
    });

    it('still lets a note go that is gone', async () => {
        vault.put('a.md', 'one');
        vault.put('b.md', 'two');
        await run();
        await server.connect().remove('a.md');
        await run();
        expect(vault.notes()).toEqual(['b.md']);
    });

    it('is dropped after a day, and belongs to one server', () => {
        kept.replace('one', [], 'C', 0);
        expect(kept.cursorFor('one', 1000)).toBe('C');
        expect(kept.cursorFor('two', 1000)).toBeNull();
        expect(kept.cursorFor('one', 25 * 3_600_000)).toBeNull();
    });
});

describe('a glance at the vault', () => {
    /** How many files were looked at on the disk. */
    async function looked(look: LookOptions): Promise<number> {
        let count = 0;
        const { stat } = vault;
        vault.stat = (path) => {
            count += path.startsWith('.') ? 0 : 1;
            return stat(path);
        };
        await engine().plan(now, look);
        vault.stat = stat;
        return count;
    }

    it('reads the disk only where something changed', async () => {
        for (let i = 0; i < 20; i++) vault.put(`n${i}.md`, 'x');
        await run();
        vault.reindex();
        expect(await looked({ quick: false })).toBe(20);
        expect(await looked({ quick: true })).toBe(0);
        vault.put('n3.md', 'y');
        vault.reindex();
        expect(await looked({ quick: true })).toBe(1);
    });

    it('does not take a file the index has not noticed yet for a deleted one', async () => {
        vault.put('a.md', 'one');
        await run();
        vault.index = [];
        const plan = await engine().plan(now, { quick: true });
        expect(plan.actionable).toBe(0);
    });

    it('sees an edit, a new note and a deletion', async () => {
        for (const name of ['a.md', 'b.md', 'c.md']) vault.put(name, 'one');
        await run();
        vault.put('a.md', 'two');
        vault.put('d.md', 'new');
        vault.files.delete('b.md');
        vault.reindex();
        const plan = await engine().plan(now, { quick: true });
        expect(plan.stats).toMatchObject({ push: 2, deleteRemote: 1, equal: 1 });
    });
});

describe('a run', () => {
    it('leaves alone the note somebody is typing in', async () => {
        vault.put('a.md', 'one');
        vault.put('b.md', 'one');
        await run();
        await write('a.md', 'two');
        await write('b.md', 'two');
        const result = await run({}, { busy: (path) => path === 'a.md' });
        expect(result.pending).toEqual(['a.md']);
        expect([vault.text('a.md'), vault.text('b.md')]).toEqual(['one', 'two']);
        await run();
        expect(vault.text('a.md')).toBe('two');
    });

    it('only sends when the app is being left', async () => {
        for (const name of ['a.md', 'b.md', 'c.md']) vault.put(name, 'one');
        await run();
        vault.put('a.md', 'mine');
        vault.files.delete('b.md');
        await write('c.md', 'theirs');
        const result = await run({}, {}, true);
        expect(result.pending.sort()).toEqual(['b.md', 'c.md']);
        expect(server.text('a.md')).toBe('mine');
        expect(server.objects.has('b.md')).toBe(true);
        expect(vault.text('c.md')).toBe('one');
        // Nothing was forgotten: the rest follows with the next run.
        await run();
        expect(server.objects.has('b.md')).toBe(false);
        expect(vault.text('c.md')).toBe('theirs');
    });
});

describe('a first run with a server that hashes', () => {
    const hashing = (): Partial<SyncRemote> => {
        const hashOf = async (data: ArrayBuffer) => `#${new TextDecoder().decode(data)}`;
        return {
            hashOf,
            list: async () => {
                const files = await server.connect().list();
                return files.map((f) => ({
                    ...f,
                    // Whole seconds, as Dropbox keeps them.
                    mtimeCli: Math.floor(f.mtimeCli / 1000) * 1000,
                    hash: `#${server.text(f.key)}`,
                }));
            },
        };
    };

    it('knows the same note without downloading it, whatever the time on it', async () => {
        vault.put('a.md', 'the same');
        vault.put('b.md', 'the same');
        await server.connect().write('a.md', other('the same'), now);
        await server.connect().write('b.md', other('the same'), now - 86_400_000);
        requests = [];
        const plan = await engine(hashing()).plan(now);
        expect(plan.actionable).toBe(0);
        expect(requests).toEqual(['list']);
    });

    it('does not take two notes of one size and one second for the same', async () => {
        vault.put('a.md', 'line-1');
        await server.connect().write('a.md', other('line-2'), now);
        const one = engine(hashing());
        await one.apply(await one.plan(now), { force: true });
        const all = vault.notes().map((path) => vault.text(path));
        expect(all.sort()).toEqual(['line-1', 'line-2']);
    });
});
