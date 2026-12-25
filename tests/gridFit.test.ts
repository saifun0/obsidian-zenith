import { describe, it, expect } from 'vitest';
import { flowCards } from '../src/modules/dashboard/grid/gridEngine';
import type { WidgetLayoutItem } from '../src/modules/dashboard/grid/gridTypes';

/**
 * Cards are as tall as what is in them, and stand right up against what is
 * over them. The saved layout says the order and the side; the heights come
 * from the cards.
 */

const GAP = 16;
const COLS = 4;

const item = (id: string, x: number, y: number, size: 'sm' | 'md' = 'sm'): WidgetLayoutItem => ({
    id,
    x,
    y,
    size,
});

const flow = (items: WidgetLayoutItem[], heights: Record<string, number>) => {
    const { tops, total } = flowCards(items, (i) => heights[i.id] ?? 0, GAP, COLS);
    return { tops: Object.fromEntries(tops), total };
};

describe('flowCards', () => {
    it('leaves no hole under a short card', () => {
        const { tops, total } = flow(
            [item('tasks', 0, 0), item('weather', 2, 0), item('study', 2, 2), item('text', 0, 2)],
            { tasks: 300, weather: 120, study: 80, text: 40 }
        );
        expect(tops).toEqual({ tasks: 0, weather: 0, study: 136, text: 316 });
        expect(total).toBe(356);
    });

    it('starts a full-width card under the longer of the two columns', () => {
        const { tops } = flow([item('a', 0, 0), item('b', 2, 0), item('wide', 0, 2, 'md')], {
            a: 100,
            b: 240,
            wide: 60,
        });
        expect(tops.wide).toBe(256);
    });

    it('goes by the place on the board, not by the order of the list', () => {
        const { tops } = flow([item('below', 0, 4), item('above', 0, 0)], { below: 50, above: 90 });
        expect(tops).toEqual({ above: 0, below: 106 });
    });

    it('is nothing for an empty board, and never negative', () => {
        expect(flow([], {})).toEqual({ tops: {}, total: 0 });
        expect(flow([item('a', 0, 0)], { a: -10 }).total).toBe(0);
    });
});
