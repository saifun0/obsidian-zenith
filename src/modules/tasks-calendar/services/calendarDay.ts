import type { CalendarEntry } from './calendarTasks';

/**
 * A day's hours as arithmetic: what holds them, what is left between, and
 * where the tasks whose hour has gone by can still go.
 */

export interface Stretch {
    /** Minutes from midnight. */
    start: number;
    end: number;
}

/** How long a prayer holds the day: the prayer, and getting to it. */
export const PRAYER_HOLD = 20;
/** The day a window is looked for in, when nothing says otherwise. */
export const DAY_FROM = 8 * 60;
export const DAY_TO = 22 * 60;
/** Shorter than this is not a window, it is a pause. */
export const MIN_WINDOW = 30;

const closed = (entry: CalendarEntry) =>
    entry.task.status === 'done' || entry.task.status === 'cancelled';

/** An entry's stretch on the grid, the default slot standing in for a missing end. */
export function stretchOf(entry: CalendarEntry, defaultSlot: number): Stretch | null {
    if (entry.startMinutes === undefined) return null;
    const end = entry.endMinutes ?? entry.startMinutes + defaultSlot;
    return { start: entry.startMinutes, end: Math.max(end, entry.startMinutes + 5) };
}

/** Stretches sorted and run together where they touch. */
export function merged(stretches: Stretch[]): Stretch[] {
    const sorted = [...stretches].filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
    const out: Stretch[] = [];
    for (const s of sorted) {
        const last = out[out.length - 1];
        if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
        else out.push({ ...s });
    }
    return out;
}

/**
 * What holds a day: its open tasks with an hour, its classes, its prayers.
 * A ghost — a repeat still to come — holds it too: it will be there.
 */
export function busyOf(
    entries: CalendarEntry[],
    defaultSlot: number,
    classes: Stretch[] = [],
    prayers: number[] = []
): Stretch[] {
    const tasks = entries
        .filter((e) => !closed(e))
        .map((e) => stretchOf(e, defaultSlot))
        .filter((s): s is Stretch => s !== null);
    return merged([
        ...tasks,
        ...classes,
        ...prayers.map((m) => ({ start: m, end: m + PRAYER_HOLD })),
    ]);
}

/** The gaps of at least `min` minutes between `from` and `to` that nothing holds. */
export function freeWindows(
    busy: Stretch[],
    from: number = DAY_FROM,
    to: number = DAY_TO,
    min: number = MIN_WINDOW
): Stretch[] {
    const out: Stretch[] = [];
    let at = from;
    for (const b of merged(busy)) {
        if (b.end <= at) continue;
        if (b.start >= to) break;
        if (b.start - at >= min) out.push({ start: at, end: b.start });
        at = Math.max(at, b.end);
    }
    if (to - at >= min) out.push({ start: at, end: to });
    return out;
}

/** The open tasks of a day whose hour ended before `now`. */
export function missedOf(
    entries: CalendarEntry[],
    now: number,
    defaultSlot: number
): CalendarEntry[] {
    const seen = new Set<string>();
    return entries.filter((e) => {
        if (closed(e) || e.ghost || !e.task.dueTime || seen.has(e.task.id)) return false;
        const s = stretchOf(e, defaultSlot);
        if (!s || s.end > now) return false;
        seen.add(e.task.id);
        return true;
    });
}

export interface Replan {
    /** Each missed task, at its new hour today. */
    placed: Array<{ entry: CalendarEntry; start: number; end: number }>;
    /** What no window today holds: for tomorrow, at the hour it had. */
    spilled: CalendarEntry[];
}

/**
 * The rest of the day, rebuilt: each task whose hour has gone by, in the
 * order it was planned, put at the first stretch after now that holds it
 * whole — around the classes, the prayers and what is still to come. What
 * does not fit goes to tomorrow rather than past midnight.
 */
export function replanTail(
    entries: CalendarEntry[],
    now: number,
    defaultSlot: number,
    classes: Stretch[] = [],
    prayers: number[] = [],
    dayTo: number = DAY_TO
): Replan {
    const missed = missedOf(entries, now, defaultSlot);
    const missedIds = new Set(missed.map((e) => e.task.id));
    let busy = busyOf(
        entries.filter((e) => !missedIds.has(e.task.id)),
        defaultSlot,
        classes,
        prayers
    );
    const from = Math.ceil(now / 5) * 5;
    const placed: Replan['placed'] = [];
    const spilled: CalendarEntry[] = [];
    for (const entry of missed) {
        const s = stretchOf(entry, defaultSlot)!;
        const length = s.end - s.start;
        const window = freeWindows(busy, from, dayTo, length)[0];
        if (!window) {
            spilled.push(entry);
            continue;
        }
        const start = window.start;
        placed.push({ entry, start, end: start + length });
        busy = merged([...busy, { start, end: start + length }]);
    }
    return { placed, spilled };
}
