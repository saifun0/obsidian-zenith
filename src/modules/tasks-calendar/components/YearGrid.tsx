import React, { useMemo, type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate, monthGrid, sameMonth, type WeekStart } from '../../../core/calendarDates';
import type { Calendar } from '../services/calendarTasks';
import { capital } from '../services/calendarWords';

interface YearGridProps {
    t: Translator;
    /** Any date in the year shown. */
    selected: string;
    today: string;
    weekStart: WeekStart;
    calendar: Calendar;
    /** Dates a project is due on, marked. */
    milestones: ReadonlyMap<string, string[]>;
    /** A day picked: its month, with it selected. */
    onPick: (date: string) => void;
}

/** A square's depth: one task, two or three, four and more. */
const level = (n: number): number => (n === 0 ? 0 : n === 1 ? 1 : n < 4 ? 2 : 3);

/**
 * The year as twelve small months, a square a day — the "year in pixels" of a
 * paper diary. A day behind us is as green as what was done on it; a day
 * ahead as dark as what waits for it. It answers "where is the year full",
 * which no month can, and a square is a door to its day.
 */
export const YearGrid: FC<YearGridProps> = ({
    t,
    selected,
    today,
    weekStart,
    calendar,
    milestones,
    onPick,
}) => {
    const locale = intlLocale(t.locale);
    const year = selected.slice(0, 4);
    const monthName = useMemo(() => {
        const format = new Intl.DateTimeFormat(locale, { month: 'long' });
        return (date: string) => capital(format.format(isoToDate(date)), locale);
    }, [locale]);
    const dayName = useMemo(
        () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', weekday: 'short' }),
        [locale]
    );

    const months = useMemo(
        () =>
            Array.from({ length: 12 }, (_, i) => {
                const first = `${year}-${String(i + 1).padStart(2, '0')}-01`;
                let done = 0;
                let any = false;
                const days = monthGrid(first, weekStart).map((date) => {
                    if (!sameMonth(date, first)) return { date, n: -1 };
                    let n = 0;
                    for (const e of calendar.byDate.get(date) ?? []) {
                        const closed = e.kind === 'done' || e.kind === 'cancelled';
                        if (e.kind === 'done') done++;
                        if (date < today ? e.kind === 'done' : !closed) n++;
                    }
                    any ||= n > 0 || milestones.has(date);
                    return { date, n };
                });
                // A row of the next month is nothing to leave room for.
                while (days.length > 7 && days.slice(-7).every((d) => d.n < 0)) days.length -= 7;
                return { first, days, done, any };
            }),
        [year, weekStart, calendar, milestones, today]
    );

    return (
        <div className="zenith-tcal__year">
            {months.map(({ first, days, done, any }) => (
                <section
                    key={first}
                    className={[
                        'zenith-tcal__year-month',
                        sameMonth(today, first) ? 'is-now' : '',
                        // Behind us, and nothing was kept of it.
                        !any && first < today && !sameMonth(today, first) ? 'is-empty' : '',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                >
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word zenith-tcal__year-name"
                        onClick={() => onPick(sameMonth(today, first) ? today : first)}
                    >
                        {monthName(first)}
                        {done > 0 && <span className="zenith-tcal__year-count">{done}</span>}
                    </button>
                    <div className="zenith-tcal__year-days">
                        {days.map(({ date, n }) => {
                            if (n < 0)
                                return <span key={date} className="zenith-tcal__year-day is-out" />;
                            const past = date < today;
                            const due = milestones.get(date);
                            return (
                                <button
                                    key={date}
                                    type="button"
                                    className={[
                                        'zenith-tcal__year-day',
                                        past ? 'is-past' : 'is-ahead',
                                        `is-level-${level(n)}`,
                                        date === today ? 'is-today' : '',
                                        due ? 'is-milestone' : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' ')}
                                    title={[
                                        dayName.format(isoToDate(date)),
                                        n > 0 &&
                                            t.plural(
                                                past ? 'calendar.year.done' : 'calendar.year.open',
                                                n
                                            ),
                                        ...(due ?? []).map((project) =>
                                            t('calendar.milestone', { project })
                                        ),
                                    ]
                                        .filter(Boolean)
                                        .join('\n')}
                                    onClick={() => onPick(date)}
                                />
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
};
