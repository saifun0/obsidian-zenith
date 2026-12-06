import type { TaskPatch } from '../../tasks/services/taskFormat';
import { daysBetweenIso } from '../../../core/dateUtils';
import { addDays, isoToDate, startOfWeek, type WeekStart } from '../../../core/calendarDates';
import type { Task } from '../../../store/taskSlice';
import type { CalendarEntry, CalendarSpan, EntryKind } from './calendarTasks';

/**
 * Moving a task to another day of the month, as arithmetic.
 *
 * A chip is on a day for a reason — it is due then, starts then, is scheduled
 * then — and dragging it to another day moves *that* date and no other. The
 * "starts Monday" chip of a task due Friday moves the start; the deadline stays
 * where it was. A bar is the stretch between two dates, so it moves whole.
 */

/** The date field each kind of chip stands for. Finished ones stay where they were done. */
const FIELD: Partial<Record<EntryKind, 'dueDate' | 'startDate' | 'scheduledDate'>> = {
    overdue: 'dueDate',
    due: 'dueDate',
    recurrence: 'dueDate',
    start: 'startDate',
    scheduled: 'scheduledDate',
    // An undated task from a daily note, put on a day, is due on it: that is
    // the one date a task is read by everywhere else.
    dailyNote: 'dueDate',
};

/** Whether this chip can be dragged to another day. */
export function canMoveEntry(entry: CalendarEntry): boolean {
    // A goal's habit is under today because its week is not done, not because
    // it has a date: there is none to move.
    return FIELD[entry.kind] !== undefined && !entry.task.habit && !entry.ghost;
}

/** The date the chip stands for — what moving it changes. */
export function entryDate(entry: CalendarEntry): string | undefined {
    const field = FIELD[entry.kind];
    return field ? entry.task[field] : undefined;
}

/** The change that puts `entry` on `to`, and what it was — for the undo. Null when nothing moves. */
export function moveEntryPatch(
    entry: CalendarEntry,
    to: string
): { patch: TaskPatch; undo: TaskPatch } | null {
    const field = FIELD[entry.kind];
    if (!field || entry.task.habit) return null;
    const was = entry.task[field] ?? null;
    if (was === to) return null;
    return { patch: { [field]: to }, undo: { [field]: was } };
}

/** The change that shifts a bar by `days`, both ends together. */
export function moveSpanPatch(
    span: CalendarSpan,
    days: number
): { patch: TaskPatch; undo: TaskPatch } | null {
    if (days === 0) return null;
    return {
        patch: { startDate: addDays(span.from, days), dueDate: addDays(span.to, days) },
        undo: { startDate: span.from, dueDate: span.to },
    };
}

/** Days from one date to another, signed. */
export function dayDelta(from: string, to: string): number {
    return daysBetweenIso(from, to);
}

/**
 * The change that takes `entry` off the calendar: the date it stands on is
 * cleared. A due date takes its hour with it — an hour belongs to a day, and
 * a task line with `⏰` and no `📅` is one the editor refuses.
 */
export function unsetEntryPatch(
    entry: CalendarEntry
): { patch: TaskPatch; undo: TaskPatch } | null {
    const field = FIELD[entry.kind];
    if (!field || entry.task.habit) return null;
    const { task } = entry;
    const patch: TaskPatch = { [field]: null };
    const undo: TaskPatch = { [field]: task[field] ?? null };
    if (field === 'dueDate' && task.dueTime) {
        patch.dueTime = null;
        patch.dueEndTime = null;
        undo.dueTime = task.dueTime;
        undo.dueEndTime = task.dueEndTime ?? null;
    }
    return { patch, undo };
}

/** The change that takes the hour off a task, keeping its day. */
export function clearTimePatch(task: Task): { patch: TaskPatch; undo: TaskPatch } | null {
    if (!task.dueTime) return null;
    return {
        patch: { dueTime: null, dueEndTime: null },
        undo: { dueTime: task.dueTime, dueEndTime: task.dueEndTime ?? null },
    };
}

/** The days a task is most often put off to, from `today`. */
export interface MoveTargets {
    today: string;
    tomorrow: string;
    /** The coming Saturday — tomorrow's, if tomorrow is one. */
    weekend: string;
    /** The first day of next week. */
    nextWeek: string;
}

export function moveTargets(today: string, weekStart: WeekStart): MoveTargets {
    const tomorrow = addDays(today, 1);
    let weekend = tomorrow;
    for (let i = 0; i < 7 && isoToDate(weekend).getDay() !== 6; i++) {
        weekend = addDays(weekend, 1);
    }
    return {
        today,
        tomorrow,
        weekend,
        nextWeek: startOfWeek(addDays(today, 7), weekStart),
    };
}
