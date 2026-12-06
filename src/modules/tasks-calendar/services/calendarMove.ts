import type { TaskPatch } from '../../tasks/services/taskFormat';
import { daysBetweenIso } from '../../../core/dateUtils';
import { addDays } from '../../../core/calendarDates';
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
    return FIELD[entry.kind] !== undefined && !entry.task.habit;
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
