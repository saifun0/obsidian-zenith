/**
 * Dashboard grid — shared types and constants.
 *
 * The dashboard is a column grid (iOS-style). Widgets don't get a free
 * width/height: they pick one of a few size presets, so every widget's height is
 * a multiple of the row height and neighbouring cards always line up.
 *
 * Layout items store the *preset*, not w/h, so the concrete dimensions can be
 * retuned — or the column count changed — without rewriting saved layouts.
 */

export type WidgetSize = 'sm' | 'md' | 'lg';

export interface GridDims {
    /** Width in grid columns. */
    w: number;
    /** Height in grid rows. */
    h: number;
}

/**
 * The board's geometry. Fixed: it used to be four settings — columns from two
 * to six, the row height, the gap and the board's width — and every one of
 * them changed the room each card is laid out in, so no card could be made to
 * look right in all of them. The board is the width every page is
 * (`--zenith-page-width`).
 */
export const GRID_COLS = 4;

/**
 * Height of a single grid row, in px. Chosen so the smallest preset (2 rows =
 * 256px) comfortably fits the densest compact widget — the collapsed weather
 * card — and 4 rows (528px) fits the tasks list without scrolling.
 */
export const ROW_HEIGHT = 120;

/** Gap between cells, in px. Applies both horizontally and vertically. */
export const GRID_GAP = 16;

/** The board's width, as `--zenith-page-width` has it — for the code that has to draw a board off one. */
export const CANVAS_WIDTH = 1200;

/** The three numbers together, for the code that measures with them. */
export interface GridConfig {
    columns: number;
    rowHeight: number;
    gap: number;
}

export const GRID: GridConfig = { columns: GRID_COLS, rowHeight: ROW_HEIGHT, gap: GRID_GAP };

/** Below this pane width the grid collapses to a single column. */
export const GRID_STACK_BREAKPOINT = 720;

/** Whether a pane of `width` px should fall back to the one-column layout. */
export function shouldStack(width: number): boolean {
    return width > 0 && width < GRID_STACK_BREAKPOINT;
}

/**
 * A preset's dimensions at a given column count.
 *
 * Presets are proportional rather than absolute: `sm` is half the grid, `md` the
 * full width, `lg` full width and twice as tall. Storing them as fixed column
 * counts would mean a "full width" widget covering two thirds of a 6-column
 * grid, and overflowing a 2-column one. Half rounds *down* so two `sm` widgets
 * always still fit side by side (on 5 columns, 3 + 3 would not).
 */
export function sizeDims(size: WidgetSize, columns: number = GRID_COLS): GridDims {
    const cols = Math.max(1, Math.round(columns));
    const half = Math.max(1, Math.floor(cols / 2));
    switch (size) {
        case 'sm':
            return { w: half, h: 2 };
        case 'lg':
            return { w: cols, h: 4 };
        case 'md':
        default:
            return { w: cols, h: 2 };
    }
}

/**
 * Tallest a single widget may be, in rows. Generous, but bounded: an unbounded
 * height would let one card push everything below it off the bottom of a long
 * dashboard with no obvious way back.
 */
export const MAX_ROWS = 12;

/** All presets, smallest first. */
export const WIDGET_SIZES: readonly WidgetSize[] = ['sm', 'md', 'lg'];

/**
 * One-letter shorthand for a preset, as the size buttons show it.
 *
 * Shared rather than per-component so nothing falls back to `size.toUpperCase()`
 * — "SM MD LG" reads as three unfamiliar words where "S M L" reads as a scale.
 */
export const SIZE_LABEL: Record<WidgetSize, string> = { sm: 'S', md: 'M', lg: 'L' };

export interface WidgetLayoutItem {
    /** Widget id, matching a registered `DashboardWidgetDefinition`. */
    id: string;
    /** Column index of the left edge. */
    x: number;
    /** Row index of the top edge. */
    y: number;
    size: WidgetSize;
    /**
     * The rows a card is drawn at, where that is not its size's: set by
     * `fitLayout` on the layout as it is drawn, for a card that follows its
     * content. Never chosen and never saved — a board from before stage 11
     * may still carry a width, a height and a hold, and `reconcileLayout`
     * drops all three.
     */
    h?: number;
}

/** A resolved rectangle in grid units. */
export interface GridRect extends GridDims {
    x: number;
    y: number;
}

/** A layout item's dimensions: its size's, at the height it is drawn at when that differs. */
export function dimsOf(item: WidgetLayoutItem, columns: number = GRID_COLS): GridDims {
    const preset = sizeDims(item.size, columns);
    return {
        w: preset.w,
        h: item.h == null ? preset.h : Math.min(MAX_ROWS, Math.max(1, Math.round(item.h))),
    };
}

/** Resolve a layout item to its rectangle. */
export function rectOf(item: WidgetLayoutItem, columns: number = GRID_COLS): GridRect {
    const { w, h } = dimsOf(item, columns);
    return { x: item.x, y: item.y, w, h };
}

/** Pixel height of a widget spanning `h` rows (gaps between rows included). */
export function pxHeight(h: number, rowHeight: number = ROW_HEIGHT, gap: number = GRID_GAP): number {
    return h * rowHeight + (h - 1) * gap;
}
