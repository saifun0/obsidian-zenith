import type { Calendar } from './calendarTasks';
import { addDays } from '../../../core/calendarDates';

export interface DayLoad {
    date: string;
    /** Tasks that ask something of the day, each counted once. */
    count: number;
}

/**
 * How full the days ahead are, from `today` on: the tasks on each day, one
 * that runs over several days counted on every one of them. What is overdue
 * stands on today in the calendar and is counted apart.
 */
export function weekAhead(
    calendar: Calendar,
    today: string,
    length: number
): { days: DayLoad[]; total: number; overdue: number } {
    const all = new Set<string>();
    const days = Array.from({ length }, (_, i) => {
        const date = addDays(today, i);
        const ids = new Set<string>();
        for (const { kind, task } of calendar.byDate.get(date) ?? []) {
            if (kind !== 'overdue') ids.add(task.id);
        }
        for (const span of calendar.spans) {
            if (span.from <= date && date <= span.to) ids.add(span.task.id);
        }
        ids.forEach((id) => all.add(id));
        return { date, count: ids.size };
    });
    const overdue = (calendar.byDate.get(today) ?? []).filter((e) => e.kind === 'overdue').length;
    return { days, total: all.size, overdue };
}
