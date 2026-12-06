import { describe, expect, it } from 'vitest';
import { buildCalendar } from '../src/modules/tasks-calendar/services/calendarTasks';
import {
    entryMarks,
    withPicked,
    withRecurrences,
} from '../src/modules/tasks-calendar/services/calendarGhosts';
import type { Task } from '../src/store/taskSlice';

const TODAY = '2026-09-24';

function task(partial: Partial<Task> & { id: string }): Task {
    return {
        title: partial.id,
        status: 'todo',
        completed: false,
        priority: 'none',
        tags: [],
        subtasks: [],
        filePath: 'tasks/inbox.md',
        lineNumber: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        ...partial,
    };
}

const week = [
    '2026-09-21',
    '2026-09-22',
    '2026-09-23',
    '2026-09-24',
    '2026-09-25',
    '2026-09-26',
    '2026-09-27',
];

describe('withRecurrences', () => {
    it('draws the repeats after the task and after today, and nothing else', () => {
        const daily = task({
            id: 'd',
            dueDate: '2026-09-24',
            recurrence: 'every day',
            dueTime: '09:00',
        });
        const tasks = [daily];
        const cal = withRecurrences(buildCalendar(tasks, { today: TODAY }), tasks, week, TODAY);
        const ghosts = [...cal.byDate.entries()].flatMap(([date, list]) =>
            list.filter((e) => e.ghost).map((e) => [date, e.startMinutes])
        );
        expect(ghosts).toEqual([
            ['2026-09-25', 540],
            ['2026-09-26', 540],
            ['2026-09-27', 540],
        ]);
    });

    it('leaves out what is done, a habit, and a rule counted from when it is done', () => {
        const tasks = [
            task({ id: 'a', dueDate: TODAY, recurrence: 'every day', status: 'done' }),
            task({ id: 'b', dueDate: TODAY, recurrence: 'every day when done' }),
            task({
                id: 'c',
                dueDate: TODAY,
                recurrence: 'every day',
                habit: true,
            } as Partial<Task> & { id: string }),
        ];
        const base = buildCalendar(tasks, { today: TODAY });
        expect(withRecurrences(base, tasks, week, TODAY)).toBe(base);
    });
});

describe('withPicked', () => {
    it('marks the picked tasks, not their ghosts', () => {
        const daily = task({ id: 'd', dueDate: TODAY, recurrence: 'every day' });
        const cal = withPicked(
            withRecurrences(buildCalendar([daily], { today: TODAY }), [daily], week, TODAY),
            new Set(['d'])
        );
        const marks = [...cal.byDate.values()].flat().map(entryMarks);
        expect(marks[0]).toBe('is-picked');
        expect(marks.slice(1).every((m) => m === 'is-ghost')).toBe(true);
    });
});
