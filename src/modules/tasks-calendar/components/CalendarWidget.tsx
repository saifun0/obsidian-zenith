import React, { useMemo, type CSSProperties, type FC } from 'react';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { toLocalIsoDate } from '../../../core/dateUtils';
import { useNow } from '../../../core/useNow';
import { useFeature } from '../../../core/useFeature';
import { isoToDate } from '../../../core/calendarDates';
import { Rolling } from '../../../components/shared/Rolling';
import { buildDateMatcher, relativeNotePath } from '../../journal/services/journalDates';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { useCardNote, useCardRoom } from '../../dashboard/cardRoom';
import { buildCalendar } from '../services/calendarTasks';
import { weekAhead } from '../services/weekAhead';

/** Days the card can be set to. Anything else falls back to a week. */
const HORIZONS = [7, 14] as const;

/**
 * The days ahead: the date of each and a column as tall as it is full, so the
 * free one is seen before any of them is read. A press opens the calendar.
 */
export const CalendarWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const { open } = useCardRoom();
    const askForDay = useZenithStore((s) => s.setCalendarDay);
    const locale = intlLocale(t.locale);
    const tasks = useZenithStore((s) => s.tasks);
    const settings = useZenithStore((s) => s.settings);
    const journalOn = useZenithStore((s) => s.loadedModuleIds).includes('journal');
    // The calendar's own switches, as the calendar draws them: stored on, but
    // switched off as a feature, is off.
    const spanDays = useFeature('calendar.spans') && settings.calendarView.spanDays;
    const showDailyNotes =
        useFeature('calendar.dailyNotes') && settings.calendarView.showDailyNotes;
    const overdueOn = useFeature('calendar.overdue');
    // The days roll over at midnight on a card that has been open since.
    const today = toLocalIsoDate(useNow());
    const horizon = HORIZONS.find((n) => n === settings.calendarHorizonDays) ?? 7;

    const dailyNoteDate = useMemo(() => {
        if (!journalOn || !showDailyNotes) return undefined;
        const match = buildDateMatcher(settings.journalDateFormat);
        return (path: string): string | null => {
            const relative = relativeNotePath(path, settings.journalFolderPath);
            return relative ? match(relative) : null;
        };
    }, [journalOn, showDailyNotes, settings.journalDateFormat, settings.journalFolderPath]);

    const { days, total, overdue } = useMemo(
        () =>
            weekAhead(
                // What is finished asks nothing of the days ahead.
                buildCalendar(tasks, {
                    today,
                    spanDays,
                    showDailyNotes,
                    hideDone: true,
                    dailyNoteDate,
                }),
                today,
                horizon
            ),
        [tasks, today, spanDays, showDailyNotes, dailyNoteDate, horizon]
    );
    const most = Math.max(...days.map((day) => day.count), 1);
    useCardNote(
        [
            overdueOn && overdue > 0 && t('calendar.widget.overdue', { count: overdue }),
            t.plural('calendar.widget.taskCount', total),
        ]
            .filter(Boolean)
            .join(' · ')
    );

    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    const full = new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });
    return (
        <div className="zenith-wdays" style={{ '--days': horizon } as CSSProperties}>
            {days.map((day, i) => {
                const date = isoToDate(day.date);
                const said = `${full.format(date)} · ${t.plural('calendar.widget.taskCount', day.count)}`;
                return (
                    <button
                        key={day.date}
                        type="button"
                        className={`zenith-wdays__day${i === 0 ? ' is-today' : ''}`}
                        aria-label={said}
                        title={said}
                        onClick={() => {
                            askForDay(day.date);
                            open?.();
                        }}
                    >
                        <span className="zenith-wdays__name">
                            {weekday.format(date).replace('.', '')}
                        </span>
                        <span className="zenith-wdays__date">{date.getDate()}</span>
                        <span className="zenith-wdays__bar" aria-hidden="true">
                            <i
                                style={
                                    {
                                        '--full': day.count / most,
                                        '--at': i,
                                    } as CSSProperties
                                }
                            />
                        </span>
                        <Rolling className="zenith-wdays__count" value={day.count} />
                    </button>
                );
            })}
        </div>
    );
};
