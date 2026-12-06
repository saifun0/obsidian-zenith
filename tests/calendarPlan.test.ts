import { describe, expect, it } from 'vitest';
import { dayLoad, undatedTasks } from '../src/modules/tasks-calendar/services/calendarPlan';
import type { CalendarEntry } from '../src/modules/tasks-calendar/services/calendarTasks';
import type { Task } from '../src/store/taskSlice';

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

const at = (t: Task, start?: number, end?: number): CalendarEntry => ({
    key: `${t.id}:due`,
    task: t,
    kind: 'due',
    startMinutes: start,
    endMinutes: end,
});

describe('dayLoad', () => {
    it('adds hours, the default slot, estimates and what else holds the day', () => {
        const entries = [
            at(task({ id: 'a' }), 600, 690),
            at(task({ id: 'b' }), 900),
            at(task({ id: 'c', timerMinutes: 45 })),
            at(task({ id: 'd' })),
        ];
        expect(dayLoad(entries, 30, [{ start: 480, end: 570 }])).toBe(90 + 30 + 45 + 90);
    });

    it('counts a task once, and nothing closed', () => {
        const a = task({ id: 'a', timerMinutes: 20 });
        const done = task({ id: 'done', status: 'done', timerMinutes: 60 });
        expect(dayLoad([at(a), { ...at(a), kind: 'start' }, at(done)], 30)).toBe(20);
    });
});

describe('undatedTasks', () => {
    it('keeps the open tasks with no day, the urgent first', () => {
        const tasks = [
            task({ id: 'low', priority: 'low' }),
            task({ id: 'dated', dueDate: '2026-09-24' }),
            task({ id: 'started', startDate: '2026-09-24' }),
            task({ id: 'done', status: 'done' }),
            task({ id: 'habit', habit: true } as Partial<Task> & { id: string }),
            task({ id: 'high', priority: 'high' }),
            task({ id: 'daily', filePath: 'daily/2026-09-24.md' }),
        ];
        expect(
            undatedTasks(tasks, (t) => t.filePath.startsWith('daily/')).map((t) => t.id)
        ).toEqual(['high', 'low']);
    });
});
