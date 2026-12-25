import { intlLocale, type Translator } from '../../../core/i18n';
import { daysBetweenIso } from '../../../core/dateUtils';
import { isoToDate } from './journalDates';
import type { JournalStatsResult } from './journalStats';

/** Within a week, "yesterday" / "3 days ago" says more than the date does. */
const RELATIVE_DAYS = 7;

/** When the journal was last written in, as it reads after "last entry". */
export function lastEntryWhen(last: string, today: string, locale: string): string {
    const ago = daysBetweenIso(last, today);
    if (ago > 0 && ago < RELATIVE_DAYS) {
        return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-ago, 'day');
    }
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(
        isoToDate(last)
    );
}

/** The comma between two parts of a sentence, where it is not ", ". */
const COMMA: Partial<Record<Translator['locale'], string>> = { ar: '، ', zh: '，' };

/**
 * The journal's last thirty days, as the sentence under the page's title.
 *
 * It names its own window: the title is a month, and these are not that
 * month's figures. On a phone the title is a day, the line is half as long,
 * and it says the run first.
 *
 * The last entry is said only when it is news: a journal written in today has
 * a streak that says so already.
 */
export function journalTally(
    stats: JournalStatsResult,
    today: string,
    t: Translator,
    short = false
): string {
    if (stats.lastEntryDate === null) return t('journal.tally.none');
    const run = t.plural('journal.tally.run', stats.currentStreak);
    const line = short
        ? [run, t.plural('journal.tally.entries', stats.inRange, { days: stats.windowDays })]
        : [
              t.plural('journal.tally.days', stats.inRange, { days: stats.windowDays }),
              run,
              t('journal.tally.best', { best: stats.longestStreak }),
          ];
    if (!short && stats.lastEntryDate !== today) {
        const when = lastEntryWhen(stats.lastEntryDate, today, intlLocale(t.locale));
        line.push(t('journal.tally.last', { when }));
    }
    const text = line.join(COMMA[t.locale] ?? ', ');
    return text.charAt(0).toLocaleUpperCase(intlLocale(t.locale)) + text.slice(1);
}
