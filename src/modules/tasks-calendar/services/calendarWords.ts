import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import { daysBetweenIso } from '../../../core/dateUtils';
import type { CalendarEntry } from './calendarTasks';
import type { CalendarClass } from '../../study/calendarClasses';
import type { DayLinePart } from '../../../components/shared/DayLine';

/** What the calendar says in words, and the day's entries sorted for reading. */

/** A word at the start of its line: languages write the names of days and months small. */
export const capital = (word: string, locale: string): string =>
    word.charAt(0).toLocaleUpperCase(locale) + word.slice(1);

/** "4 h 30 min", "45 min", "2 h". */
export function hoursWords(minutes: number, t: Translator): string {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    const parts: string[] = [];
    if (h > 0) parts.push(t('calendar.load.h', { count: h }));
    if (m > 0 || h === 0) parts.push(t('calendar.load.min', { count: m }));
    return parts.join(' ');
}

/** The same beside a date, where there is room for "4 h 30". */
export function hoursShort(minutes: number, t: Translator): string {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return h > 0 && m > 0 ? `${t('calendar.load.h', { count: h })} ${m}` : hoursWords(minutes, t);
}

/** "21–27 September", "28 September – 4 October": as the language writes a range. */
export function rangeTitle(from: string, to: string, locale: string): string {
    // In every engine Obsidian runs on, and not yet in the types this builds with.
    const format = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
    }) as Intl.DateTimeFormat & { formatRange: (a: Date, b: Date) => string };
    return format.formatRange(isoToDate(from), isoToDate(to));
}

/** "today", "tomorrow", "in 5 days"; a week off and its like by their own names. */
export function relativeWords(date: string, today: string, t: Translator): string {
    const locale = intlLocale(t.locale);
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const days = daysBetweenIso(today, date);
    if (days !== 0 && days % 7 === 0) return relative.format(days / 7, 'week');
    return relative.format(days, 'day');
}

export const isClosed = (entry: CalendarEntry): boolean =>
    entry.task.status === 'done' || entry.task.status === 'cancelled';

/**
 * A day's entries as it is read: what has an hour in the order of the hours,
 * then the rest, then what is closed. Each task once — one that starts and is
 * due on the same day is one line, not two.
 */
export function readingOrder(entries: readonly CalendarEntry[]): {
    open: CalendarEntry[];
    done: CalendarEntry[];
} {
    const seen = new Set<string>();
    const once = entries.filter((e) => {
        if (seen.has(e.task.id)) return false;
        seen.add(e.task.id);
        return true;
    });
    const hour = (e: CalendarEntry) => e.startMinutes ?? Infinity;
    const open = once.filter((e) => !isClosed(e));
    return {
        // Stable: what has no hour keeps the order it came in.
        open: open
            .map((e, i) => ({ e, i }))
            .sort((a, b) => (hour(a.e) === hour(b.e) ? a.i - b.i : hour(a.e) - hour(b.e)))
            .map(({ e }) => e),
        done: once.filter(isClosed),
    };
}

/** The day as the parts of a {@link DayLinePart} line: its tasks and its classes. */
export function dayParts(
    entries: readonly CalendarEntry[],
    classes: readonly CalendarClass[],
    defaultSlot: number,
    now: number | null,
    title: (task: CalendarEntry['task']) => string
): DayLinePart[] {
    const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    const parts: DayLinePart[] = classes.map((c) => ({
        key: c.key,
        start: c.start,
        end: c.end,
        tone: 'class',
        label: c.subject,
        title: `${clock(c.start)}–${clock(c.end)} ${c.subject}`,
    }));
    for (const entry of readingOrder(entries).open) {
        if (entry.startMinutes === undefined) continue;
        const start = entry.startMinutes;
        const end = Math.min(24 * 60, entry.endMinutes ?? start + defaultSlot);
        parts.push({
            key: entry.key,
            start,
            end,
            tone: now !== null && start <= now && now < end ? 'now' : 'task',
            label: title(entry.task),
            title: `${clock(start)} ${title(entry.task)}`,
        });
    }
    return parts.sort((a, b) => a.start - b.start);
}
