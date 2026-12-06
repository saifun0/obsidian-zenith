import type { Task } from '../../../store/taskSlice';
import { PRIORITY_WEIGHT } from '../../../core/constants';
import type { CalendarEntry } from './calendarTasks';

/**
 * Planning a day, as arithmetic: how much of it is spoken for, and which
 * tasks are waiting for a day at all.
 */

/** A stretch of a day something else holds — a class, say. */
export interface Taken {
    start: number;
    end: number;
}

/**
 * Minutes a day asks for: each open task once — its hours when it has them
 * (the default slot when only a start is stated), its `⏲` estimate when it
 * has no hour — and whatever else holds part of the day.
 *
 * A task with neither an hour nor an estimate counts nothing: how long it
 * takes was never said, and guessing would make every list look full.
 */
export function dayLoad(
    entries: CalendarEntry[],
    defaultSlot: number,
    taken: Taken[] = []
): number {
    const seen = new Set<string>();
    let minutes = 0;
    for (const { task, startMinutes, endMinutes } of entries) {
        if (seen.has(task.id) || task.status === 'done' || task.status === 'cancelled') continue;
        seen.add(task.id);
        if (startMinutes !== undefined) {
            minutes += Math.max(0, (endMinutes ?? startMinutes + defaultSlot) - startMinutes);
        } else if (task.timerMinutes && task.timerMinutes > 0) {
            minutes += task.timerMinutes;
        }
    }
    for (const t of taken) minutes += Math.max(0, t.end - t.start);
    return minutes;
}

/**
 * The open tasks with no day: no due date, no start, nothing scheduled — the
 * ones a calendar cannot show, and the ones a plan is made from. A goal's
 * habit has a day (today, until its week is done); a task in a daily note is
 * on that note's day when `onNoteDay` says so.
 */
export function undatedTasks(tasks: Task[], onNoteDay?: (task: Task) => boolean): Task[] {
    return tasks
        .filter(
            (task) =>
                task.status !== 'done' &&
                task.status !== 'cancelled' &&
                !task.dueDate &&
                !task.startDate &&
                !task.scheduledDate &&
                !task.habit &&
                !onNoteDay?.(task)
        )
        .sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);
}
