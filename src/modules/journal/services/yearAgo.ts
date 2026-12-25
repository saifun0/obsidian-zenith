import type { JournalEntry } from '../../../store/journalSlice';
import { proseOf } from './journalParser';

/** How many years back are looked through before giving up. */
const YEARS_BACK = 10;

export interface YearAgo {
    entry: JournalEntry;
    /** How many years ago it was. */
    years: number;
    /** What was written then. */
    prose: string;
}

/**
 * The same day in an earlier year, when something was written on it: last
 * year's, or the nearest before that.
 *
 * A day that only ticked habits is not one to read back, so it is passed over.
 */
export function yearAgo(byDate: ReadonlyMap<string, JournalEntry>, date: string): YearAgo | null {
    const year = Number(date.slice(0, 4));
    for (let years = 1; years <= YEARS_BACK; years++) {
        const entry = byDate.get(`${String(year - years).padStart(4, '0')}${date.slice(4)}`);
        const prose = entry ? proseOf(entry.body) : '';
        if (entry && prose) return { entry, years, prose };
    }
    return null;
}
