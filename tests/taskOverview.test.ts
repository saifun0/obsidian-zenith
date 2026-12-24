import { describe, expect, it } from 'vitest';
import type { SubTask, Task } from '../src/store/taskSlice';
import {
    daySummary,
    nextStep,
    taskHolding,
    weekLoad,
} from '../src/modules/tasks/services/taskOverview';
import { toToday } from '../src/modules/tasks/services/spreadOverdue';
import { buildGroups } from '../src/modules/tasks/components/TaskList';
import { computeTaskStats } from '../src/modules/tasks/services/taskStats';

/** What the Tasks page says about the day, the week and the next thing to do. */

// A Thursday.
const TODAY = '2026-12-24';

let line = 0;
const task = (over: Partial<Task> = {}): Task =>
    ({
        id: `a:${++line}`,
        title: `Task ${line}`,
        status: 'todo',
        completed: false,
        priority: 'none',
        tags: [],
        filePath: 'a.md',
        lineNumber: line,
        subtasks: [],
        ...over,
    }) as unknown as Task;
const sub = (lineNumber: number, over: Partial<SubTask> = {}): SubTask => ({
    title: `Step ${lineNumber}`,
    status: 'todo',
    completed: false,
    lineNumber,
    subtasks: [],
    ...over,
});
const done = (doneDate: string, over: Partial<Task> = {}) =>
    task({ status: 'done', completed: true, doneDate, ...over });

describe('the day in a sentence', () => {
    it('counts today, what is late and what was closed, and finds the next hour', () => {
        const day = daySummary(
            [
                task({ dueDate: TODAY, dueTime: '09:30' }),
                task({ dueDate: TODAY, dueTime: '15:00' }),
                task({ dueDate: TODAY, dueTime: '18:00' }),
                task({ dueDate: '2026-12-20' }),
                task({ dueDate: '2026-12-25' }),
                done(TODAY),
                done('2026-12-23'),
            ],
            TODAY,
            '12:00'
        );
        expect(day).toEqual({ today: 3, late: 1, done: 1, next: '15:00' });
    });

    it('names no hour once they have all passed', () => {
        const day = daySummary([task({ dueDate: TODAY, dueTime: '09:30' })], TODAY, '12:00');
        expect(day.next).toBeUndefined();
    });
});

describe('the week', () => {
    it('counts each day and names the freest of those ahead', () => {
        const week = weekLoad(
            [
                task({ dueDate: '2026-12-25' }),
                task({ dueDate: '2026-12-25' }),
                task({ dueDate: '2026-12-26' }),
            ],
            TODAY,
            'mon'
        );
        expect(week.days.map((day) => day.count)).toEqual([0, 0, 0, 0, 2, 1, 0]);
        // Not Monday to Wednesday, as empty: they are behind.
        expect(week.freest).toBe('2026-12-27');
    });
});

describe('the next subtask', () => {
    it('is the one in progress, else the first open', () => {
        const closed = sub(1, { status: 'done', completed: true });
        expect(nextStep([closed, sub(2), sub(3)])?.lineNumber).toBe(2);
        expect(nextStep([closed, sub(2), sub(3, { status: 'in-progress' })])?.lineNumber).toBe(3);
        expect(nextStep([closed])).toBeUndefined();
    });

    it('belongs to the task it stands under, at any depth', () => {
        const root = task({ lineNumber: 500, subtasks: [sub(501, { subtasks: [sub(502)] })] });
        expect(taskHolding([task(), root], 'a.md', 502)).toBe(root);
        expect(taskHolding([root], 'b.md', 502)).toBeUndefined();
    });
});

describe('all to today', () => {
    it('moves what is late and nothing else', () => {
        const late = task({ dueDate: '2026-12-20' });
        const moves = toToday([late, task({ dueDate: TODAY }), task(), done('2026-12-20')], TODAY);
        expect(moves).toHaveLength(1);
        expect(moves[0]).toMatchObject({ task: late, to: TODAY });
    });
});

describe('statistics', () => {
    const stats = computeTaskStats(
        [
            // Two on a Tuesday, one on a Wednesday, one before the week.
            done('2026-12-22', { tags: ['home'] }),
            done('2026-12-22'),
            done('2026-12-23', { tags: ['home', 'work'] }),
            done('2026-11-02', { tags: ['old'] }),
            task({ tags: ['open'] }),
        ],
        TODAY,
        'week'
    );

    it('counts by tag only what was closed in the range, the untagged last', () => {
        expect(stats.closedByTag).toEqual([
            { tag: 'home', count: 2 },
            { tag: 'work', count: 1 },
            { tag: '', count: 1 },
        ]);
    });

    it('names the weekday most was closed on', () => {
        expect(stats.bestWeekday).toBe(2);
        expect(computeTaskStats([task()], TODAY, 'week').bestWeekday).toBeNull();
    });

    it('lists the last closed, the latest first, whatever the range', () => {
        expect(stats.recent.map((t) => t.doneDate)).toEqual([
            '2026-12-23',
            '2026-12-22',
            '2026-12-22',
            '2026-11-02',
        ]);
    });
});

describe('what is closed goes to the bottom', () => {
    const t = ((key: string) => key) as never;
    const items = (tasks: Task[]) => tasks.map((task) => ({ task }));

    it("puts today's under Today, and leaves the days before to Done", () => {
        const [now, open, before] = [done(TODAY), task({ dueDate: TODAY }), done('2026-12-20')];
        const groups = buildGroups(items([now, open, before]), 'smart', t, TODAY);
        const at = (id: string) => groups.find((group) => group.id === id);
        expect(at('today')?.items.map((it) => it.task)).toEqual([open]);
        expect(at('today')?.closed?.map((it) => it.task)).toEqual([now]);
        expect(at('done')?.items.map((it) => it.task)).toEqual([before]);
    });

    it('sinks it in a list without groups', () => {
        const [closed, open] = [done(TODAY), task()];
        const [all] = buildGroups(items([closed, open]), 'none', t, TODAY);
        expect(all.items.map((it) => it.task)).toEqual([open, closed]);
    });
});
