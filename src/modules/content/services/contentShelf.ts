import type { ContentItem } from '../../../store/contentSlice';
import { progressPercent } from './progress';

/**
 * What the library's card shows, decided away from the card.
 *
 *   · Nearly finished comes before barely started: something at 90% is one
 *     evening from leaving the shelf.
 *   · Something under way with no measurable total still belongs there, after
 *     the measurable ones.
 *   · With nothing under way the best-rated of what is waiting is offered.
 */
export interface ContentShelf {
    /** In progress, closest to done first. */
    underWay: ContentItem[];
    /** The backlog, best rated first. */
    upNext: ContentItem[];
}

/** Completion of an item as a 0–1 share, or null when it has no known total. */
function share(item: ContentItem): number | null {
    const pct = progressPercent({
        current: item.progressCurrent ?? 0,
        total: item.progressTotal,
    });
    return pct == null ? null : pct / 100;
}

export function buildContentShelf(items: readonly ContentItem[]): ContentShelf {
    return {
        underWay: items
            .filter((item) => item.status === 'in-progress')
            .sort((a, b) => (share(b) ?? -1) - (share(a) ?? -1)),
        upNext: items
            .filter((item) => item.status === 'backlog')
            .sort((a, b) => b.rating - a.rating),
    };
}
