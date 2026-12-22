import React, { useLayoutEffect, useRef, type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { dayTitle } from '../../../core/calendarDates';
import type { TaskStatus } from '../../../core/constants';
import { TaskStatusControl } from '../../tasks/components/taskStatusUi';
import type { Calendar, CalendarEntry, EntryKind } from '../services/calendarTasks';
import { entryMarks } from '../services/calendarGhosts';
import { agenda } from '../services/calendarTasks';
import { formatMinutes } from '../services/calendarTime';
import { KindIcon, kindKey } from './kindUi';
import { plainTitle } from '../../tasks/services/titleLinks';
import { noteName } from './TaskChip';

import { ICON } from '../../../components/shared/iconSize';
import { PageEmpty } from '../../../components/shared/PageEmpty';
interface AgendaListProps {
    t: Translator;
    today: string;
    /** Every date in the range, in order. Empty days are dropped by `agenda`. */
    days: string[];
    calendar: Calendar;
    focus: EntryKind | null;
    onOpenEntry: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    onStatus: (entry: CalendarEntry, status: TaskStatus) => void;
    onMenu?: (entry: CalendarEntry, at: MouseEvent) => void;
}

/**
 * The month as a flat, chronological list.
 *
 * Rows here are wide enough for a status control, so this is the one view where
 * you can close a task without leaving the calendar — in a month cell the same
 * control would be a four-pixel target sitting next to the chip's own click
 * area, and every second hit would be the wrong one.
 */
export const AgendaList: FC<AgendaListProps> = ({
    t,
    today,
    days,
    calendar,
    focus,
    onOpenEntry,
    onStatus,
    onMenu,
}) => {
    const locale = intlLocale(t.locale);
    const groups = agenda(calendar, days);

    // Opened on today, not on the first of the month: by the end of one, three
    // weeks of finished work stood between opening the agenda and what is left.
    // Another month has no today in it and opens at its top.
    const listRef = useRef<HTMLDivElement>(null);
    const month = `${days[0] ?? ''}:${days.includes(today) ? today : ''}`;
    useLayoutEffect(() => {
        const list = listRef.current;
        if (!list) return;
        const at = days.includes(today)
            ? list.querySelector<HTMLElement>('[data-ahead="true"]')
            : null;
        list.scrollTop = at ? at.offsetTop - list.offsetTop : 0;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per month shown, not per edit
    }, [month, groups.length === 0]);

    if (groups.length === 0) {
        return <PageEmpty className="zenith-tcal__empty" lead={t('calendar.empty')} />;
    }

    return (
        <div className="zenith-tcal__agenda" ref={listRef}>
            {groups.map(({ date, entries }) => (
                <section className="zenith-tcal__day" key={date} data-ahead={date >= today}>
                    <header className={`zenith-tcal__day-head ${date === today ? 'is-today' : ''}`}>
                        <span className="zenith-tcal__day-label">{dayTitle(date, locale)}</span>
                        <span className="zenith-tcal__day-count">{entries.length}</span>
                    </header>

                    <ul className="zenith-tcal__rows">
                        {entries.map((entry) => (
                            <li
                                className={[
                                    'zenith-tcal__row-item',
                                    `is-${entry.kind}`,
                                    entryMarks(entry),
                                    focus !== null && entry.kind !== focus ? 'is-dim' : '',
                                ]
                                    .filter(Boolean)
                                    .join(' ')}
                                key={entry.key}
                                onContextMenu={
                                    onMenu
                                        ? (e) => {
                                              e.preventDefault();
                                              onMenu(entry, e.nativeEvent);
                                          }
                                        : undefined
                                }
                            >
                                <TaskStatusControl
                                    status={entry.task.status}
                                    onChange={(s) => onStatus(entry, s)}
                                    size={ICON.md}
                                />
                                <span
                                    className="zenith-tcal__row-kind"
                                    title={t(kindKey(entry.kind))}
                                >
                                    <KindIcon kind={entry.kind} size={ICON.sm} />
                                </span>
                                {/* The agenda is the day in order, so the hour
                                    belongs in front of the title, not hidden in
                                    a tooltip. Fixed width keeps the titles of
                                    timed and untimed rows on one left edge. */}
                                <span className="zenith-tcal__row-time">
                                    {entry.startMinutes !== undefined
                                        ? formatMinutes(entry.startMinutes)
                                        : ''}
                                </span>
                                <button
                                    className="zenith-tcal__row-title"
                                    dir="auto"
                                    onClick={(e) => onOpenEntry(entry, e)}
                                    title={plainTitle(entry.task.title)}
                                >
                                    {plainTitle(entry.task.title)}
                                </button>
                                {entry.overdueBy != null && entry.overdueBy > 0 && (
                                    <span className="zenith-tcal__chip-flag">
                                        {t('calendar.overdueBy', { days: entry.overdueBy })}
                                    </span>
                                )}
                                <span className="zenith-tcal__row-note">
                                    {/* A daily note is named by its date,
                                        and twenty rows of dates said nothing
                                        a heading had not. */}
                                    {/^\d{4}-\d{2}-\d{2}$/.test(noteName(entry.task.filePath))
                                        ? ''
                                        : noteName(entry.task.filePath)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
};
