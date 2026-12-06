import type { Task } from '../../../store/taskSlice';
import { nextRecurrenceDate, parseRecurrence } from '../../tasks/services/recurrence';
import type { Calendar, CalendarEntry } from './calendarTasks';
import { taskSlot } from './calendarTime';

/** Enough for a daily task across a six-week month, and a guard against a loop. */
const MAX_PER_TASK = 62;

/**
 * The days a repeating task will come back on, within `days`, drawn faintly.
 *
 * A note holds one line for a repeating task — the next one — and a calendar
 * that shows only that line says the task happens once. The rest are worked
 * out from its `🔁` and shown as ghosts: not written anywhere, not counted,
 * not moved, opened as the task they repeat.
 *
 * Only what is after both its own date and today: what came before has
 * already been done or is the overdue line itself. A rule counted from the day
 * it is done cannot be foreseen, and is left out.
 */
export function withRecurrences(
    calendar: Calendar,
    tasks: Task[],
    days: string[],
    today: string
): Calendar {
    if (days.length === 0) return calendar;
    const first = days[0];
    const last = days[days.length - 1];
    const shown = new Set(days);
    let byDate: Map<string, CalendarEntry[]> | null = null;

    for (const task of tasks) {
        if (!task.recurrence || !task.dueDate || task.habit) continue;
        if (task.status === 'done' || task.status === 'cancelled') continue;
        const rule = parseRecurrence(task.recurrence);
        if (!rule || rule.whenDone) continue;
        const slot = taskSlot(task);
        const after = task.dueDate > today ? task.dueDate : today;

        let date: string | null = task.dueDate;
        for (let i = 0; i < MAX_PER_TASK && date && date <= last; i++) {
            date = nextRecurrenceDate(task.recurrence, date);
            if (!date || date > last) break;
            if (date <= after || date < first || !shown.has(date)) continue;
            byDate ??= new Map([...calendar.byDate].map(([d, list]) => [d, [...list]]));
            const entry: CalendarEntry = {
                key: `${task.id}:ghost:${date}`,
                task,
                kind: 'recurrence',
                ghost: true,
                startMinutes: slot?.start,
                endMinutes: slot ? slot.end : undefined,
            };
            const list = byDate.get(date);
            if (list) list.push(entry);
            else byDate.set(date, [entry]);
        }
    }

    if (!byDate) return calendar;
    // The real ones first: a ghost is what is left once the day's own are read.
    for (const list of byDate.values()) {
        list.sort((a, b) => Number(!!a.ghost) - Number(!!b.ghost));
    }
    return { ...calendar, byDate };
}

/** The calendar with these tasks marked as picked, for doing something to them together. */
export function withPicked(calendar: Calendar, picked: ReadonlySet<string>): Calendar {
    if (picked.size === 0) return calendar;
    const byDate = new Map<string, CalendarEntry[]>();
    for (const [date, list] of calendar.byDate) {
        byDate.set(
            date,
            list.map((e) => (picked.has(e.task.id) && !e.ghost ? { ...e, picked: true } : e))
        );
    }
    return { ...calendar, byDate };
}

/** The classes every drawing of an entry carries for what it is beyond its kind. */
export function entryMarks(entry: CalendarEntry): string {
    return [entry.ghost ? 'is-ghost' : '', entry.picked ? 'is-picked' : '']
        .filter(Boolean)
        .join(' ');
}
