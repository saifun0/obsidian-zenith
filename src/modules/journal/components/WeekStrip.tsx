import React, { useLayoutEffect, useMemo, useRef, type FC } from 'react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import type { JournalTracker } from '../../../core/journalConfig';
import type { JournalEntry } from '../../../store/journalSlice';
import { addDays, dayTitle, isoToDate, weekGrid, type WeekStart } from '../services/journalDates';
import { keptOn } from '../services/habitMonth';

/** How far back the strip goes, in weeks: past that the month below is quicker. */
const WEEKS_BACK = 26;

interface WeekStripProps {
    selected: string;
    today: string;
    weekStart: WeekStart;
    byDate: ReadonlyMap<string, JournalEntry>;
    trackers: JournalTracker[];
    onPick: (date: string) => void;
}

/**
 * The days as weeks side by side, on a phone: the open day's week is the one
 * in view, and a swipe brings the one before. Under each day, a bar as long as
 * the habits kept on it.
 */
export const WeekStrip: FC<WeekStripProps> = ({
    selected,
    today,
    weekStart,
    byDate,
    trackers,
    onPick,
}) => {
    const t = useTranslation();
    const locale = intlLocale(t.locale);
    const weekday = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: 'short' }), [locale]);
    const ref = useRef<HTMLElement>(null);
    // From half a year back to the week that holds both today and the open day.
    const last = selected > today ? selected : today;
    const weeks = useMemo(() => {
        const out: string[][] = [];
        for (let i = WEEKS_BACK; i >= 0; i--) {
            out.push(weekGrid(addDays(last, -7 * i), weekStart));
        }
        // A day further back than that brings its own week to the front.
        if (selected < out[0][0]) out.unshift(weekGrid(selected, weekStart));
        return out;
    }, [last, selected, weekStart]);
    const at = weeks.findIndex((week) => week.includes(selected));

    useLayoutEffect(() => {
        const strip = ref.current;
        const week = strip?.children[at] as HTMLElement | undefined;
        // Not `scrollIntoView`: it would move the page as well.
        if (strip && week) strip.scrollLeft = week.offsetLeft - strip.offsetLeft;
    }, [at, weeks.length]);

    return (
        <nav className="zenith-jweek" ref={ref} aria-label={t('journal.week')}>
            {weeks.map((week) => (
                <div key={week[0]}>
                    {week.map((date) => {
                        const { kept } = keptOn(byDate.get(date), trackers);
                        return (
                            <button
                                key={date}
                                type="button"
                                className={[
                                    'zenith-btn zenith-btn--ghost zenith-btn--flush zenith-jweek__day',
                                    date === selected ? 'is-selected' : '',
                                    date === today ? 'is-today' : '',
                                    date > today ? 'is-ahead' : '',
                                ]
                                    .filter(Boolean)
                                    .join(' ')}
                                aria-label={dayTitle(date, locale)}
                                aria-pressed={date === selected}
                                onClick={() => onPick(date)}
                            >
                                <span>{weekday.format(isoToDate(date))}</span>
                                <b>{Number(date.slice(8, 10))}</b>
                                <i
                                    style={
                                        kept
                                            ? { width: `${4 + (kept / trackers.length) * 16}px` }
                                            : undefined
                                    }
                                />
                            </button>
                        );
                    })}
                </div>
            ))}
        </nav>
    );
};
