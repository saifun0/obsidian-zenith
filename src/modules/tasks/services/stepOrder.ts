import type { SubTask, Task } from '../../../store/taskSlice';
import type { TaskStatus } from '../../../core/constants';
import type { WeekStart } from '../../../core/calendarDates';
import { countSubtasks } from './taskStats';
import { quickParse } from './quickParse';
import type { TaskPatch } from './taskFormat';

/**
 * How a task's subtasks are laid out: what is open first, in the note's order,
 * and what is closed under it.
 *
 * Only the showing of it. The lines of the note stay where they were written,
 * so a subtask opened again is back in its old place, and another program
 * reading the note sees nothing moved.
 */

export const isClosed = (status: TaskStatus): boolean =>
    status === 'done' || status === 'cancelled';

/** The open ones, then the sunk ones, each in the order they came in. */
export function sinkOrder<T>(items: readonly T[], sunk: (item: T) => boolean): T[] {
    return [...items.filter((x) => !sunk(x)), ...items.filter((x) => sunk(x))];
}

/** A subtask as it was last seen, and the name it goes by while it is on the screen. */
export interface KnownStep {
    id: string;
    title: string;
    line: number;
    /** The status it was just given, while the note is catching up. */
    expected?: TaskStatus;
}

/** Every subtask of a tree, in the note's order. */
export function flatSteps(subs: readonly SubTask[]): SubTask[] {
    return subs.flatMap((sub) => [sub, ...flatSteps(sub.subtasks)]);
}

/**
 * Which of the subtasks are the ones already on the screen.
 *
 * A line number changes whenever a line is added above, and a title when it is
 * edited; a row known by either alone was taken for a new one, and lost its
 * open editor and its place in the movement. So: first the line that has just
 * been closed — completing a repeating one puts its next occurrence above it —
 * then the same words on the same line, then the same words, then the same line.
 */
export function identifySteps(
    known: readonly KnownStep[],
    steps: readonly SubTask[],
    mint: () => string
): KnownStep[] {
    const free = new Set(known);
    const ids = new Map<SubTask, string>();
    const pass = (same: (was: KnownStep, now: SubTask) => boolean) => {
        for (const step of steps) {
            if (ids.has(step)) continue;
            for (const was of free) {
                if (!same(was, step)) continue;
                ids.set(step, was.id);
                free.delete(was);
                break;
            }
        }
    };
    pass(
        (was, now) =>
            was.expected !== undefined &&
            was.expected === now.status &&
            was.title === now.title &&
            (now.lineNumber === was.line || now.lineNumber === was.line + 1)
    );
    pass((was, now) => was.title === now.title && was.line === now.lineNumber);
    pass((was, now) => was.title === now.title);
    pass((was, now) => was.line === now.lineNumber);
    return steps.map((step) => ({
        id: ids.get(step) ?? mint(),
        title: step.title,
        line: step.lineNumber,
    }));
}

/** Whether everything under a subtask is closed and it is not. */
export function isReady(sub: SubTask): boolean {
    if (isClosed(sub.status) || sub.subtasks.length === 0) return false;
    const { done, total } = countSubtasks(sub.subtasks);
    return done === total;
}

/** The subtasks under one line, wherever in the tasks that line is. */
export function subtasksAt(
    tasks: readonly Task[],
    filePath: string,
    lineNumber: number
): SubTask[] | undefined {
    const find = (subs: readonly SubTask[]): SubTask[] | undefined => {
        for (const sub of subs) {
            if (sub.lineNumber === lineNumber) return sub.subtasks;
            const under = find(sub.subtasks);
            if (under) return under;
        }
        return undefined;
    };
    for (const task of tasks) {
        if (task.filePath !== filePath) continue;
        if (task.lineNumber === lineNumber) return task.subtasks;
        const under = find(task.subtasks);
        if (under) return under;
    }
    return undefined;
}

/** A subtask read off a line of text. */
export interface WrittenStep {
    title: string;
    fields?: TaskPatch;
}

/** A list's own marks at the start of a line: "- ", "2. ", "[ ] ", "- [x] ". */
const LIST_MARK = /^\s*(?:(?:[-*+•]|\d+[.)])\s+)?(?:\[.\]\s*)?/;

/**
 * Subtasks as they were typed or pasted: one a line, without the marks of the
 * list they came from. With `today` given, a day and an hour in the words
 * become the subtask's own. An hour alone stays an hour — of the task's day,
 * whichever that is — so today is not assumed for it.
 */
export function readSteps(text: string, today?: string, weekStart?: WeekStart): WrittenStep[] {
    const out: WrittenStep[] = [];
    for (const line of text.split(/\r?\n/)) {
        const words = line.replace(LIST_MARK, '').trim();
        if (!words) continue;
        const read = today ? quickParse(words, today, undefined, weekStart) : null;
        const title = read?.title.trim();
        if (!read || !title || read.pieces.length === 0) {
            out.push({ title: words });
            continue;
        }
        const fields: TaskPatch = {};
        if (read.dueDate && (!read.impliedDate || read.recurrence)) fields.dueDate = read.dueDate;
        if (read.dueTime) fields.dueTime = read.dueTime;
        if (read.dueEndTime) fields.dueEndTime = read.dueEndTime;
        if (read.recurrence) fields.recurrence = read.recurrence;
        if (read.priority && read.priority !== 'none') fields.priority = read.priority;
        if (read.durationMinutes && !read.dueEndTime) fields.timerMinutes = read.durationMinutes;
        out.push({ title, fields });
    }
    return out;
}
