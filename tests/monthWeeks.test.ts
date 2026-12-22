import { describe, expect, it } from 'vitest';
import { monthTitle, monthWeeks } from '../src/core/calendarDates';

describe("a month's page", () => {
    it('is the weeks holding a day of the month, whole', () => {
        // September 2026 starts on a Tuesday and ends on a Wednesday.
        const weeks = monthWeeks('2026-09-19', 'mon');
        expect(weeks).toHaveLength(5);
        expect(weeks[0][0]).toBe('2026-08-31');
        expect(weeks[4][6]).toBe('2026-10-04');
        expect(weeks.every((w) => w.length === 7)).toBe(true);
    });

    it('starts the week where the reader does', () => {
        const weeks = monthWeeks('2026-09-19', 'sun');
        expect(weeks[0][0]).toBe('2026-08-30');
    });

    it('takes four weeks for a February that fits in four', () => {
        // February 2027 runs Monday the 1st to Sunday the 28th.
        const weeks = monthWeeks('2027-02-10', 'mon');
        expect(weeks).toHaveLength(4);
        expect(weeks[0][0]).toBe('2027-02-01');
        expect(weeks[3][6]).toBe('2027-02-28');
    });

    it('takes six weeks when the month needs them', () => {
        // August 2026 starts on a Saturday and has 31 days.
        expect(monthWeeks('2026-08-01', 'mon')).toHaveLength(6);
    });
});

describe('a month heading', () => {
    /**
     * Russian's `{month: 'long', year: 'numeric'}` is "сентябрь 2026 г." — the
     * era suffix is correct in a sentence and noise in a heading two words
     * long, and the month arrives lowercase where a heading wants a capital.
     */
    it('is a name and a year, capitalised, with nothing after it', () => {
        expect(monthTitle('2026-09-19', 'ru-RU')).toBe('Сентябрь 2026');
        expect(monthTitle('2026-09-19', 'en-US')).toBe('September 2026');
        // A language with its own order of the two keeps it.
        expect(monthTitle('2026-09-19', 'zh-CN')).toBe('2026年9月');
    });
});
