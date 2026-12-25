import type { ContentStatus } from '../core/constants';
import type { ZenithSliceCreator } from './types';

// ── Content Types ────────────────────────────────────

export interface ContentItem {
    id: string;
    title: string;
    status: ContentStatus;
    rating: number; // 0-10
    coverImage?: string;
    tags: string[];
    type: string; // book, movie, show, game, etc.
    filePath: string;
    description?: string;
    // ── Curated metadata (all optional, all the user's own) ──
    /** Release / publication year. */
    year?: number;
    /** Author / director / studio / … — label varies by type. */
    creator?: string;
    /** Genre labels. */
    genres?: string[];
    /** Raw progress as written in frontmatter — kept for unparseable legacy text. */
    progress?: string;
    /** Units consumed (episodes watched, pages read). Undefined = not tracked. */
    progressCurrent?: number;
    /** Total units, when known (12 episodes, 320 pages). */
    progressTotal?: number;
    /** `YYYY-MM-DD` the item was started, stamped on the status transition. */
    started?: string;
    /** `YYYY-MM-DD` the item was finished. */
    finished?: string;
    /**
     * Every reading as `start/end` — written only once an item is read a second
     * time. See `readings.ts`.
     */
    readings?: string[];
    /** Marked as a favourite: a heart on the card and a filter of its own. */
    favorite?: boolean;
    /**
     * Other names it goes by — the original title of a translated one, an
     * abbreviation. Written as Obsidian's own `aliases`, so the quick switcher
     * finds the note by them, and the library matches duplicates on them.
     */
    aliases?: string[];
    /**
     * The series it is a part of — "Sword Art Online" for each of its seasons
     * and films. Parts are grouped by it; see `services/series.ts`.
     */
    series?: string;
    /** Its place in the series, when set by hand (dragging) or by the source. */
    seriesOrder?: number;
    /** File creation time (ms) — powers "recently added" sorting. */
    createdAt?: number;
    /** File modification time (ms) — powers "recently updated" sorting. */
    updatedAt?: number;
}

export interface BrokenNote {
    filePath: string;
    line: number;
}

// ── Content Slice ────────────────────────────────────

export interface ContentSlice {
    contentItems: ContentItem[];
    /** Notes in the library's folder whose properties do not read, and the line. */
    brokenNotes: readonly BrokenNote[];
    contentLoading: boolean;
    /**
     * An item the library should open on next render, set from outside the
     * gallery (the dashboard widget). Cleared once consumed, so clicking the
     * same card twice works.
     */
    focusContentId: string | null;
    /** A genre the gallery should filter by, set by clicking a genre chip. */
    contentGenreFilter: string | null;
    /**
     * A dialog the library should open, asked for from outside it — a command
     * in the palette, the phone's "+". Cleared once the view has opened it.
     */
    contentRequest: 'findSeries' | 'add' | null;

    setContentItems: (items: ContentItem[]) => void;
    setFocusContentId: (id: string | null) => void;
    setContentGenreFilter: (genre: string | null) => void;
    setContentRequest: (request: 'findSeries' | 'add' | null) => void;
    /**
     * Swap in the item a single file holds (or drop it, when `item` is null).
     * Lets a vault change re-read one file instead of the whole folder.
     */
    replaceItemForFile: (filePath: string, item: ContentItem | null) => void;
    updateItemRating: (id: string, rating: number) => void;
    updateItemStatus: (id: string, status: ContentStatus) => void;
    /** Optimistic patch for any subset of an item's fields (progress, …). */
    patchContentItem: (id: string, patch: Partial<ContentItem>) => void;
    setContentLoading: (loading: boolean) => void;
}

export const createContentSlice: ZenithSliceCreator<ContentSlice> = (set) => ({
    contentItems: [],
    brokenNotes: [],
    contentLoading: false,
    focusContentId: null,
    contentGenreFilter: null,
    contentRequest: null,

    setContentItems: (items) =>
        set(() => ({ contentItems: items })),

    setFocusContentId: (id) => set(() => ({ focusContentId: id })),

    setContentGenreFilter: (genre) => set(() => ({ contentGenreFilter: genre })),

    setContentRequest: (request) => set(() => ({ contentRequest: request })),

    replaceItemForFile: (filePath, item) =>
        set((state) => ({
            contentItems: [
                ...state.contentItems.filter((i) => i.filePath !== filePath),
                ...(item ? [item] : []),
            ],
        })),

    updateItemRating: (id, rating) =>
        set((state) => ({
            contentItems: state.contentItems.map((item) =>
                item.id === id ? { ...item, rating } : item
            ),
        })),

    updateItemStatus: (id, status) =>
        set((state) => ({
            contentItems: state.contentItems.map((item) =>
                item.id === id ? { ...item, status } : item
            ),
        })),

    patchContentItem: (id, patch) =>
        set((state) => ({
            contentItems: state.contentItems.map((item) =>
                item.id === id ? { ...item, ...patch } : item
            ),
        })),

    setContentLoading: (loading) =>
        set(() => ({ contentLoading: loading })),
});
