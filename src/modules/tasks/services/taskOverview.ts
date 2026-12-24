import type { SubTask, Task } from '../../../store/taskSlice';
import { startOfWeek, type WeekStart } from '../../../core/calendarDates';
import { addDays, bucketOf } from './taskBuckets';
import { isClosed } from './stepOrder';

/**
 * What the Tasks page says about the list as a whole: how much is on today,
 * how full the week is, what a task's next step is.
 *
 * Pure: the day and the hour are passed in.
 */

export interface DaySummary {
    /** Open tasks for today. */
    today: number;
    /** Open tasks whose day has passed. */
    late: number;
    /** Tasks closed today, whatever day they were for. */
    done: number;
    /** The hour of the nearest task still ahead today. */
    next?: string;
}

/** @param now The hour it is, as `HH:MM`. */
export function daySummary(tasks: readonly Task[], today: string, now: string): DaySummary {
    const out: DaySummary = { today: 0, late: 0, done: 0 };
    for (const task of tasks) {
        const bucket = bucketOf(task, today);
        if (bucket === 'overdue') out.late++;
        if (bucket === 'done' && task.doneDate === today) out.done++;
        if (bucket !== 'today') continue;
        out.today++;
        const at = task.dueTime;
        if (at && at >= now && (!out.next || at < out.next)) out.next = at;
    }
    return out;
}

export interface WeekDay {
    date: string;
    count: number;
}

export interface WeekLoad {
    days: WeekDay[];
    /** The emptiest day of the week still ahead, if one is emptier than the rest. */
    freest?: string;
}

/**
 * How many tasks each day of this week holds, closed ones with the open: a day
 * gone by was as full as it was. A goal's habit is on no day in particular.
 */
export function weekLoad(tasks: readonly Task[], today: string, weekStart: WeekStart): WeekLoad {
    const first = startOfWeek(today, weekStart);
    const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => ({
        date: addDays(first, i),
        count: 0,
    }));
    const at = new Map(days.map((day) => [day.date, day]));
    for (const task of tasks) {
        if (task.habit || task.status === 'cancelled' || !task.dueDate) continue;
        const day = at.get(task.dueDate);
        if (day) day.count++;
    }
    const ahead = days.filter((day) => day.date > today);
    const least = Math.min(...ahead.map((day) => day.count));
    // With every day alike there is no freest one to name.
    const uneven = ahead.some((day) => day.count > least);
    return { days, freest: uneven ? ahead.find((day) => day.count === least)?.date : undefined };
}

/** The subtask to do next: the one under way, or else the first still open. */
export function nextStep(subtasks: readonly SubTask[]): SubTask | undefined {
    const open = subtasks.filter((sub) => !isClosed(sub.status));
    return open.find((sub) => sub.status === 'in-progress') ?? open[0];
}

/** Whether a line is this task's or one of its subtasks', at any depth. */
export function holdsLine(task: Task, filePath: string, lineNumber: number): boolean {
    if (task.filePath !== filePath) return false;
    const under = (subs: readonly SubTask[]): boolean =>
        subs.some((sub) => sub.lineNumber === lineNumber || under(sub.subtasks));
    return task.lineNumber === lineNumber || under(task.subtasks);
}

/** The task a line belongs to, whichever of its lines it is. */
export function taskHolding(
    tasks: readonly Task[],
    filePath: string,
    lineNumber: number
): Task | undefined {
    return tasks.find((task) => holdsLine(task, filePath, lineNumber));
}
