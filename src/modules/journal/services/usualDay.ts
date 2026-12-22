import { coerceTrackerValue, isRestWord, type JournalTracker } from '../../../core/journalConfig';
import type { JournalEntry, TrackerValue } from '../../../store/journalSlice';
import { addDays, isoToDate } from './journalDates';
import { isJournalled } from './journalStats';

/**
 * "As usual": what a day still lacks, and what it most likely was.
 *
 * Marking the same seven things every evening is a chore, and most evenings the
 * answers are the ones of most evenings. So the day's card names what is
 * missing together with the usual answer, and one press writes them all. The
 * answers are said before they are written: the button never puts anything in
 * a note that was not on the screen.
 *
 * Only what is usually recorded is asked about. A tracker nobody has touched
 * for a month is not a question, it is the reason people stop answering them.
 */

export interface UsualValue {
    tracker: JournalTracker;
    value: TrackerValue;
}

/** How far back "usual" looks, in days. */
const WINDOW = 28;
/** Recorded days it takes to know what is usual at all. */
const MIN_DAYS = 5;
/** The same weekdays it takes for them to speak for themselves. */
const MIN_WEEKDAYS = 3;

/** The answer given most often; of two as frequent, the more recent one. */
function mostFrequent(values: readonly TrackerValue[]): TrackerValue {
    const counts = new Map<TrackerValue, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    // `values` runs from the latest day back, and a strict comparison keeps
    // the first of equals.
    let best = values[0];
    for (const v of values) if ((counts.get(v) ?? 0) > (counts.get(best) ?? 0)) best = v;
    return best;
}

/** The middle one, taken from what was really recorded rather than averaged. */
function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor((sorted.length - 1) / 2)];
}

/**
 * What `date` has not recorded and usually would have.
 *
 * Usual is more than half of the last four weeks' recorded days — or, when the
 * last three or four of this very weekday all agree, what they say: training on
 * Mondays is usual on a Monday and is not on a Tuesday.
 *
 * A habit being quit is left out. Its good day is the one with nothing marked,
 * and it needs only the note to exist, which the other answers see to.
 */
export function missingUsual(
    trackers: readonly JournalTracker[],
    byDate: ReadonlyMap<string, JournalEntry>,
    date: string
): UsualValue[] {
    const days: JournalEntry[] = [];
    for (let i = 1; i <= WINDOW; i++) {
        const entry = byDate.get(addDays(date, -i));
        if (entry && isJournalled(entry)) days.push(entry);
    }
    if (days.length < MIN_DAYS) return [];

    const weekday = isoToDate(date).getDay();
    const same = days.filter((d) => isoToDate(d.date).getDay() === weekday);
    const today = byDate.get(date);

    const out: UsualValue[] = [];
    for (const tracker of trackers) {
        if (tracker.mode === 'quit') continue;
        if (today && tracker.id in today.values) continue;
        if (isRestWord(today?.texts?.[tracker.id])) continue;

        const valueOf = (d: JournalEntry) => coerceTrackerValue(tracker.kind, d.values[tracker.id]);
        const recorded = days.map(valueOf).filter((v) => v !== undefined);
        if (recorded.length === 0) continue;

        const onWeekday = same.filter((d) => valueOf(d) !== undefined).length;
        const weekdaySays =
            same.length >= MIN_WEEKDAYS && (onWeekday === 0 || onWeekday === same.length);
        const usual = weekdaySays ? onWeekday > 0 : recorded.length * 2 > days.length;
        if (!usual) continue;

        out.push({
            tracker,
            value:
                tracker.kind === 'check'
                    ? true
                    : tracker.kind === 'scale'
                      ? mostFrequent(recorded)
                      : median(recorded.map(Number)),
        });
    }
    return out;
}

/** From this hour the day is far enough along to be summed up. */
export const EVENING_HOUR = 18;
/** Until this hour yesterday is still worth asking about. */
export const MORNING_UNTIL = 15;
