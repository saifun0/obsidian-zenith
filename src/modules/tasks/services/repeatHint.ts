import type { Task } from '../../../store/taskSlice';
import { isoToDate } from '../../../core/calendarDates';
import { daysBetweenIso } from '../../../core/dateUtils';
import { addDays } from './taskBuckets';

/**
 * "You have written this four times": a task that keeps being typed again, and
 * the repeat that would write it instead.
 *
 * It is offered, never done. And only where the rhythm is plain — the same
 * words, finished three times or more, about as far apart each time — because
 * an offer that is usually wrong is one more thing to dismiss every day.
 */

export interface RepeatHint {
    /** What a refusal is remembered by. */
    key: string;
    title: string;
    times: number;
    /** The rule, in the words the notes use. */
    rule: string;
    /** Which of the four rhythms it is, for the sentence. */
    rhythm: 'day' | 'weekday' | 'week' | 'month';
    /** The day it comes round next. */
    next: string;
    /** The open task of the same name, which would take the rule. */
    open?: Task;
    /** The latest of the finished ones: a new task takes its priority, hour and tags. */
    last: Task;
}

const MIN_TIMES = 3;
/** Only what is still going on: the last time was within this many days. */
const FRESH = 45;
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const repeatKey = (title: string) =>
    title
        .trim()
        .toLocaleLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[.!?…]+$/, '');

type Rhythm = Pick<RepeatHint, 'rule' | 'rhythm' | 'next'>;

function rhythmOf(days: string[], today: string): Rhythm | null {
    const gaps = days.slice(1).map((d, i) => daysBetweenIso(days[i], d));
    const last = days[days.length - 1];
    const later = (d: string) => (d > today ? d : today);
    const all = (from: number, to: number) => gaps.every((g) => g >= from && g <= to);

    if (all(1, 1)) return { rule: 'every day', rhythm: 'day', next: later(addDays(last, 1)) };
    // Five days running with weekends off: every gap is one, or a weekend's three.
    const isWeekend = (d: string) => [0, 6].includes(isoToDate(d).getDay());
    if (
        days.length >= 4 &&
        !days.some(isWeekend) &&
        gaps.every((g, i) => g === 1 || (g === 3 && isoToDate(days[i]).getDay() === 5))
    ) {
        let next = later(addDays(last, 1));
        while (isWeekend(next)) next = addDays(next, 1);
        return { rule: 'every weekday', rhythm: 'weekday', next };
    }
    if (all(6, 8)) {
        // The weekday it fell on most often; a day early or late does not move it.
        const counts = new Map<number, number>();
        for (const d of days) {
            const w = isoToDate(d).getDay();
            counts.set(w, (counts.get(w) ?? 0) + 1);
        }
        const day = [...counts].sort((a, b) => b[1] - a[1])[0][0];
        let next = later(addDays(last, 1));
        while (isoToDate(next).getDay() !== day) next = addDays(next, 1);
        return { rule: `every week on ${WEEKDAY[day]}`, rhythm: 'week', next };
    }
    if (all(27, 34)) {
        return { rule: 'every month', rhythm: 'month', next: later(addDays(last, 30)) };
    }
    return null;
}

/** The one offer worth making now, or null. */
export function repeatHint(
    tasks: readonly Task[],
    today: string,
    dismissed: readonly string[]
): RepeatHint | null {
    const groups = new Map<string, Task[]>();
    // A name that already repeats somewhere is taken care of.
    const settled = new Set(dismissed);
    for (const task of tasks) {
        const key = repeatKey(task.title);
        if (!key) continue;
        if (task.recurrence || task.habit || task.goal) settled.add(key);
        groups.set(key, [...(groups.get(key) ?? []), task]);
    }

    let best: RepeatHint | null = null;
    for (const [key, group] of groups) {
        if (settled.has(key)) continue;
        const done = group
            .filter((t) => t.status === 'done' && t.doneDate)
            .sort((a, b) => (a.doneDate as string).localeCompare(b.doneDate as string));
        const days = [...new Set(done.map((t) => t.doneDate as string))];
        if (days.length < MIN_TIMES) continue;
        if (daysBetweenIso(days[days.length - 1], today) > FRESH) continue;
        // The rhythm it has now: what it was half a year ago does not count.
        const rhythm = rhythmOf(days.slice(-6), today);
        if (!rhythm) continue;
        if (best && best.times >= days.length) continue;
        const last = done[done.length - 1];
        best = {
            key,
            title: last.title,
            times: days.length,
            ...rhythm,
            open: group.find((t) => t.status === 'todo' || t.status === 'in-progress'),
            last,
        };
    }
    return best;
}
