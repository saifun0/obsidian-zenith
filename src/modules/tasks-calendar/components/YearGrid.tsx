import React, { useMemo, type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate, monthGrid, sameMonth, type WeekStart } from '../../../core/calendarDates';
import type { Calendar } from '../services/calendarTasks';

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

/** How many tasks fill a square to its darkest. */
const FULL = 5;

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
    const monthName = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'long' }), [locale]);
    const dayName = useMemo(
        () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', weekday: 'short' }),
        [locale]
    );

    const months = useMemo(
        () =>
            Array.from({ length: 12 }, (_, i) => {
                const first = `${year}-${String(i + 1).padStart(2, '0')}-01`;
                return { first, days: monthGrid(first, weekStart) };
            }),
        [year, weekStart]
    );

    return (
        <div className="zenith-tcal__year">
            {months.map(({ first, days }) => (
                <section key={first} className="zenith-tcal__year-month">
                    <button
                        type="button"
                        className={`zenith-btn zenith-btn--word zenith-tcal__year-name${
                            sameMonth(today, first) ? ' is-on' : ''
                        }`}
                        onClick={() => onPick(sameMonth(today, first) ? today : first)}
                    >
                        {monthName.format(isoToDate(first))}
                    </button>
                    <div className="zenith-tcal__year-days">
                        {days.map((date) => {
                            if (!sameMonth(date, first)) {
                                return <span key={date} className="zenith-tcal__year-day is-out" />;
                            }
                            const entries = calendar.byDate.get(date) ?? [];
                            const past = date < today;
                            let n = 0;
                            for (const e of entries) {
                                const closed = e.kind === 'done' || e.kind === 'cancelled';
                                if (past ? e.kind === 'done' : !closed) n++;
                            }
                            const due = milestones.get(date);
                            const level = Math.min(n, FULL) / FULL;
                            return (
                                <button
                                    key={date}
                                    type="button"
                                    className={[
                                        'zenith-tcal__year-day',
                                        past ? 'is-past' : 'is-ahead',
                                        date === today ? 'is-today' : '',
                                        date === selected ? 'is-selected' : '',
                                        due ? 'is-milestone' : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' ')}
                                    style={{ ['--year-level' as string]: level }}
                                    title={[
                                        dayName.format(isoToDate(date)),
                                        n > 0 &&
                                            t.plural(
                                                past ? 'calendar.year.done' : 'calendar.year.open',
                                                n
                                            ),
                                        ...(due ?? []).map((p) => `◆ ${p}`),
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
