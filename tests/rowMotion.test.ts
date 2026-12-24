// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useRowMotion, type RowMotionOptions } from '../src/components/shared/useRowMotion';
import { Rolling } from '../src/components/shared/Rolling';
import { useZenithStore } from '../src/store';
import { getTodayString } from '../src/core/dateUtils';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(
    HTMLElement.prototype as { setCssStyles?: (styles: Record<string, string>) => void }
).setCssStyles = function (this: HTMLElement, styles: Record<string, string>) {
    Object.assign(this.style, styles);
};

interface Row {
    name: string;
    part?: string;
}
const moves: Array<{ name: string; from: string; to: string }> = [];
let host: HTMLElement;
let root: Root;

/** Every row twenty pixels tall, in the order it stands on the page. */
function rowTop(el: HTMLElement): number {
    const rows = [...host.querySelectorAll('[data-row]')];
    return Math.max(0, rows.indexOf(el)) * 20;
}

const List = ({ rows, ...options }: { rows: Row[] } & RowMotionOptions) => {
    const ref = useRef<HTMLDivElement>(null);
    useRowMotion(ref, rows.map((r) => r.name + (r.part ?? '')).join(' '), options);
    return h(
        'div',
        { ref },
        rows.map((r) =>
            h('p', { key: r.name, 'data-row': r.name, 'data-part': r.part ?? 'open' }, r.name)
        )
    );
};
const draw = (props: { rows: Row[] } & RowMotionOptions) =>
    act(async () => root.render(h(List, props)));

beforeEach(() => {
    moves.length = 0;
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement
    ) {
        const top = this.dataset.row ? rowTop(this) : 0;
        return { top, left: 0, width: 100, height: 20 } as DOMRect;
    });
    Object.assign(HTMLElement.prototype, {
        getAnimations: () => [],
        animate(this: HTMLElement, frames: Keyframe[]) {
            moves.push({
                name: this.textContent ?? '',
                from: String(frames[0].transform),
                to: String(frames[1].transform),
            });
            return {};
        },
    });
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    document.body.className = '';
    vi.restoreAllMocks();
});

const [a, b, c] = ['a', 'b', 'c'].map((name) => ({ name }));

describe('rows that move to their places', () => {
    it('draws the first time without moving anything', async () => {
        await draw({ rows: [a, b, c] });
        expect(moves).toEqual([]);
    });

    it('takes a closed row down past the others, which close up', async () => {
        await draw({ rows: [a, b, c] });
        await draw({ rows: [b, c, { name: 'a', part: 'done' }] });
        expect(moves).toEqual([
            { name: 'b', from: 'translate(0px, 20px)', to: 'none' },
            { name: 'c', from: 'translate(0px, 20px)', to: 'none' },
            { name: 'a', from: 'translate(0px, -40px)', to: 'none' },
        ]);
    });

    it('flies a row to the fold that has taken it', async () => {
        await draw({ rows: [a, b, c] });
        await draw({ rows: [b, c], folded: new Map([['a', 'c']]) });
        expect(moves.at(-1)).toEqual({ name: 'a', from: 'none', to: 'translateY(20px)' });
    });

    it('leaves a row alone that is gone for another reason', async () => {
        await draw({ rows: [a, b] });
        await draw({ rows: [b] });
        expect(moves.map((m) => m.name)).toEqual(['b']);
    });

    it('does not move from one page to the next, nor with motion off', async () => {
        await draw({ rows: [a, b, c], scene: 'all' });
        await draw({ rows: [c, a], scene: 'done' });
        expect(moves).toEqual([]);
        document.body.className = 'zenith-no-motion';
        await draw({ rows: [a, c], scene: 'done' });
        expect(moves).toEqual([]);
    });
});

describe('a figure that changes', () => {
    it('shows the old one on its way out only while it leaves', async () => {
        vi.useFakeTimers();
        await act(async () => root.render(h(Rolling, { value: 5 })));
        expect(host.textContent).toBe('5');
        await act(async () => root.render(h(Rolling, { value: 4 })));
        expect(host.querySelector('.zenith-roll__old')?.textContent).toBe('5');
        await act(async () => vi.advanceTimersByTime(400));
        expect(host.textContent).toBe('4');
        vi.useRealTimers();
    });
});

describe('closing a task', () => {
    it('stamps today at once, before the note is read again', () => {
        const { setTasks, setTaskStatus } = useZenithStore.getState();
        setTasks([{ id: 'n:1', title: 'x', status: 'todo' }] as never);
        setTaskStatus('n:1', 'done');
        expect(useZenithStore.getState().tasks[0].doneDate).toBe(getTodayString());
        setTaskStatus('n:1', 'todo');
        expect(useZenithStore.getState().tasks[0].doneDate).toBeUndefined();
    });
});
