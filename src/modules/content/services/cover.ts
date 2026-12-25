import type { ContentItem } from '../../../store/contentSlice';

/**
 * What a cover says when there is no picture to say it: the title on a colour
 * of its own. Pure — the drawing is in `CoverArt`.
 */

/** Hues a cover can take: told apart side by side, none of them loud. */
const HUES = [20, 45, 75, 110, 150, 195, 230, 255, 285, 330] as const;

/** The title's own hue: the same book is the same colour on every device. */
export function coverHue(title: string): number {
    let hash = 0;
    for (const char of title.trim().toLowerCase()) {
        hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
    }
    return HUES[hash % HUES.length];
}

/** The title's first letter, where the whole of it has no room. */
export function coverLetter(title: string): string {
    const first = Array.from(title.trim()).find((char) => /[\p{L}\p{N}]/u.test(char));
    return first?.toLocaleUpperCase() ?? '·';
}

/** Who made it and when, in one line. */
export function coverLine(item: Pick<ContentItem, 'creator' | 'year'>): string {
    return [item.creator, item.year].filter(Boolean).join(', ');
}

/** The letter a title is filed under; everything that starts with none is `#`. */
export function fileLetter(title: string): string {
    const first = Array.from(title.trim()).find((char) => /[\p{L}\p{N}]/u.test(char));
    if (!first || !/\p{L}/u.test(first)) return '#';
    const upper = first.toLocaleUpperCase();
    // An accent does not make a letter of its own, except where it does: Й is
    // not И, so only the Latin ones are stripped, and Ё goes with Е.
    if (upper === 'Ё') return 'Е';
    const plain = upper.normalize('NFD')[0];
    return /[A-Z]/.test(plain) ? plain : upper;
}

export interface LetterGroup<T> {
    letter: string;
    entries: T[];
}

/** Entries under their letters, in the order the letters are first met. */
export function byLetter<T>(
    entries: readonly T[],
    titleOf: (entry: T) => string
): LetterGroup<T>[] {
    const groups = new Map<string, T[]>();
    for (const entry of entries) {
        const letter = fileLetter(titleOf(entry));
        const group = groups.get(letter);
        if (group) group.push(entry);
        else groups.set(letter, [entry]);
    }
    return [...groups].map(([letter, list]) => ({ letter, entries: list }));
}

/** Whether a word of the title would have to be broken on a cover on the shelf. */
export function hasLongWord(title: string): boolean {
    return title.split(/[\s-]+/).some((word) => word.length > 9);
}
