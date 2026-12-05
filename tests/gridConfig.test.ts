import { describe, it, expect } from 'vitest';
import {
    sizeDims,
    dimsOf,
    rectOf,
    pxHeight,
    shouldStack,
} from '../src/modules/dashboard/grid/gridTypes';
import {
    addItem,
    clampX,
    compact,
    findFreeSpot,
    moveItem,
    dropTargetCell,
    reconcileLayout,
    type WidgetSizeInfo,
} from '../src/modules/dashboard/grid/gridEngine';
import { widgetSizes } from '../src/modules/dashboard/widgets';
import type { WidgetLayoutItem } from '../src/modules/dashboard/grid/gridTypes';

const item = (id: string, x: number, y: number, size: 'sm' | 'md' | 'lg' = 'sm'): WidgetLayoutItem => ({
    id,
    x,
    y,
    size,
});

describe('sizeDims', () => {
    it('keeps today’s dimensions on the default 4 columns', () => {
        expect(sizeDims('sm', 4)).toEqual({ w: 2, h: 2 });
        expect(sizeDims('md', 4)).toEqual({ w: 4, h: 2 });
        // `lg`, which a board saved before, is the full width it also was.
        expect(sizeDims('lg', 4)).toEqual({ w: 4, h: 2 });
    });

    it('scales with the column count instead of staying absolute', () => {
        expect(sizeDims('md', 6)).toEqual({ w: 6, h: 2 });
        expect(sizeDims('md', 2)).toEqual({ w: 2, h: 2 });
    });

    it('rounds "half" down so two small widgets always fit side by side', () => {
        for (const cols of [2, 3, 4, 5, 6]) {
            const { w } = sizeDims('sm', cols);
            expect(w * 2).toBeLessThanOrEqual(cols);
        }
        expect(sizeDims('sm', 5)).toEqual({ w: 2, h: 2 });
        expect(sizeDims('sm', 3)).toEqual({ w: 1, h: 2 });
    });

    it('never produces a zero-width widget', () => {
        expect(sizeDims('sm', 1).w).toBe(1);
    });

    it('is what rectOf resolves through', () => {
        expect(rectOf(item('a', 1, 2, 'md'), 6)).toEqual({ x: 1, y: 2, w: 6, h: 2 });
    });
});

describe('shouldStack', () => {
    it('stacks a narrow pane and nothing else — the board has four columns', () => {
        expect(shouldStack(0)).toBe(false);
        expect(shouldStack(400)).toBe(true);
        expect(shouldStack(719)).toBe(true);
        expect(shouldStack(720)).toBe(false);
        expect(shouldStack(1200)).toBe(false);
    });
});

describe('pxHeight', () => {
    it('honours a custom row height and gap', () => {
        expect(pxHeight(2)).toBe(2 * 120 + 16);
        expect(pxHeight(2, 100, 8)).toBe(208);
        expect(pxHeight(1, 100, 8)).toBe(100);
    });
});

describe('engine at a non-default column count', () => {
    it('clamps x to the configured width', () => {
        expect(clampX(9, 2, 6)).toBe(4);
        expect(clampX(9, 2, 4)).toBe(2);
    });

    it('packs two small widgets per row on a 6-column grid', () => {
        // sm is 3 wide at 6 columns, so exactly two fit.
        const layout = compact([item('a', 0, 0), item('b', 3, 0), item('c', 0, 2)], 6);
        expect(layout.find((i) => i.id === 'b')).toMatchObject({ x: 3, y: 0 });
        expect(layout.find((i) => i.id === 'c')).toMatchObject({ y: 2 });
    });

    it('finds a free spot within the configured columns', () => {
        const spot = findFreeSpot([item('a', 0, 0, 'md')], sizeDims('sm', 6), 6);
        expect(spot).toEqual({ x: 0, y: 2 });
    });

    it('re-flows a full-width widget when the grid narrows', () => {
        // 'md' is full width, so on 2 columns it can't share a row.
        const layout = compact([item('a', 0, 0, 'md'), item('b', 0, 0, 'md')], 2);
        expect(layout.map((i) => i.y)).toEqual([0, 2]);
        expect(layout.every((i) => i.x === 0)).toBe(true);
    });

    it('keeps a dragged widget inside a narrower grid', () => {
        const layout = moveItem([item('a', 0, 0), item('b', 2, 0)], 'b', 5, 0, 4);
        expect(layout.find((i) => i.id === 'b')?.x).toBeLessThanOrEqual(2);
    });

    it('adds new widgets using the configured columns', () => {
        const layout = addItem([item('a', 0, 0, 'md')], 'b', 'sm', 6);
        expect(layout.find((i) => i.id === 'b')).toMatchObject({ x: 0, y: 2 });
    });

    it('reconciles a saved layout against a changed column count', () => {
        const available: WidgetSizeInfo[] = [
            { id: 'a', sizes: ['sm', 'md'], defaultSize: 'sm' },
            { id: 'b', sizes: ['sm', 'md'], defaultSize: 'sm' },
        ];
        // Saved against 4 columns, now rendered on 2 — 'b' at x:2 no longer fits.
        const layout = reconcileLayout([item('a', 0, 0), item('b', 2, 0)], available, [], 2);
        expect(layout.every((i) => i.x + sizeDims(i.size, 2).w <= 2)).toBe(true);
        expect(layout).toHaveLength(2);
    });
});

describe('dropTargetCell', () => {
    it('snaps using the configured row height and gap', () => {
        // One row step down = rowHeight + gap.
        expect(dropTargetCell({ x: 0, y: 0 }, { dx: 0, dy: 108 }, 100, 100, 8)).toEqual({ x: 0, y: 1 });
        // Just under half a step still rounds back to the original row.
        expect(dropTargetCell({ x: 0, y: 0 }, { dx: 0, dy: 50 }, 100, 100, 8)).toEqual({ x: 0, y: 0 });
    });

    it('defaults to the built-in geometry', () => {
        expect(dropTargetCell({ x: 0, y: 0 }, { dx: 0, dy: 136 }, 100)).toEqual({ x: 0, y: 1 });
    });
});

describe('a board saved before stage 11', () => {
    const sizes: WidgetSizeInfo[] = [{ id: 'a', sizes: ['sm', 'md'], defaultSize: 'sm' }];

    it('drops a width, a height and a hold set by hand: the card is its size', () => {
        const saved = [{ ...item('a', 0, 0, 'sm'), w: 3, h: 6, fixed: true } as WidgetLayoutItem];
        const [a] = reconcileLayout(saved, sizes, [], 4);
        expect(a).toEqual({ id: 'a', x: 0, y: 0, size: 'sm' });
        expect(dimsOf(a, 4)).toEqual(sizeDims('sm', 4));
    });

    it('reads L as the full width, at the widget’s own height', () => {
        const info: WidgetSizeInfo[] = [{ id: 'a', sizes: ['sm', 'md'], defaultSize: 'sm', rows: 4 }];
        const [a] = reconcileLayout([item('a', 0, 0, 'lg')], info, [], 4);
        expect(a.size).toBe('md');
        expect(dimsOf(a, 4)).toEqual({ w: 4, h: 4 });
    });

    it('puts a width the widget no longer offers back to its own', () => {
        const half: WidgetSizeInfo[] = [{ id: 'a', sizes: ['sm'], defaultSize: 'sm' }];
        expect(reconcileLayout([item('a', 0, 0, 'lg')], half, [], 4)[0].size).toBe('sm');
        expect(reconcileLayout([item('a', 0, 0, 'md')], half, [], 4)[0].size).toBe('sm');
    });
});

describe('widgetSizes', () => {
    it('offers half and full, starting where the widget says, two rows tall', () => {
        expect(widgetSizes({ id: 'x' })).toEqual({ sizes: ['sm', 'md'], defaultSize: 'sm', rows: 2 });
        expect(widgetSizes({ id: 'x', sizes: ['sm'], rows: 3 })).toEqual({
            sizes: ['sm'],
            defaultSize: 'sm',
            rows: 3,
        });
    });

    it('reads an L in a definition as full width', () => {
        const s = widgetSizes({ id: 'x', sizes: ['sm', 'md', 'lg'], defaultSize: 'lg' });
        expect(s.sizes).toEqual(['sm', 'md']);
        expect(s.defaultSize).toBe('md');
    });
});
