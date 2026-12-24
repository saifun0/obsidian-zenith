/**
 * How much of a day a month's cell can show.
 *
 * A cell is a few lines of small type, and the titles in it wrap: how many
 * tasks fit depends on how long their names are. The names are measured, not
 * guessed at, so a day says "2 more" only when two really are not there.
 */

/** The sizes below are the stylesheet's (`tasks-calendar.css`, The month). */
export const MONTH = {
    /** The number's line, with the space over it. */
    head: 34,
    /** The thread of the day under it. */
    strip: 11,
    /** A run of days (`--tcal-lane-h`). */
    lane: 21,
    /** A line of a title, and the space between two tasks. */
    line: 16,
    gap: 4,
    /** "3 more" and what is done. */
    foot: 24,
    /** The space at the sides of a cell, both together. */
    sides: 16,
    /** The hour before a title. */
    hour: 36,
} as const;

/** A title is given two lines at most. */
const MAX_LINES = 2;

export type Measure = (text: string) => number;

/** Lines a title takes in `width` pixels: one, or two. */
export function titleLines(text: string, width: number, measure: Measure): number {
    if (width <= 0) return MAX_LINES;
    return measure(text) <= width ? 1 : MAX_LINES;
}

/**
 * How many of a day's lines fit in `height` pixels.
 *
 * `foot` is what the last line of the cell takes. It is there when something is
 * done, and when something does not fit — which is only known once it is tried.
 */
export function fitDay(heights: readonly number[], height: number, hasDone: boolean): number {
    const fits = (room: number): number => {
        let used = 0;
        for (let i = 0; i < heights.length; i++) {
            used += heights[i] + (i ? MONTH.gap : 0);
            if (used > room) return i;
        }
        return heights.length;
    };
    if (!hasDone) {
        const all = fits(height);
        if (all === heights.length) return all;
    }
    return fits(height - MONTH.foot);
}

let canvas: CanvasRenderingContext2D | null | undefined;

/** Widths of text in a font, as the browser would draw it. */
export function measureIn(font: string): Measure {
    canvas ??= createEl('canvas').getContext('2d');
    const known = new Map<string, number>();
    return (text) => {
        let width = known.get(text);
        if (width === undefined) {
            if (canvas) {
                canvas.font = font;
                width = canvas.measureText(text).width;
            } else width = text.length * 6.5;
            known.set(text, width);
        }
        return width;
    };
}
