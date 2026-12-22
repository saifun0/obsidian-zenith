import type { JournalEntry } from '../../../store/journalSlice';
import { addDays } from './journalDates';
import { isJournalled } from './journalStats';
import { periodRange, type PeriodRange } from './reviewPeriods';
import type { WeekStart } from '../../../core/calendarDates';

/** Days written in a week before it is worth looking back on. */
const MIN_DAYS = 3;

/**
 * The week whose review should be put together now, or null.
 *
 * The one that has just ended, once, and only if there is something in it:
 * a folder of empty weeks is not a journal. `done` is the first day of the last
 * week handled — kept in the settings, so that a note the user deleted stays
 * deleted, and another device does not make it a second time.
 */
export function weekToReview(
    byDate: ReadonlyMap<string, JournalEntry>,
    today: string,
    weekStart: WeekStart,
    done: string
): PeriodRange | null {
    const range = periodRange('week', addDays(today, -7), weekStart);
    if (done && done >= range.start) return null;
    let days = 0;
    for (let i = 0; i < 7; i++) if (isJournalled(byDate.get(addDays(range.start, i)))) days++;
    return days >= MIN_DAYS ? range : null;
}
