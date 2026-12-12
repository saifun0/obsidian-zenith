import { describe, it, expect } from 'vitest';
import { walkFolders } from '../src/modules/sync/services/remotes/walkFolders';

/** A tree as a map from folder key to its files and subfolders. */
type Tree = Record<string, { files: string[]; folders: string[] }>;

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe('walkFolders', () => {
    const tree: Tree = {
        '': { files: ['a.md'], folders: ['x', 'y'] },
        x: { files: ['x/b.md'], folders: ['x/deep'] },
        'x/deep': { files: ['x/deep/c.md'], folders: [] },
        y: { files: ['y/d.md'], folders: [] },
    };

    it('finds every file in the tree', async () => {
        const files = await walkFolders('', async (dir) => {
            await tick();
            return tree[dir];
        });
        expect(files.sort()).toEqual(['a.md', 'x/b.md', 'x/deep/c.md', 'y/d.md']);
    });

    it('asks for several folders at once, never more than the limit', async () => {
        const wide: Tree = {
            '': { files: [], folders: ['1', '2', '3', '4', '5', '6'] },
            ...Object.fromEntries(
                ['1', '2', '3', '4', '5', '6'].map((n) => [n, { files: [`${n}/f`], folders: [] }])
            ),
        };
        let inFlight = 0;
        let most = 0;
        const files = await walkFolders(
            '',
            async (dir) => {
                inFlight++;
                most = Math.max(most, inFlight);
                await tick();
                inFlight--;
                return wide[dir];
            },
            3
        );
        expect(files).toHaveLength(6);
        expect(most).toBe(3);
    });

    it('fails as a whole when one folder fails, rather than returning a tree with a hole', async () => {
        await expect(
            walkFolders('', async (dir) => {
                await tick();
                if (dir === 'y') throw new Error('PROPFIND y answered 500');
                return tree[dir];
            })
        ).rejects.toThrow('PROPFIND y answered 500');
    });

    it('does not loop on a folder listed twice or a link back up', async () => {
        const loop: Tree = {
            '': { files: ['a'], folders: ['x', 'x'] },
            x: { files: ['x/b'], folders: [''] },
        };
        let calls = 0;
        const files = await walkFolders('', async (dir) => {
            calls++;
            return loop[dir];
        });
        expect(files.sort()).toEqual(['a', 'x/b']);
        expect(calls).toBe(2);
    });

    it('turns a synchronous throw into a failed walk', async () => {
        await expect(
            walkFolders('', () => {
                throw new Error('bad');
            })
        ).rejects.toThrow('bad');
    });
});
