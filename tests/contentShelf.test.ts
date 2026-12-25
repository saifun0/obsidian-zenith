import { describe, it, expect } from 'vitest';
import { buildContentShelf } from '../src/modules/content/services/contentShelf';
import type { ContentItem } from '../src/store/contentSlice';
import type { ContentStatus } from '../src/core/constants';

let seq = 0;

const item = (over: Partial<ContentItem> = {}): ContentItem => ({
    id: `i${seq++}`,
    title: `Item ${seq}`,
    status: 'in-progress' as ContentStatus,
    rating: 0,
    tags: [],
    type: 'show',
    filePath: `Library/${seq}.md`,
    ...over,
});

describe('buildContentShelf', () => {
    // The shelf answers "what do I finish next", and something at 90% is one
    // evening from leaving it.
    it('leads with whatever is closest to done', () => {
        const nearly = item({ progressCurrent: 9, progressTotal: 10 });
        const barely = item({ progressCurrent: 1, progressTotal: 10 });
        expect(buildContentShelf([barely, nearly]).underWay).toEqual([nearly, barely]);
    });

    // "Not tracked" is not "not being read".
    it('keeps untracked items, at the back', () => {
        const tracked = item({ progressCurrent: 2, progressTotal: 10 });
        const untracked = item({ progressCurrent: 40 });
        expect(buildContentShelf([untracked, tracked]).underWay).toEqual([tracked, untracked]);
    });

    it('offers the backlog best-rated first, and leaves the finished out', () => {
        const good = item({ status: 'backlog', rating: 9 });
        const fine = item({ status: 'backlog', rating: 5 });
        const shelf = buildContentShelf([fine, good, item({ status: 'completed' })]);
        expect(shelf.upNext).toEqual([good, fine]);
        expect(shelf.underWay).toEqual([]);
    });
});
