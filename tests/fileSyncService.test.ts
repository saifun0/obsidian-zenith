import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModuleFs } from '../src/core/moduleFs';
import type { FileEntity } from '../src/modules/sync/fileSyncTypes';
import type { KeptListing } from '../src/modules/sync/services/remotes/keptListing';
import type ZenithPlugin from '../src/main';

/**
 * The service end to end over an in-memory vault and server: the WebDAV
 * backend and the vault adapter are swapped for fakes, everything between
 * them — engine, plan, records — is the real thing.
 */
const world = vi.hoisted(() => ({
    vault: {} as Record<string, { data: string; mtime: number }>,
    server: {} as Record<string, { data: string; mtime: number }>,
    /** A file the server will not hand over. */
    refused: null as string | null,
}));

vi.mock('../src/modules/sync/services/remotes/webdavRemote', () => ({
    WebdavRemote: class {
        readonly kind = 'webdav';
        readonly id: string;
        constructor(config: { url: string }) {
            // As the real one is: fit for a file name, or nothing is remembered.
            this.id = `webdav-${config.url.replace(/\W+/g, '-')}`;
        }
        checkConnection() {
            return Promise.resolve({ ok: true });
        }
        private entity(key: string): FileEntity | null {
            const o = world.server[key];
            return o ? { key, size: o.data.length, mtimeCli: o.mtime, mtimeSvr: o.mtime } : null;
        }
        list() {
            return Promise.resolve(Object.keys(world.server).map((k) => this.entity(k)!));
        }
        stat(key: string) {
            return Promise.resolve(this.entity(key));
        }
        readBinary(key: string) {
            if (key === world.refused) return Promise.reject(new Error('refused'));
            return Promise.resolve(new TextEncoder().encode(world.server[key]?.data ?? '').buffer);
        }
        write(key: string, data: ArrayBuffer, mtimeCli: number) {
            world.server[key] = { data: new TextDecoder().decode(data), mtime: mtimeCli };
            return Promise.resolve(this.entity(key)!);
        }
        remove(key: string) {
            delete world.server[key];
            return Promise.resolve();
        }
    },
}));

vi.mock('../src/core/moduleFs', () => {
    const vault = world.vault;
    const under = (path: string) =>
        Object.keys(vault).filter((f) => path === '' || path === '/' || f.startsWith(`${path}/`));
    const fs: ModuleFs = {
        exists: async (p) => Object.hasOwn(vault, p) || under(p).length > 0,
        read: async (p) => vault[p]?.data ?? '',
        write: async (p, data) => {
            vault[p] = { data, mtime: Date.now() };
        },
        listFolders: async () => [],
        listFiles: async () => [],
        mkdirp: async () => undefined,
        removeDir: async () => undefined,
        removeFile: async (p) => {
            delete vault[p];
        },
        stat: async (p) =>
            Object.hasOwn(vault, p)
                ? {
                      type: 'file' as const,
                      ctime: 0,
                      mtime: vault[p].mtime,
                      size: vault[p].data.length,
                  }
                : null,
        readBinary: async (p) => new TextEncoder().encode(vault[p]?.data ?? '').buffer,
        writeBinary: async (p, data) => {
            vault[p] = { data: new TextDecoder().decode(data), mtime: Date.now() };
        },
        trashFile: async (p) => {
            delete vault[p];
        },
        walk: async (p) => under(p),
    };
    return { vaultModuleFs: () => fs };
});

const { FileSyncService } = await import('../src/modules/sync/services/fileSync');
const { resetZenithStore, useZenithStore } = await import('../src/store');

function fakePlugin(): ZenithPlugin {
    const storage: Record<string, unknown> = {};
    return {
        manifest: { dir: '.obsidian/plugins/zenith', version: '0.0.0-test' },
        app: {
            vault: { adapter: {}, configDir: '.obsidian' },
            loadLocalStorage: (k: string) => storage[k] ?? null,
            saveLocalStorage: (k: string, v: unknown) => {
                storage[k] = v;
            },
        },
        settingsSync: null,
    } as unknown as ZenithPlugin;
}

function configure(url: string): void {
    useZenithStore.getState().updateSettings({
        syncEnabled: false,
        syncFilesEnabled: true,
        syncRemoteKind: 'webdav',
        syncRemoteUrl: url,
        syncRemoteUser: 'me',
        syncEncryptionEnabled: false,
    });
}

beforeEach(() => {
    resetZenithStore();
    for (const k of Object.keys(world.vault)) delete world.vault[k];
    for (const k of Object.keys(world.server)) delete world.server[k];
    world.refused = null;
    configure('https://dav.example/one');
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the files a run wrote itself', () => {
    it('counts a download as its own, for a while after the run', async () => {
        world.server['notes/from-phone.md'] = { data: 'hello', mtime: 1000 };
        const service = new FileSyncService(fakePlugin(), 'dev1', () => 'desktop');

        const plan = await service.preview();
        expect(plan?.items.some((i) => i.key === 'notes/from-phone.md')).toBe(true);
        const result = await service.apply(plan!, true);
        expect(result?.failed).toEqual([]);
        expect(world.vault['notes/from-phone.md']?.data).toBe('hello');

        expect(service.isOwnWrite('notes/from-phone.md')).toBe(true);
        expect(service.isOwnWrite('notes/typed-here.md')).toBe(false);

        // Ticked a moment after it arrived: another time on the file, an edit.
        const { mtime } = world.vault['notes/from-phone.md'];
        expect(service.isOwnWrite('notes/from-phone.md', mtime)).toBe(true);
        expect(service.isOwnWrite('notes/from-phone.md', mtime + 900)).toBe(false);

        const later = Date.now() + 11_000;
        vi.spyOn(Date, 'now').mockReturnValue(later);
        expect(service.isOwnWrite('notes/from-phone.md')).toBe(false);
    });
});

describe('a plan waiting for review', () => {
    it('is dropped when the server it was made for is no longer configured', async () => {
        world.vault['a.md'] = { data: 'a', mtime: 1 };
        const service = new FileSyncService(fakePlugin(), 'dev1', () => 'desktop');
        await service.preview();
        expect(service.getStatus().plan).not.toBeNull();

        configure('https://dav.example/two');
        service.refresh();

        expect(service.getStatus().plan).toBeNull();
    });

    it('stays when only something else in the settings changed', async () => {
        world.vault['a.md'] = { data: 'a', mtime: 1 };
        const service = new FileSyncService(fakePlugin(), 'dev1', () => 'desktop');
        await service.preview();

        useZenithStore.getState().updateSettings({ syncRemotePassword: 'new' });
        service.refresh();

        expect(service.getStatus().plan).not.toBeNull();
    });

    it('cannot be carried out against another server', async () => {
        world.vault['a.md'] = { data: 'a', mtime: 1 };
        const service = new FileSyncService(fakePlugin(), 'dev1', () => 'desktop');
        const plan = await service.preview();

        configure('https://dav.example/two');
        const result = await service.apply(plan!, true);

        expect(result).toBeNull();
        expect(service.getStatus().error).toMatch(/different server/);
        expect(world.server['a.md']).toBeUndefined();
    });
});

describe('the list kept between runs', () => {
    it('is read afresh after a new failure, and kept when the same file fails again', async () => {
        const service = new FileSyncService(fakePlugin(), 'dev1', () => 'desktop');
        const { listing } = service as unknown as { listing: KeptListing };
        const run = async () => {
            listing.replace('server', [], 'C1', Date.now());
            await service.apply((await service.preview())!, true);
            return service.readUpTo;
        };
        world.server['a.md'] = { data: 'hello', mtime: 1000 };
        world.refused = 'a.md';
        expect(await run()).toBeNull();
        expect(await run()).toBe('C1');
        world.refused = null;
        expect(await run()).toBe('C1');
        expect(world.vault['a.md']?.data).toBe('hello');
        // It went through in between, so this failure is news again.
        world.server['a.md'] = { data: 'hello again', mtime: 900_000 };
        world.refused = 'a.md';
        expect(await run()).toBeNull();
    });
});

describe('files renamed here', () => {
    const changes = (service: object) =>
        (service as { pathChanges: { from: string; to: string }[] }).pathChanges;
    const run = async (service: InstanceType<typeof FileSyncService>) =>
        service.apply((await service.preview())!, true);

    it('are remembered until a run has carried them, and no longer', async () => {
        const service = new FileSyncService(fakePlugin(), 'dev1', () => 'desktop');
        world.vault['a.md'] = { data: 'hello', mtime: 1000 };
        await run(service);
        world.vault['b.md'] = { data: 'hello, edited', mtime: 2000 };
        delete world.vault['a.md'];
        service.renamed('a.md', 'b.md');
        // The server cannot rename, and somebody edited the note there.
        world.server['a.md'] = { data: 'hello there', mtime: 900_000 };
        world.refused = 'a.md';
        await run(service);
        expect(changes(service)).toHaveLength(1);
        world.refused = null;
        await run(service);
        expect(changes(service)).toEqual([]);
        expect(Object.keys(world.server)).toContain('b.md');
        expect(world.server['a.md']).toBeUndefined();
    });

    it('do not include the ones a run renamed', async () => {
        const service = new FileSyncService(fakePlugin(), 'dev1', () => 'desktop');
        world.server['a.md'] = { data: 'hello', mtime: 1000 };
        world.server['b.md'] = { data: 'other', mtime: 1000 };
        await run(service);
        service.renamed('a.md', 'b.md');
        expect(changes(service)).toEqual([]);
        service.renamed('a.md', 'by hand.md');
        expect(changes(service)).toHaveLength(1);
    });
});
