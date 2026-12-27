import { describe, expect, it } from 'vitest';
import { CryptoRemote } from '../src/modules/sync/services/crypto/cryptoRemote';
import { PrevSyncStore } from '../src/modules/sync/services/prevSyncStore';
import type { PrevSyncRecord } from '../src/modules/sync/fileSyncTypes';
import {
    benchPaths,
    MemoryServer,
    MemoryVault,
    runWorld,
    World,
    type WorldOptions,
} from './support/syncBench';

/**
 * Random lives of a few devices, a few hundred of each kind. See `syncBench`.
 *
 * A failure prints its seed and everything that happened, and the same seed
 * always plays out the same way.
 */
const LIVES = 150;

const KINDS: Record<string, Omit<WorldOptions, 'seed'>> = {
    'one device at a time': {},
    'requests that fail, and answers that are lost': { faults: 0.08 },
    'three devices': { devices: 3, steps: 40 },
    'runs that overlap, with somebody typing': { overlap: true },
    'everything at once': { devices: 3, steps: 40, overlap: true, faults: 0.05 },
    'only changes asked for, one device at a time': { quick: true, devices: 3, steps: 40 },
    'only changes asked for, and everything at once': {
        quick: true,
        devices: 3,
        steps: 40,
        overlap: true,
        faults: 0.05,
    },
    'renames, and a server that knows a file by its id': {
        renames: 'id',
        quick: true,
        devices: 3,
        steps: 40,
        overlap: true,
        faults: 0.05,
    },
    'renames, and a server that has hashes': { renames: 'hash', overlap: true, faults: 0.05 },
    'renames, and a server that knows nothing of them': { renames: 'nothing', overlap: true },
    'no memory of what the notes were': { overlap: true, faults: 0.05, noBases: true },
    'both copies kept on a conflict': {
        overlap: true,
        faults: 0.05,
        conflictAction: 'keep_both',
    },
};

describe('whatever happens, devices agree and nothing is lost', () => {
    for (const [name, kind] of Object.entries(KINDS)) {
        it(
            name,
            async () => {
                for (let seed = 1; seed <= LIVES; seed++) {
                    expect(await runWorld({ seed, ...kind })).toBeNull();
                }
            },
            30_000
        );
    }
});

describe('knowing what a note was', () => {
    it('leaves far fewer notes in two copies', async () => {
        const copies = { with: 0, without: 0 };
        for (let seed = 1; seed <= 40; seed++) {
            for (const noBases of [false, true]) {
                const world = new World({ seed, overlap: true, noBases });
                await world.live();
                copies[noBases ? 'without' : 'with'] += world.copies;
            }
        }
        expect(copies.with).toBeLessThan(copies.without / 2);
    });
});

describe('the bench itself', () => {
    it('plays the same seed the same way', async () => {
        const logs = await Promise.all(
            [1, 2].map(async () => {
                const world = new World({ seed: 7, overlap: true, faults: 0.1 });
                await world.live();
                return world.log.join('\n');
            })
        );
        expect(logs[0]).toBe(logs[1]);
    });

    it('notices a line that disappeared and a device left behind', async () => {
        const world = new World({ seed: 7 });
        await world.live();
        const [path] = world.devices[0].vault.notes();
        world.devices[0].vault.put(path, '');
        expect(world.verify()).toEqual([`${world.devices[0].name}: ${path} отличается`]);
        for (const { vault } of world.devices)
            for (const note of vault.notes()) vault.put(note, '');
        for (const object of world.server.objects.values()) object.data = new ArrayBuffer(0);
        expect(world.verify().some((line) => line.startsWith('пропала line-'))).toBe(true);
    });
});

describe('a record kept under a hash of the password, from before 0.10', () => {
    const record: PrevSyncRecord = {
        key: 'a.md',
        local: { size: 5, mtime: 1000 },
        remote: { size: 5, mtime: 2000 },
    };
    const dir = `${benchPaths.root}/prev/devA/`;
    const names = (vault: MemoryVault) =>
        [...vault.files.keys()].filter((f) => f.startsWith(dir)).map((f) => f.slice(dir.length));

    async function setUp() {
        const vault = new MemoryVault(() => 1000);
        const server = new MemoryServer(
            () => 1000,
            async () => undefined,
            () => null
        );
        const remote = new CryptoRemote(server.connect(), 'a password');
        await remote.write('a.md', new TextEncoder().encode('hello').buffer as ArrayBuffer, 1000);
        const store = new PrevSyncStore(vault, benchPaths);
        await store.write('devA', remote.id, [record]);
        const world = new World({ seed: 1 });
        return { vault, remote, store, engine: world.engineOf('devA', vault, remote) };
    }

    it('is moved to its new name, and the old file is gone', async () => {
        const { vault, remote, store, engine } = await setUp();
        const plan = await engine.plan();

        expect(plan.items[0].prev).toEqual(record);
        expect(names(vault)).toEqual([`${await remote.record.id()}.json`]);
        expect(await store.read('devA', (await remote.record.id()) ?? '')).toEqual([record]);
    });

    it('goes even when it belonged to a password or a server no longer in use', async () => {
        const { vault, remote, store, engine } = await setUp();
        await store.write('devA', 'dropbox-1234abcd-enc-0badcafe', [record]);
        await store.write('devA', 'dropbox-1234abcd', [record]);
        await engine.plan();

        expect(names(vault).sort()).toEqual(
            [`${await remote.record.id()}.json`, 'dropbox-1234abcd.json'].sort()
        );
    });

    it('is forgotten along with the rest when history is reset', async () => {
        const { vault, engine } = await setUp();
        await engine.forgetHistory();
        expect(names(vault)).toEqual([]);
    });
});
