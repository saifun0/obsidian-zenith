import { useEffect, useMemo, useRef, useState } from 'react';
import type { ContentItem } from '../../../store/contentSlice';
import { CONTENT_STATUSES, type ContentStatus } from '../../../core/constants';
import { useFeature } from '../../../core/useFeature';
import { useZenithStore } from '../../../store';
import { progressPercent } from '../services/progress';

export const SORTS = ['updated', 'added', 'title', 'rating', 'year', 'progress', 'status'] as const;
export type SortKey = (typeof SORTS)[number];

/**
 * The direction each order starts in. "Title A→Z" and "worst rated first" are
 * both surprising in the wrong place, so each says which way it is useful;
 * asked for a second time, it turns over.
 */
const STARTS_DESC: Record<SortKey, boolean> = {
    title: false,
    added: true,
    updated: true,
    rating: true,
    year: true,
    progress: true,
    status: false,
};

export type LibraryLook = 'covers' | 'rows';

function percentOf(item: ContentItem): number {
    return progressPercent({ current: item.progressCurrent ?? 0, total: item.progressTotal }) ?? -1;
}

function compare(a: ContentItem, b: ContentItem, sort: SortKey): number {
    switch (sort) {
        case 'rating':
            return a.rating - b.rating;
        case 'year':
            return (a.year ?? 0) - (b.year ?? 0);
        case 'status':
            return a.status.localeCompare(b.status);
        case 'progress':
            return percentOf(a) - percentOf(b);
        case 'added':
            return (a.createdAt ?? 0) - (b.createdAt ?? 0);
        case 'updated':
            return (a.updatedAt ?? 0) - (b.updatedAt ?? 0);
        case 'title':
            return a.title.localeCompare(b.title);
    }
}

/**
 * What of the library is on the page and in what order: the type, the search,
 * the filter. Kept for the device, so the page reopens where it was left — all
 * but the search and the genre, which are questions asked once.
 */
export function useLibraryView(items: ContentItem[]) {
    // Read once and only written after: subscribing to what this writes would
    // draw the page again for its own saving.
    const saved = useRef(useZenithStore.getState().settings.contentView).current;
    const updateSettings = useZenithStore((s) => s.updateSettings);

    const genreFilterOn = useFeature('content.genreFilter');
    const storedGenre = useZenithStore((s) => s.contentGenreFilter);
    const setGenre = useZenithStore((s) => s.setContentGenreFilter);
    const genre = genreFilterOn ? storedGenre : null;

    const [type, setType] = useState(saved.type || 'all');
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState<ContentStatus | 'all'>(() =>
        CONTENT_STATUSES.includes(saved.status as ContentStatus)
            ? (saved.status as ContentStatus)
            : 'all'
    );
    const [sort, setSort] = useState<SortKey>(() =>
        SORTS.includes(saved.sort as SortKey) ? (saved.sort as SortKey) : 'updated'
    );
    const [desc, setDesc] = useState(!!saved.desc);
    const [look, setLook] = useState<LibraryLook>(saved.look === 'rows' ? 'rows' : 'covers');
    const [open, setOpen] = useState<string[]>(() =>
        Array.isArray(saved.open) ? saved.open : ['in-progress', 'on-hold']
    );
    const [favorites, setFavorites] = useState(!!saved.favorites);

    useEffect(() => {
        updateSettings({ contentView: { type, status, sort, desc, look, open, favorites } });
    }, [type, status, sort, desc, look, open, favorites, updateSettings]);

    const query = search.trim().toLowerCase();
    /** How many answers the filter has been given: the figure on its button. */
    const filters = (status !== 'all' ? 1 : 0) + (favorites ? 1 : 0) + (genre ? 1 : 0);

    const shown = useMemo(() => {
        const g = genre?.toLowerCase();
        return items
            .filter(
                (i) =>
                    (type === 'all' || i.type === type) &&
                    (status === 'all' || i.status === status) &&
                    (!favorites || i.favorite) &&
                    (!g || i.genres?.some((x) => x.toLowerCase() === g)) &&
                    (!query ||
                        i.title.toLowerCase().includes(query) ||
                        i.aliases?.some((a) => a.toLowerCase().includes(query)) ||
                        i.series?.toLowerCase().includes(query) ||
                        i.creator?.toLowerCase().includes(query) ||
                        i.tags.some((x) => x.toLowerCase().includes(query)) ||
                        i.genres?.some((x) => x.toLowerCase().includes(query)))
            )
            .sort((a, b) => {
                const by = compare(a, b, sort);
                // Ties fall back to the title, so the order never shuffles.
                return (desc ? -by : by) || a.title.localeCompare(b.title);
            });
    }, [items, type, status, favorites, genre, query, sort, desc]);

    return {
        type,
        setType,
        search,
        setSearch,
        query,
        status,
        setStatus,
        sort,
        desc,
        sortBy: (key: SortKey) => {
            setDesc(key === sort ? !desc : STARTS_DESC[key]);
            setSort(key);
        },
        look,
        setLook,
        open,
        toggleSection: (id: string) =>
            setOpen((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id])),
        favorites,
        setFavorites,
        genre,
        setGenre,
        genreFilterOn,
        filters,
        shown,
        clear: () => {
            setType('all');
            setStatus('all');
            setSearch('');
            setGenre(null);
            setFavorites(false);
        },
    };
}

export type LibraryView = ReturnType<typeof useLibraryView>;
