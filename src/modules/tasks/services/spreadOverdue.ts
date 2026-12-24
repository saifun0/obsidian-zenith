import { PRIORITY_WEIGHT } from '../../../core/constants';
import type { Task } from '../../../store/taskSlice';
import type { TaskPatch } from './taskFormat';
import { addDays } from './taskBuckets';

/**
 * Overdue tasks, dealt out over the days ahead.
 *
 * A pile of late tasks is not a plan, and the way out of it used to be one date
 * at a time. This gives each a day: the most important first, onto the nearest
 * day with room, a few to a day, so that clearing the pile does not make a new
 * one tomorrow.
 *
 * Only the day changes. A task keeps its hour, its repeat and its line.
 */

export interface SpreadOptions {
    /** Minutes already spoken for on a day — classes, tasks with hours. */
    minutesOn?: (date: string) => number;
    /** The hours a day may hold, from the calendar's settings; 0 for no limit. */
    dayHours?: number;
    /** Too late in the day to give today anything more. */
    skipToday?: boolean;
}

export interface SpreadMove {
    task: Task;
    to: string;
    patch: TaskPatch;
    undo: TaskPatch;
}

/** How many late tasks one day is given. */
const PER_DAY = 3;
/** Open tasks at which a day is full, counting its own. */
const FULL = 6;
/** The days ahead that are looked at. */
const HORIZON = 14;

const isOpen = (task: Task) => task.status !== 'done' && task.status !== 'cancelled';

/** The date that makes a task late: its deadline, or the day it was planned for. */
function lateField(task: Task, today: string): 'dueDate' | 'scheduledDate' | null {
    if (!isOpen(task) || task.habit) return null;
    if (task.dueDate) return task.dueDate < today ? 'dueDate' : null;
    return task.scheduledDate && task.scheduledDate < today ? 'scheduledDate' : null;
}

export function lateTasks(tasks: readonly Task[], today: string): Task[] {
    return tasks.filter((task) => lateField(task, today) !== null);
}

/** The move of one late task onto a day, and the way back. */
function moveTo(task: Task, to: string, today: string): SpreadMove {
    const field = lateField(task, today) as 'dueDate' | 'scheduledDate';
    return { task, to, patch: { [field]: to }, undo: { [field]: task[field] ?? null } };
}

/** All of them onto today, however many: for a pile that is really today's. */
export function toToday(tasks: readonly Task[], today: string): SpreadMove[] {
    return lateTasks(tasks, today).map((task) => moveTo(task, today, today));
}

export function spreadOverdue(
    tasks: readonly Task[],
    today: string,
    { minutesOn, dayHours = 0, skipToday = false }: SpreadOptions = {}
): SpreadMove[] {
    const late = lateTasks(tasks, today).sort(
        (a, b) =>
            PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority] ||
            (a.dueDate ?? a.scheduledDate ?? '').localeCompare(b.dueDate ?? b.scheduledDate ?? '')
    );
    if (late.length === 0) return [];

    const days = Array.from({ length: HORIZON }, (_, i) => addDays(today, i + (skipToday ? 1 : 0)));
    const own = new Map<string, number>();
    for (const task of tasks) {
        if (!isOpen(task)) continue;
        const day = task.dueDate ?? task.scheduledDate;
        if (day) own.set(day, (own.get(day) ?? 0) + 1);
    }
    const given = new Map<string, number>();
    const givenMinutes = new Map<string, number>();

    const roomOn = (day: string, task: Task) => {
        const n = given.get(day) ?? 0;
        if (n >= PER_DAY || (own.get(day) ?? 0) + n >= FULL) return false;
        if (dayHours <= 0) return true;
        const held = (minutesOn?.(day) ?? 0) + (givenMinutes.get(day) ?? 0);
        return held + (task.timerMinutes ?? 0) < dayHours * 60;
    };

    return late.map((task) => {
        // Every day full: the one with the least on it. Nothing is left behind.
        const to =
            days.find((day) => roomOn(day, task)) ??
            [...days].sort(
                (a, b) =>
                    (own.get(a) ?? 0) +
                    (given.get(a) ?? 0) -
                    (own.get(b) ?? 0) -
                    (given.get(b) ?? 0)
            )[0];
        given.set(to, (given.get(to) ?? 0) + 1);
        givenMinutes.set(to, (givenMinutes.get(to) ?? 0) + (task.timerMinutes ?? 0));
        return moveTo(task, to, today);
    });
}
