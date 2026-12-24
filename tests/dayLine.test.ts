// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DayLine, dayLineFrom } from '../src/components/shared/DayLine';
import { CLOSING_MS, useClosing } from '../src/modules/tasks-calendar/components/useClosing';
import type { Task } from '../src/store/taskSlice';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
});

const left = (sel: string) =>
    host.querySelector<HTMLElement>(sel)?.style.getPropertyValue('inset-inline-start');

describe('the day as a line', () => {
    it('starts at eight, or as early as anything on it', () => {
        expect(dayLineFrom([], null)).toBe(480);
        expect(dayLineFrom([{ key: 'a', start: 390, end: 420 }], null)).toBe(240);
        expect(dayLineFrom([], 100)).toBe(0);
    });

    it('puts now, what is on it and what is free in their places', async () => {
        const onGap = vi.fn();
        const gap = { start: 960, end: 1080, title: 'free' };
        await act(async () =>
            root.render(
                h(DayLine, {
                    parts: [{ key: 'a', start: 720, end: 960, tone: 'class' }],
                    now: 600,
                    gaps: [gap],
                    onGap,
                    label: 'today',
                })
            )
        );
        expect(left('.zenith-dayline__part')).toBe('25%');
        expect(left('.zenith-dayline__needle')).toBe('12.5%');
        expect(host.querySelector('.zenith-dayline__now')?.textContent).toBe('10:00');
        expect(host.querySelector('.zenith-dayline')?.getAttribute('role')).toBe('group');
        await act(async () => host.querySelector<HTMLElement>('.zenith-dayline__gap')!.click());
        expect(onGap).toHaveBeenCalledWith(gap);
    });

    it('has no needle on another day, and is a picture without words', async () => {
        await act(async () => root.render(h(DayLine, { parts: [], size: 'strip' })));
        expect(host.querySelector('.zenith-dayline__needle')).toBeNull();
        expect(host.querySelector('.zenith-dayline')?.getAttribute('aria-hidden')).toBe('true');
    });
});

describe('the moment after a task is closed', () => {
    const task = (id: string, status: string, title = id) =>
        ({ id, status, title }) as unknown as Task;
    let closing: ReturnType<typeof useClosing>;
    const Probe = () => {
        closing = useClosing();
        return null;
    };

    beforeEach(async () => {
        vi.useFakeTimers();
        await act(async () => root.render(h(Probe)));
    });

    it('goes on placing it as it was, and then lets it go', async () => {
        const now = [task('1', 'done'), task('2', 'todo')];
        await act(async () => closing.hold(task('1', 'todo')));
        expect(closing.asPlaced(now).map((x) => x.status)).toEqual(['todo', 'todo']);
        await act(async () => vi.advanceTimersByTime(CLOSING_MS));
        expect(closing.asPlaced(now)).toBe(now);
    });

    it('waits for the last of several, so that they leave together', async () => {
        await act(async () => closing.hold(task('1', 'todo')));
        await act(async () => vi.advanceTimersByTime(CLOSING_MS - 100));
        await act(async () => closing.hold(task('2', 'todo')));
        await act(async () => vi.advanceTimersByTime(CLOSING_MS - 100));
        expect([...closing.held.keys()]).toEqual(['1', '2']);
        await act(async () => vi.advanceTimersByTime(100));
        expect(closing.held.size).toBe(0);
    });

    it('gives back what the task was, and holds no other that took its line', async () => {
        await act(async () => closing.hold(task('1', 'in-progress')));
        expect(closing.asPlaced([task('1', 'todo', 'another')])[0].title).toBe('another');
        let was: Task | undefined;
        await act(async () => {
            was = closing.release('1');
        });
        expect(was?.status).toBe('in-progress');
        expect(closing.held.size).toBe(0);
    });
});
