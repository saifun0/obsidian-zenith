import type { DayLinePart } from '../../../components/shared/DayLine';

/** Minutes a gap has to last to be worth saying. */
const FREE_FROM = 60;
/** The end of the day a free stretch is looked for in. */
const DAY_END = 22 * 60;

export interface DayWords {
    /** What is on at the minute asked about. */
    now: DayLinePart | null;
    /** What comes after it. */
    next: DayLinePart | null;
    /** The first stretch of an hour or more with nothing in it, from here on. */
    free: { start: number; end: number } | null;
}

/** The day at a minute, for the sentence at the top of the dashboard. */
export function dayWords(parts: readonly DayLinePart[], now: number): DayWords {
    const day = [...parts].sort((a, b) => a.start - b.start || a.end - b.end);
    const on = day.filter((p) => p.start <= now && now < p.end);
    let at = now;
    let free: DayWords['free'] = null;
    for (const part of [...day, { start: DAY_END, end: DAY_END }]) {
        if (part.end <= at) continue;
        const until = Math.min(part.start, DAY_END);
        if (until - at >= FREE_FROM) {
            free = { start: at, end: until };
            break;
        }
        at = Math.max(at, part.end);
    }
    return {
        // Of two at once, the one that began last: the other is around it.
        now: on.length > 0 ? on[on.length - 1] : null,
        next: day.find((p) => p.start > now) ?? null,
        free,
    };
}

/** Which greeting an hour gets, as a dictionary key. */
export function greetingKey(hour: number): string {
    if (hour < 5) return 'dashboard.goodNight';
    if (hour < 12) return 'dashboard.goodMorning';
    if (hour < 18) return 'dashboard.goodAfternoon';
    return 'dashboard.goodEvening';
}
