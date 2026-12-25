import { PRIORITY_WEIGHT } from '../../../core/constants';
import type { DayLinePart } from '../../../components/shared/DayLine';
import type { Task } from '../../../store/taskSlice';

/**
 * The day, put together before anyone asks: its classes and its tasks with an
 * hour, in the order they happen, and then the rest by weight.
 */

export interface PlanClass {
    key: string;
    start: number;
    end: number;
    subject: string;
    room: string;
}

export type PlanItem =
    | { kind: 'class'; key: string; start: number; lesson: PlanClass }
    | { kind: 'task'; key: string; start: number | null; task: Task };

const minutesOf = (time: string | undefined): number | null => {
    const m = time?.match(/^(\d{1,2}):(\d{2})$/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function dayPlan(tasks: readonly Task[], classes: readonly PlanClass[]): PlanItem[] {
    const items: PlanItem[] = [
        ...classes.map((lesson) => ({
            kind: 'class' as const,
            key: `class:${lesson.key}`,
            start: lesson.start,
            lesson,
        })),
        ...tasks.map((task) => ({
            kind: 'task' as const,
            key: task.id,
            start: minutesOf(task.dueTime),
            task,
        })),
    ];
    const weight = (i: PlanItem) => (i.kind === 'task' ? PRIORITY_WEIGHT[i.task.priority] : 0);
    return items.sort((a, b) => {
        if (a.start !== null && b.start !== null) return a.start - b.start;
        if (a.start !== null) return -1;
        if (b.start !== null) return 1;
        return weight(b) - weight(a);
    });
}

/** The same list with nothing put in order, for the plan being switched off. */
export function unsorted(tasks: readonly Task[]): PlanItem[] {
    return tasks.map((task) => ({ kind: 'task', key: task.id, start: null, task }));
}

/**
 * The task to offer as the day's main one: the weightiest, and of two alike
 * the one that takes longest — an hour set aside says something is meant.
 * Null on a day of one task, which needs no choosing.
 */
export function mainTaskOf(tasks: readonly Task[]): Task | null {
    if (tasks.length < 2) return null;
    return [...tasks].sort(
        (a, b) =>
            PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority] ||
            (b.timerMinutes ?? 0) - (a.timerMinutes ?? 0)
    )[0];
}

/** How long a task with an hour and no length is drawn for. */
const SLOT = 30;

/** The plan as the parts of a day's line: what has an hour, classes in blue. */
export function planParts(plan: readonly PlanItem[], now: number | null): DayLinePart[] {
    return plan.flatMap((item): DayLinePart[] => {
        if (item.start === null) return [];
        if (item.kind === 'class') {
            const { subject, end } = item.lesson;
            return [{ key: item.key, start: item.start, end, tone: 'class', title: subject }];
        }
        const till = minutesOf(item.task.dueEndTime);
        const end =
            till !== null && till > item.start
                ? till
                : item.start + (item.task.timerMinutes ?? SLOT);
        const on = now !== null && item.start <= now && now < end;
        return [
            {
                key: item.key,
                start: item.start,
                end,
                tone: on ? 'now' : 'task',
                title: item.task.title,
            },
        ];
    });
}
