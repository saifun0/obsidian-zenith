import { isoToDate } from '../../../core/calendarDates';
import { daysBetweenIso, toLocalIsoDate } from '../../../core/dateUtils';

/**
 * A life in weeks, fifty-two to each year of it. The year runs from birthday to
 * birthday, so it is a year of the person's life rather than of the calendar,
 * and the week within it is counted
 * from the last birthday — the drift of 52 × 7 against 365 is absorbed at each
 * birthday instead of accumulating across eighty years.
 */

export const WEEKS_PER_YEAR = 52;

export interface LifeWeeks {
    /** Whole years lived. */
    age: number;
    /** Week of the current year of life, 0-based, under 52. */
    week: number;
    /** Weeks lived, the current one included. */
    lived: number;
    total: number;
    fraction: number;
}

/** Leap-day birthdays fall on 28 February in the years without one. */
function birthdayIn(birth: string, year: number): string {
    const [, m, d] = birth.split('-').map(Number);
    const last = new Date(year, m, 0).getDate();
    return toLocalIsoDate(new Date(year, m - 1, Math.min(d, last)));
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Null when the birth date is missing, malformed, or still to come. */
export function lifeWeeks(birth: string, years: number, today: string): LifeWeeks | null {
    const value = birth.trim();
    if (!ISO.test(value) || Number.isNaN(isoToDate(value).getTime()) || value > today) return null;
    const span = Math.max(1, Math.round(years));

    const year = isoToDate(today).getFullYear();
    const thisYears = birthdayIn(value, year);
    const last = thisYears <= today ? thisYears : birthdayIn(value, year - 1);
    const age = isoToDate(last).getFullYear() - isoToDate(value).getFullYear();
    const week = Math.min(WEEKS_PER_YEAR - 1, Math.floor(daysBetweenIso(last, today) / 7));

    const total = span * WEEKS_PER_YEAR;
    const lived = Math.min(total, age * WEEKS_PER_YEAR + week + 1);
    return { age, week, lived, total, fraction: lived / total };
}

/** The field of a life: a mark a week, read like a page. */
export interface LifeField {
    cols: number;
    rows: number;
    /** A mark's pitch, in px. */
    cell: number;
}

/** How tall the field is meant to come out; the marks are sized for it. */
const FIELD_PX = 132;
/** Under this a mark is a shade; over it, a tile. */
const MIN_CELL = 3;
const MAX_CELL = 6;

/** As many marks to a line as make a field of `total` about as tall as a card's body. */
export function lifeField(total: number, width: number): LifeField {
    const ideal = Math.sqrt((Math.max(1, width) * FIELD_PX) / Math.max(1, total));
    const cols = Math.max(1, Math.floor(width / Math.min(MAX_CELL, Math.max(MIN_CELL, ideal))));
    return { cols, rows: Math.ceil(total / cols), cell: width / cols };
}

/** A block of the field, in marks. */
export interface LifeRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** The first `count` marks as whole lines and the one under way. */
export function fieldRects(count: number, cols: number): LifeRect[] {
    const full = Math.floor(count / cols);
    const part = count % cols;
    return [
        ...(full > 0 ? [{ x: 0, y: 0, w: cols, h: full }] : []),
        ...(part > 0 ? [{ x: 0, y: full, w: part, h: 1 }] : []),
    ];
}
