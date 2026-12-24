import React, { type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { dayTitle, isoToDate, weekGrid, type WeekStart } from '../../../core/calendarDates';

interface DayStripProps {
    t: Translator;
    selected: string;
    today: string;
    weekStart: WeekStart;
    onPick: (date: string) => void;
}

/** The day's week over it, on a phone: the other six days a tap away. */
export const DayStrip: FC<DayStripProps> = ({ t, selected, today, weekStart, onPick }) => {
    const locale = intlLocale(t.locale);
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    return (
        <nav className="zenith-tcal__strip" aria-label={t('calendar.view.week')}>
            {weekGrid(selected, weekStart).map((date) => (
                <button
                    key={date}
                    type="button"
                    className={[
                        'zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tcal__strip-day',
                        date === selected ? 'is-selected' : '',
                        date === today ? 'is-today' : '',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                    aria-label={dayTitle(date, locale)}
                    aria-pressed={date === selected}
                    onClick={() => onPick(date)}
                >
                    <span>{weekday.format(isoToDate(date))}</span>
                    <b>{Number(date.slice(8, 10))}</b>
                </button>
            ))}
        </nav>
    );
};
