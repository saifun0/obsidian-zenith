import { describe, expect, it } from 'vitest';
import type { App } from 'obsidian';
import { planRestore, readBaseline, restoreFiles } from '../src/core/testBaseline';

/** Putting a test vault back: what changed is restored, what was added goes to the trash. */

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
const words = (data: ArrayBuffer) => new TextDecoder().decode(data);
const BASE = '.obsidian/zenith-baseline';

function vaultOf(files: Record<string, string>) {
    const store = new Map(Object.entries(files));
    const folders = new Set<string>();
    const trash: string[] = [];
    const get = (path: string) => {
        const text = store.get(path);
        if (text === undefined) throw new Error(`no ${path}`);
        return text;
    };
    const app = {
        vault: {
            configDir: '.obsidian',
            getFiles: () =>
                [...store.keys()].filter((p) => !p.startsWith('.')).map((path) => ({ path })),
            adapter: {
                exists: async (path: string) => store.has(path) || folders.has(path),
                read: async (path: string) => get(path),
                readBinary: async (path: string) => bytes(get(path)),
                writeBinary: async (path: string, data: ArrayBuffer) =>
                    void store.set(path, words(data)),
                mkdir: async (path: string) => void folders.add(path),
                trashLocal: async (path: string) => {
                    trash.push(path);
                    store.delete(path);
                },
            },
        },
    } as unknown as App;
    return { app, store, trash, folders };
}

const copy = {
    [`${BASE}/index.json`]: JSON.stringify({
        made: '2026-12-24',
        files: ['A.md', 'Notes/Йога.md', 'Notes/C.md'],
        folders: ['Notes'],
    }),
    [`${BASE}/files/0`]: 'a',
    [`${BASE}/files/1`]: 'yoga',
    [`${BASE}/files/2`]: 'c',
    [`${BASE}/settings.json`]: '{"settings":{"language":"ru"}}',
};

describe('putting the test vault back', () => {
    it('restores what changed or is gone, and trashes only what was added', async () => {
        const { app, store, trash, folders } = vaultOf({
            ...copy,
            'A.md': 'a, edited',
            // The same name, spelled the way a Mac may hand it over.
            ['Notes/Йога.md'.normalize('NFD')]: 'yoga',
            'New.md': 'new',
        });
        const baseline = (await readBaseline(app))!;
        const plan = await planRestore(app, baseline);
        expect(plan).toEqual({ write: [0, 2], trash: ['New.md'] });

        const settings = await restoreFiles(app, baseline, plan);
        expect(settings).toEqual({ settings: { language: 'ru' } });
        expect(store.get('A.md')).toBe('a');
        expect(store.get('Notes/C.md')).toBe('c');
        expect(trash).toEqual(['New.md']);
        expect(folders.has('Notes')).toBe(true);
        expect(await planRestore(app, baseline)).toEqual({ write: [], trash: [] });
    });

    it('is not offered in a vault without a copy, or with an empty one', async () => {
        expect(await readBaseline(vaultOf({ 'Mine.md': 'mine' }).app)).toBeNull();
        const empty = { [`${BASE}/index.json`]: '{"files":[]}', 'Mine.md': 'mine' };
        expect(await readBaseline(vaultOf(empty).app)).toBeNull();
    });

    it('touches nothing when the copy is not whole', async () => {
        const { app, trash } = vaultOf({ ...copy, 'New.md': 'new' });
        const baseline = (await readBaseline(app))!;
        baseline.files.push('Lost.md');
        await expect(planRestore(app, baseline)).rejects.toThrow();
        expect(trash).toEqual([]);
    });
});
