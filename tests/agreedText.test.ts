import { describe, expect, it } from 'vitest';
import { CryptoRemote } from '../src/modules/sync/services/crypto/cryptoRemote';
import type { SyncRemote } from '../src/modules/sync/services/remotes/types';
import type { SyncRunResult } from '../src/modules/sync/services/SyncEngine';
import { MemoryBaseStore } from './support/memoryBaseStore';
import { MemoryServer, MemoryVault, World } from './support/syncBench';

/** Two devices in step on one note, and what each keeps of it. */
function setUp(wrap: (remote: SyncRemote) => SyncRemote = (remote) => remote) {
    let now = 1_000_000;
    const clock = () => (now += 5000);
    const server = new MemoryServer(
        clock,
        async () => undefined,
        () => null
    );
    const world = new World({ seed: 1 });
    const device = (name: string) => {
        const vault = new MemoryVault(clock);
        const bases = new MemoryBaseStore();
        const engine = () => world.engineOf(name, vault, wrap(server.connect()), { bases });
        const run = async (): Promise<SyncRunResult> => {
            const it = engine();
            return it.apply(await it.plan(clock()), { force: true });
        };
        return { vault, bases, engine, run };
    };
    return { a: device('devA'), b: device('devB') };
}

const NOTE = 'Move.md';
const START = 'Find a flat.\n\nCall the movers.\n';
const HERE = START.replace('a flat', 'a bright flat');
const THERE = START.replace('movers.', 'movers on Monday.');
const BOTH = HERE.replace('movers.', 'movers on Monday.');

async function inStep(wrap?: (remote: SyncRemote) => SyncRemote) {
    const { a, b } = setUp(wrap);
    a.vault.put(NOTE, START);
    await a.run();
    await b.run();
    return { a, b };
}

async function editBoth({ a, b }: Awaited<ReturnType<typeof inStep>>) {
    a.vault.put(NOTE, HERE);
    b.vault.put(NOTE, THERE);
    await a.run();
    return b.run();
}

describe('the text both sides last agreed on', () => {
    it('makes one note out of two edits, on every device', async () => {
        const { a, b } = await inStep();
        const result = await editBoth({ a, b });
        await a.run();

        expect(result.merges).toEqual([{ key: NOTE, outcome: 'merged', notes: [] }]);
        expect(b.vault.notes()).toEqual([NOTE]);
        expect([a.vault.text(NOTE), b.vault.text(NOTE)]).toEqual([BOTH, BOTH]);
    });

    it('works the same through encryption', async () => {
        const { a, b } = await inStep((remote) => new CryptoRemote(remote, 'a password'));
        await editBoth({ a, b });
        expect(b.vault.text(NOTE)).toBe(BOTH);
    });

    it('is kept after a merge too, so the next one works as well', async () => {
        const { a, b } = await inStep();
        await editBoth({ a, b });
        await a.run();
        a.vault.put(NOTE, BOTH.replace('bright', 'quiet'));
        b.vault.put(NOTE, `${BOTH}\nPack the books.\n`);
        await a.run();
        await b.run();
        expect(b.vault.notes()).toEqual([NOTE]);
        expect(b.vault.text(NOTE)).toBe(`${BOTH.replace('bright', 'quiet')}\nPack the books.\n`);
    });

    it('is not used when it is some other version', async () => {
        const { a, b } = await inStep();
        await b.bases.put('bench', NOTE, { size: 1, mtime: 1 }, 'something else');
        await editBoth({ a, b });
        // As it was before texts were kept: two notes, and nothing lost.
        expect(b.vault.notes()).toHaveLength(2);
    });

    it('is filled in for a vault that was in step before texts were kept', async () => {
        const { a, b } = await inStep();
        await b.bases.clear();
        b.vault.put('later.md', 'typed since');
        await b.engine().keepAgreed();
        expect([...(await b.bases.known('bench')).keys()]).toEqual([NOTE]);
        await editBoth({ a, b });
        expect(b.vault.text(NOTE)).toBe(BOTH);
    });

    it('is not taken from a note edited since, and goes with a note that is gone', async () => {
        const { b } = await inStep();
        await b.bases.clear();
        b.vault.put(NOTE, HERE);
        await b.bases.put('bench', 'gone.md', { size: 1, mtime: 1 }, 'x');
        await b.engine().keepAgreed();
        expect((await b.bases.known('bench')).size).toBe(0);
    });

    it('is forgotten along with the history', async () => {
        const { b } = await inStep();
        expect((await b.bases.known('bench')).size).toBe(1);
        await b.engine().forgetHistory();
        expect((await b.bases.known('bench')).size).toBe(0);
    });

    it('is asked of a server that keeps old versions, when it is not here', async () => {
        const asked: string[] = [];
        const old = new TextEncoder().encode(START).buffer as ArrayBuffer;
        const { a, b } = await inStep((remote) => ({
            ...remote,
            readVersion: async (_key: string, etag: string) => {
                asked.push(etag);
                return old;
            },
        }));
        await b.bases.clear();
        await editBoth({ a, b });
        expect(asked).toEqual(['r1']);
        expect(b.vault.text(NOTE)).toBe(BOTH);
    });
});
