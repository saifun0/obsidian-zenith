import type { ContentItem } from '../../../store/contentSlice';

/**
 * "Went further in this one", told to whoever wants to know.
 *
 * Said by the buttons that move progress, not worked out from the notes: a
 * library synced from another device brings a week of progress in at once, and
 * none of that was read today.
 */
type Listener = (item: ContentItem) => void;

const listeners = new Set<Listener>();

export function onItemProgress(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function tellItemProgress(item: ContentItem, from: number, to: number): void {
    if (to > from) listeners.forEach((listener) => listener(item));
}
