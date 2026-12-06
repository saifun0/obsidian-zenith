import { describe, expect, it } from 'vitest';
import {
    busyOf,
    freeWindows,
    missedOf,
    replanTail,
} from '../src/modules/tasks-calendar/services/calendarDay';
import type { CalendarEntry } from '../src/modules/tasks-calendar/services/calendarTasks';
import type { Task } from '../src/store/taskSlice';

function at(id: string, start?: number, end?: number, extra: Partial<Task> = {}): CalendarEntry {
    const h = (m: number) =>
        `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return {
        key: `${id}:due`,
        kind: 'due',
        startMinutes: start,
        endMinutes: end,
        task: {
            id,
            title: id,
            status: 'todo',
            completed: false,
            priority: 'none',
            tags: [],
            subtasks: [],
            filePath: 'a.md',
            lineNumber: 1,
            createdAt: '',
            dueDate: '2026-09-24',
            dueTime: start !== undefined ? h(start) : undefined,
            ...extra,
        },
    };
}

describe('free windows', () => {
    it('are the gaps of half an hour or more between tasks, classes and prayers', () => {
        const busy = busyOf(
            [
                at('a', 9 * 60, 10 * 60),
                at('b', 10 * 60 + 15, 11 * 60),
                at('done', 12 * 60, 15 * 60, { status: 'done' }),
            ],
            60,
            [{ start: 13 * 60, end: 14 * 60 + 30 }],
            [15 * 60 + 40]
        );
        expect(freeWindows(busy, 8 * 60, 18 * 60)).toEqual([
            { start: 480, end: 540 },
            { start: 660, end: 780 },
            { start: 870, end: 940 },
            { start: 960, end: 1080 },
        ]);
    });
});

describe('the rest of the day, rebuilt', () => {
    it('puts what went by after now, around what holds the day, and spills the rest', () => {
        const entries = [
            at('missed1', 9 * 60, 10 * 60),
            at('missed2', 10 * 60, 12 * 60),
            at('later', 14 * 60, 15 * 60),
            at('allday'),
            at('closed', 9 * 60, 10 * 60, { status: 'done' }),
        ];
        expect(missedOf(entries, 13 * 60, 60).map((e) => e.task.id)).toEqual([
            'missed1',
            'missed2',
        ]);
        const plan = replanTail(entries, 13 * 60 + 2, 60, [], [15 * 60 + 30], 18 * 60);
        // 13:05–14:00 is too short for an hour, 15:00–15:30 too; after asr it fits.
        expect(plan.placed.map((p) => [p.entry.task.id, p.start, p.end])).toEqual([
            ['missed1', 950, 1010],
        ]);
        // Two hours are not left before 18:00: tomorrow.
        expect(plan.spilled.map((e) => e.task.id)).toEqual(['missed2']);
    });
});
