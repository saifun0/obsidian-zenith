import { addIcon } from 'obsidian';

/**
 * Zenith's own mark, «Horizon»: a sun half over the line of the day, and the
 * line's reflections under it.
 *
 * It is what the ribbon, the head of the settings and `docs/images/icon.svg`
 * show. The logo (docs/images/logo.svg, the About page) is the same mark in
 * dots — see `core/brandPixels.ts`.
 */
export const ZENITH_ICON = 'zenith';

/** The sun, cut by the horizon: a half disc on a 24-unit grid. */
export const ICON_SUN = 'M4 12.6A8 8 0 0 1 20 12.6Z';

/** The horizon and its reflections, each shorter and fainter than the one above. */
export const ICON_LINES: ReadonlyArray<{ x: number; y: number; width: number; opacity: number }> = [
    { x: 1.2, y: 14.4, width: 21.6, opacity: 0.85 },
    { x: 4.2, y: 17.6, width: 15.6, opacity: 0.55 },
    { x: 7.6, y: 20.8, width: 8.8, opacity: 0.35 },
];
export const ICON_LINE_HEIGHT = 1.8;

/**
 * The shapes as SVG markup; the settings header draws the same ones
 * (`ZenithMark`).
 *
 * In `currentColor`, so the mark is the theme's colour like the icons beside
 * it, and with no stroke, so Obsidian's icon stroke width has nothing to
 * thicken.
 */
export const ICON_SHAPES =
    `<path d="${ICON_SUN}"/>` +
    ICON_LINES.map(
        (l) =>
            `<rect x="${l.x}" y="${l.y}" width="${l.width}" height="${ICON_LINE_HEIGHT}" ` +
            `rx="${ICON_LINE_HEIGHT / 2}" fill-opacity="${l.opacity}"/>`
    ).join('');

/** Obsidian wraps a registered icon in a `0 0 100 100` box. */
const DRAWING = `<g transform="scale(4.16667)" fill="currentColor" stroke="none">${ICON_SHAPES}</g>`;

/** Make the mark known to Obsidian. Safe to call again: the last drawing wins. */
export function registerZenithIcon(): void {
    addIcon(ZENITH_ICON, DRAWING);
}
