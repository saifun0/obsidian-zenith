import React, { useMemo, type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import type { TaskStatus } from '../../../core/constants';
import { plainTitle } from '../../tasks/services/titleLinks';
import {
    spansOn,
    type Calendar,
    type CalendarEntry,
    type EntryKind,
} from '../services/calendarTasks';
import { spanColor } from '../services/spanColor';
import { AddLine, EntryRow, type DayAdd, type EntryMenuOpener } from './DaySheet';
import type { MonthDrag } from './useMonthDrag';

interface PaperWeekProps {
    t: Translator;
    today: string;
    selected: string;
    /** The week's seven days, in the user's order. */
    days: string[];
    calendar: Calendar;
    focus: EntryKind | null;
    /** The days one under another — a phone — rather than side by side. */
    stacked: boolean;
    /** Set while tasks can be carried from day to day with a mouse. */
    drag: MonthDrag | null;
    onSelect: (date: string) => void;
    onOpenEntry: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    onOpenTask: (entry: CalendarEntry['task'], event?: React.MouseEvent) => void;
    onStatus: (entry: CalendarEntry, status: TaskStatus) => void;
    onMenu: EntryMenuOpener;
    /** Write a task on this day. */
    onAdd: (add: DayAdd, date: string) => Promise<boolean>;
    readLine?: (text: string, date: string) => string;
}

/**
 * The week as a paper diary's spread: a page a day, ruled, with what is on
 * the day written on its lines and an empty line at the foot to write the
 * next one on.
 *
 * The hour grid answers "at what time"; most of a week is planned by "on
 * which day", and a grid of empty hours is a poor place to answer that. Here a
 * task is a line, carried to another day with the mouse, or with its menu on a
 * phone, where the days are one under another.
 */
export const PaperWeek: FC<PaperWeekProps> = ({
    t,
    today,
    selected,
    days,
    calendar,
    focus,
    stacked,
    drag,
    onSelect,
    onOpenEntry,
    onOpenTask,
    onStatus,
    onMenu,
    onAdd,
    readLine,
}) => {
    const locale = intlLocale(t.locale);
    const weekday = useMemo(
        () => new Intl.DateTimeFormat(locale, { weekday: stacked ? 'long' : 'short' }),
        [locale, stacked]
    );
    const dayMonth = useMemo(
        () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
        [locale]
    );

    return (
        <div
            className={[
                'zenith-tcal__paper',
                stacked ? 'is-stacked' : '',
                drag?.ghost ? 'is-carrying' : '',
            ]
                .filter(Boolean)
                .join(' ')}
        >
            {days.map((date) => {
                const when = isoToDate(date);
                const seen = new Set<string>();
                // Each task once on a page: a task that starts and is due the
                // same day is one line.
                const entries = (calendar.byDate.get(date) ?? []).filter((e) => {
                    if (seen.has(e.task.id)) return false;
                    seen.add(e.task.id);
                    return true;
                });
                const running = spansOn(calendar, date);
                const weekend = when.getDay() % 6 === 0;
                return (
                    <section
                        key={date}
                        data-date={date}
                        className={[
                            'zenith-tcal__paper-day',
                            date === today ? 'is-today' : '',
                            date === selected ? 'is-selected' : '',
                            date < today ? 'is-past' : '',
                            weekend ? 'is-weekend' : '',
                            drag?.over === date ? 'is-over' : '',
                        ]
                            .filter(Boolean)
                            .join(' ')}
                        aria-label={`${weekday.format(when)} ${dayMonth.format(when)}`}
                        // A click on the empty lines is a pen put to them.
                        onClick={(e) => {
                            const el = e.target as HTMLElement;
                            if (el.closest('button, input, li')) return;
                            e.currentTarget
                                .querySelector<HTMLInputElement>('.zenith-tcal__addline-input')
                                ?.focus();
                        }}
                    >
                        <header className="zenith-tcal__paper-head" onClick={() => onSelect(date)}>
                            <span className="zenith-tcal__paper-num">{when.getDate()}</span>
                            <span className="zenith-tcal__paper-weekday">
                                {weekday.format(when)}
                                {stacked && (
                                    <span className="zenith-tcal__paper-month">
                                        {dayMonth.format(when)}
                                    </span>
                                )}
                            </span>
                        </header>

                        <ul className="zenith-tcal__sheet-list zenith-tcal__paper-lines">
                            {running.map((span) => (
                                <li
                                    key={span.key}
                                    className="zenith-tcal__srow is-span"
                                    style={{ ['--tcal-kind' as string]: spanColor(span.task) }}
                                >
                                    <span className="zenith-tcal__srow-bar" aria-hidden="true" />
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tcal__srow-title"
                                        onClick={(e) => onOpenTask(span.task, e)}
                                        title={plainTitle(span.task.title)}
                                    >
                                        <span className="zenith-tcal__srow-words">
                                            {plainTitle(span.task.title)}
                                        </span>
                                    </button>
                                </li>
                            ))}
                            {entries.map((entry) => (
                                <EntryRow
                                    key={entry.key}
                                    t={t}
                                    entry={entry}
                                    dim={focus !== null && entry.kind !== focus}
                                    onOpen={onOpenEntry}
                                    onStatus={onStatus}
                                    onMenu={onMenu}
                                    onCarry={
                                        drag ? (e, en) => drag.startEntry(e, en, date) : undefined
                                    }
                                />
                            ))}
                        </ul>

                        <AddLine
                            t={t}
                            placeholder={
                                stacked
                                    ? t('calendar.day.placeholder', { day: dayMonth.format(when) })
                                    : ''
                            }
                            onAdd={(add) => onAdd(add, date)}
                            readLine={readLine ? (text) => readLine(text, date) : undefined}
                        />
                    </section>
                );
            })}
        </div>
    );
};
