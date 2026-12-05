import { addIcon } from 'obsidian';

/**
 * Zenith's own mark: a ball at the zenith over a cut stone of obsidian.
 *
 * It is what the ribbon shows. Until it was drawn the ribbon borrowed Lucide's
 * `brain`, which says nothing about a dashboard and which other plugins use.
 * The logo (docs/images/logo.svg, the About page) is the same mark in pixels,
 * graphite and silver on a dark tile.
 */
export const ZENITH_ICON = 'zenith';

/**
 * The logo cut down to what holds at ribbon size: no pixels and no greys, which
 * blur to mush at 18 px, but the two shapes solid, and the stone's lit facet —
 * top left, where the logo's light falls — in full colour against the rest of
 * the stone at half. Lines alone (the stone's outline and a facet's edge) read
 * as a scribble at that size; a lone dot read as a notification badge.
 *
 * In `currentColor`, so it is the theme's colour like the icons beside it, and
 * with no stroke, so Obsidian's icon stroke width has nothing to thicken.
 * Drawn on a 24-unit grid; Obsidian wraps a registered icon in a `0 0 100 100`
 * box, so the drawing is scaled up to it.
 */
export const ICON_BALL = { cx: 12, cy: 3.6, r: 2.6 } as const;
/** The stone, drawn at half strength. */
export const ICON_STONE = 'M12 8.4 20.4 14.2 18.3 20.2 12 23.4 5.7 20.2 3.6 14.2Z';
/** Its lit facet, at full strength over it. */
export const ICON_FACET = 'M12 8.4 3.6 14.2 11.4 16.2Z';

/** The shapes as SVG markup; the settings header draws the same three (ZenithMark). */
export const ICON_SHAPES =
    `<circle cx="${ICON_BALL.cx}" cy="${ICON_BALL.cy}" r="${ICON_BALL.r}"/>` +
    `<path fill-opacity=".5" d="${ICON_STONE}"/>` +
    `<path d="${ICON_FACET}"/>`;

const DRAWING = `<g transform="scale(4.16667)" fill="currentColor" stroke="none">${ICON_SHAPES}</g>`;

/** Make the mark known to Obsidian. Safe to call again: the last drawing wins. */
export function registerZenithIcon(): void {
    addIcon(ZENITH_ICON, DRAWING);
}
