import { describe, expect, it } from 'vitest';
import { translate, translatePlural, type Locale, type Translator } from '../src/core/i18n';
import type { Task } from '../src/store/taskSlice';
import type { CalendarEntry } from '../src/modules/tasks-calendar/services/calendarTasks';
import {
    dayParts,
    hoursShort,
    hoursWords,
    rangeTitle,
    readingOrder,
    relativeWords,
} from '../src/modules/tasks-calendar/services/calendarWords';
import { MONTH, fitDay, titleLines } from '../src/modules/tasks-calendar/services/monthFit';

function makeT(locale: Locale): Translator {
    const t = ((key: string, params?: Record<string, string | number>) =>
        translate(locale, key, params)) as Translator;
    t.plural = (key, count, params) => translatePlural(locale, key, count, params);
    t.locale = locale;
    return t;
}
const ru = makeT('ru');
const en = makeT('en');

const entry = (
    id: string,
    patch: Partial<Omit<CalendarEntry, 'task'>> & { status?: string } = {}
): CalendarEntry => {
    const { status = 'todo', ...rest } = patch;
    return {
        key: `${id}:due`,
        kind: 'due',
        task: { id, title: id, status, tags: [], filePath: 'a.md' } as unknown as Task,
        ...rest,
    } as CalendarEntry;
};

describe('time in words', () => {
    it('says hours and minutes, and leaves out what is not there', () => {
        expect(hoursWords(345, ru)).toBe('5 ч 45 мин');
        expect(hoursWords(120, ru)).toBe('2 ч');
        expect(hoursWords(45, en)).toBe('45 min');
        expect(hoursWords(0, en)).toBe('0 min');
    });

    it('is shorter beside a date', () => {
        expect(hoursShort(345, ru)).toBe('5 ч 45');
        expect(hoursShort(60, ru)).toBe('1 ч');
    });

    it('names a week as the language writes a range', () => {
        expect(rangeTitle('2026-09-21', '2026-09-27', 'ru')).toMatch(/^21\s?–\s?27 сентября$/);
        expect(rangeTitle('2026-09-28', '2026-10-04', 'ru')).toMatch(/28 сентября.*4 октября/);
    });

    it('calls the near days by their names', () => {
        expect(relativeWords('2026-09-24', '2026-09-24', ru)).toBe('сегодня');
        expect(relativeWords('2026-09-25', '2026-09-24', ru)).toBe('завтра');
        expect(relativeWords('2026-10-01', '2026-09-24', en)).toBe('next week');
    });
});

describe('a day as it is read', () => {
    it('puts the hours first, in order, then the rest, and what is closed after', () => {
        const { open, done } = readingOrder([
            entry('later', { startMinutes: 960 }),
            entry('loose'),
            entry('closed', { startMinutes: 540, status: 'done' }),
            entry('early', { startMinutes: 570 }),
            entry('dropped', { status: 'cancelled' }),
            entry('loose 2'),
        ]);
        expect(open.map((e) => e.task.id)).toEqual(['early', 'later', 'loose', 'loose 2']);
        expect(done.map((e) => e.task.id)).toEqual(['closed', 'dropped']);
    });

    it('has a task once, though it starts and is due on the day', () => {
        const twice = [entry('a', { kind: 'start', key: 'a:start' }), entry('a')];
        expect(readingOrder(twice).open).toHaveLength(1);
    });

    it('draws the open hours and the classes, and marks what is on now', () => {
        const parts = dayParts(
            [
                entry('call', { startMinutes: 960 }),
                entry('standup', { startMinutes: 570, endMinutes: 600 }),
                entry('over', { startMinutes: 480, endMinutes: 500, status: 'done' }),
                entry('loose'),
            ],
            [{ key: 'c', start: 1110, end: 1200, subject: 'Physics', room: '' }],
            60,
            581,
            (task) => task.title
        );
        expect(parts.map((p) => [p.label, p.start, p.end, p.tone])).toEqual([
            ['standup', 570, 600, 'now'],
            ['call', 960, 1020, 'task'],
            ['Physics', 1110, 1200, 'class'],
        ]);
    });
});

describe('what fits in a month cell', () => {
    const measure = (text: string) => text.length * 10;

    it('gives a title one line, or two', () => {
        expect(titleLines('short', 60, measure)).toBe(1);
        expect(titleLines('a longer one', 60, measure)).toBe(2);
        expect(titleLines('a', 0, measure)).toBe(2);
    });

    it('keeps the last line for the count only when something is left out or done', () => {
        const three = [16, 16, 16];
        const exact = 48 + 2 * MONTH.gap;
        expect(fitDay(three, exact, false)).toBe(3);
        expect(fitDay(three, exact, true)).toBe(1);
        expect(fitDay(three, exact + MONTH.foot, true)).toBe(3);
        expect(fitDay([...three, 16], exact, false)).toBe(1);
        expect(fitDay(three, 0, false)).toBe(0);
        expect(fitDay([], 0, true)).toBe(0);
    });
});
