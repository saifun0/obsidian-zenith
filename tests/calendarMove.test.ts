import { describe, expect, it } from 'vitest';
import {
    buildCalendar,
    overdueEntries,
    spansOn,
    type CalendarEntry,
    type CalendarSpan,
} from '../src/modules/tasks-calendar/services/calendarTasks';
import {
    canMoveEntry,
    dayDelta,
    moveEntryPatch,
    moveSpanPatch,
    unsetEntryPatch,
    clearTimePatch,
    moveTargets,
    entryDate,
} from '../src/modules/tasks-calendar/services/calendarMove';
import type { Task } from '../src/store/taskSlice';

const TODAY = '2026-07-28';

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

const entry = (t: Task, kind: CalendarEntry['kind']): CalendarEntry => ({
    key: `${t.id}:${kind}`,
    task: t,
    kind,
});

describe('moving a chip to another day', () => {
    it('moves the date the chip stands for, and only that one', () => {
        const t = task({ id: 'a', startDate: '2026-07-27', dueDate: '2026-07-31' });
        expect(moveEntryPatch(entry(t, 'start'), '2026-07-29')).toEqual({
            patch: { startDate: '2026-07-29' },
            undo: { startDate: '2026-07-27' },
        });
        expect(moveEntryPatch(entry(t, 'due'), '2026-08-02')?.patch).toEqual({
            dueDate: '2026-08-02',
        });
    });

    it('moves an overdue task by its deadline', () => {
        const t = task({ id: 'a', dueDate: '2026-07-20' });
        expect(moveEntryPatch(entry(t, 'overdue'), TODAY)?.patch).toEqual({ dueDate: TODAY });
    });

    it('gives an undated task from a daily note a deadline, and takes it back on undo', () => {
        const t = task({ id: 'a' });
        expect(moveEntryPatch(entry(t, 'dailyNote'), '2026-07-30')).toEqual({
            patch: { dueDate: '2026-07-30' },
            undo: { dueDate: null },
        });
    });

    it('leaves finished tasks where they were finished', () => {
        const t = task({ id: 'a', status: 'done', doneDate: '2026-07-20' });
        expect(canMoveEntry(entry(t, 'done'))).toBe(false);
        expect(moveEntryPatch(entry(t, 'done'), TODAY)).toBeNull();
    });

    it('does nothing when dropped where it was', () => {
        const t = task({ id: 'a', dueDate: '2026-07-30' });
        expect(moveEntryPatch(entry(t, 'due'), '2026-07-30')).toBeNull();
    });
});

describe('moving a bar', () => {
    const span: CalendarSpan = {
        key: 'a:span',
        task: task({ id: 'a', startDate: '2026-07-29', dueDate: '2026-08-02' }),
        from: '2026-07-29',
        to: '2026-08-02',
    };

    it('shifts both ends by the same days, across a month', () => {
        expect(moveSpanPatch(span, 3)).toEqual({
            patch: { startDate: '2026-08-01', dueDate: '2026-08-05' },
            undo: { startDate: '2026-07-29', dueDate: '2026-08-02' },
        });
        expect(moveSpanPatch(span, -2)?.patch).toEqual({
            startDate: '2026-07-27',
            dueDate: '2026-07-31',
        });
    });

    it('does nothing for no days', () => {
        expect(moveSpanPatch(span, 0)).toBeNull();
    });

    it('counts days signed, either way', () => {
        expect(dayDelta('2026-07-29', '2026-08-01')).toBe(3);
        expect(dayDelta('2026-08-01', '2026-07-29')).toBe(-3);
    });
});

describe('the overdue, in the month', () => {
    const opts = { today: TODAY, spanDays: true, showDailyNotes: true, hideDone: false };

    it('stay on the day they were due when not pinned to today', () => {
        const tasks = [task({ id: 'a', dueDate: '2026-07-20' })];
        const calendar = buildCalendar(tasks, { ...opts, pinOverdue: false });
        expect(calendar.byDate.get('2026-07-20')?.map((e) => e.kind)).toEqual(['overdue']);
        expect(calendar.byDate.get(TODAY)).toBeUndefined();
        expect(calendar.byDate.get('2026-07-20')?.[0].overdueBy).toBe(8);
    });

    it('are listed once each, the longest overdue first', () => {
        const tasks = [
            task({ id: 'late', dueDate: '2026-07-26' }),
            task({ id: 'later', dueDate: '2026-07-10' }),
            task({ id: 'fine', dueDate: '2026-08-01' }),
        ];
        for (const pinOverdue of [true, false]) {
            const list = overdueEntries(buildCalendar(tasks, { ...opts, pinOverdue }));
            expect(list.map((e) => e.task.id)).toEqual(['later', 'late']);
        }
    });

    it('lists the bars running through a day', () => {
        const tasks = [task({ id: 'run', startDate: '2026-07-27', dueDate: '2026-08-03' })];
        const calendar = buildCalendar(tasks, opts);
        expect(spansOn(calendar, '2026-07-30').map((s) => s.task.id)).toEqual(['run']);
        expect(spansOn(calendar, '2026-08-04')).toEqual([]);
    });
});

describe("the menu's moves", () => {
    it('takes a due date off with its hour, and gives both back', () => {
        const t = task({ id: 'a', dueDate: '2026-07-30', dueTime: '10:00', dueEndTime: '11:00' });
        expect(unsetEntryPatch(entry(t, 'due'))).toEqual({
            patch: { dueDate: null, dueTime: null, dueEndTime: null },
            undo: { dueDate: '2026-07-30', dueTime: '10:00', dueEndTime: '11:00' },
        });
    });

    it("takes a start off and leaves the hour, which is the due date's", () => {
        const t = task({
            id: 'a',
            startDate: '2026-07-29',
            dueDate: '2026-07-30',
            dueTime: '10:00',
        });
        expect(unsetEntryPatch(entry(t, 'start'))).toEqual({
            patch: { startDate: null },
            undo: { startDate: '2026-07-29' },
        });
    });

    it('clears an hour, keeping the day', () => {
        const t = task({ id: 'a', dueDate: '2026-07-30', dueTime: '10:00' });
        expect(clearTimePatch(t)).toEqual({
            patch: { dueTime: null, dueEndTime: null },
            undo: { dueTime: '10:00', dueEndTime: null },
        });
        expect(clearTimePatch(task({ id: 'b', dueDate: '2026-07-30' }))).toBeNull();
    });

    it("never moves a goal's habit, which has no date of its own", () => {
        const t = task({ id: 'h', dueDate: TODAY, habit: true });
        expect(canMoveEntry(entry(t, 'due'))).toBe(false);
        expect(moveEntryPatch(entry(t, 'due'), '2026-07-30')).toBeNull();
        expect(unsetEntryPatch(entry(t, 'due'))).toBeNull();
    });

    it('names the day a chip stands for', () => {
        const t = task({ id: 'a', startDate: '2026-07-29', dueDate: '2026-07-30' });
        expect(entryDate(entry(t, 'start'))).toBe('2026-07-29');
        expect(entryDate(entry(t, 'due'))).toBe('2026-07-30');
        expect(entryDate(entry(t, 'done'))).toBeUndefined();
    });

    it("offers tomorrow, the coming Saturday and next week's first day", () => {
        // 2026-07-28 is a Tuesday.
        expect(moveTargets(TODAY, 'mon')).toEqual({
            today: TODAY,
            tomorrow: '2026-07-29',
            weekend: '2026-08-01',
            nextWeek: '2026-08-03',
        });
        expect(moveTargets(TODAY, 'sun').nextWeek).toBe('2026-08-02');
        // From a Friday the weekend is tomorrow.
        expect(moveTargets('2026-07-31', 'mon').weekend).toBe('2026-08-01');
    });
});
