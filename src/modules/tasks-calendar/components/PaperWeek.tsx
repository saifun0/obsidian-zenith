import React, { useMemo, useRef, useState, type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { plainTitle } from '../../tasks/services/titleLinks';
import {
    spansOn,
    type Calendar,
    type CalendarEntry,
    type EntryKind,
} from '../services/calendarTasks';
import { readingOrder } from '../services/calendarWords';
import { spanColor } from '../services/spanColor';
import { DoneFold } from './DaySheet';
import {
    AddLine,
    EntryRow,
    MarkRow,
    rowNames,
    type DayAdd,
    type EntryActions,
    type EntryMenuOpener,
} from './EntryRow';
import type { MonthDrag } from './useMonthDrag';

interface PaperWeekProps extends EntryActions {
    t: Translator;
    today: string;
    /** The week's seven days, in the user's order. */
    days: string[];
    calendar: Calendar;
    focus: EntryKind | null;
    /** Tasks closed a moment ago, still in their places. */
    closing: ReadonlySet<string>;
    /** The days one under another — a phone — rather than as a spread. */
    stacked: boolean;
    /** Set while tasks can be carried from day to day with a mouse. */
    drag: MonthDrag | null;
    /** Dates a project is due on. */
    milestones: ReadonlyMap<string, string[]>;
    onSelect: (date: string) => void;
    onOpenTask: (entry: CalendarEntry['task'], event?: React.MouseEvent) => void;
    onMenu: EntryMenuOpener;
    /** Write a task on this day. */
    onAdd: (add: DayAdd, date: string) => Promise<boolean>;
    readLine?: (text: string, date: string) => string;
}

/**
 * The week as a paper diary's spread: three days over three, the last two
 * sharing a page as they do in a diary, what is on the day written on its
 * lines and a line at the foot to write the next one on.
 *
 * The hour grid answers "at what time"; most of a week is planned by "on
 * which day", and a grid of empty hours is a poor place to answer that. Here a
 * task is a line with its whole name, carried to another day with the mouse,
 * or with its menu on a phone, where the days are one under another.
 */
export const PaperWeek: FC<PaperWeekProps> = (props) => {
    const { days, calendar, stacked, drag, today } = props;
    const ref = useRef<HTMLDivElement>(null);
    const [folds, setFolds] = useState<ReadonlySet<string>>(new Set());

    const pages = useMemo(
        () =>
            days.map((date) => {
                const { open, done } = readingOrder(calendar.byDate.get(date) ?? []);
                return { date, open, done };
            }),
        [days, calendar]
    );
    // One set of names for the week: a row that changes its day travels there.
    const names = useMemo(
        () => rowNames(pages.flatMap(({ open, done }) => [...open, ...done])),
        [pages]
    );
    const isShut = (date: string) => stacked && !folds.has(date);
    const folded = new Map<string, string>();
    const layout = pages
        .map(({ date, open, done }) => {
            const shut = isShut(date);
            if (shut) for (const e of done) folded.set(names.get(e)!, `done:${date}`);
            return [
                date,
                ...open.map((e) => names.get(e)),
                ...(shut ? [done.length] : done.map((e) => `✓${names.get(e)}`)),
            ].join('\n');
        })
        .join('\0');
    useRowMotion(ref, layout, { folded, scene: days[0] });

    const page = (i: number) => (
        <PaperDay
            {...props}
            key={pages[i].date}
            {...pages[i]}
            names={names}
            shut={isShut(pages[i].date)}
            onFold={() =>
                setFolds((cur) => {
                    const next = new Set(cur);
                    if (!next.delete(pages[i].date)) next.add(pages[i].date);
                    return next;
                })
            }
        />
    );

    return (
        <div
            ref={ref}
            className={[
                'zenith-tcal__paper',
                stacked ? 'is-stacked' : '',
                drag?.ghost ? 'is-carrying' : '',
                days.includes(today) ? 'has-today' : '',
            ]
                .filter(Boolean)
                .join(' ')}
        >
            {stacked ? (
                days.map((_, i) => page(i))
            ) : (
                <>
                    {[0, 1, 2, 3, 4].map(page)}
                    <div className="zenith-tcal__paper-pair">{[5, 6].map(page)}</div>
                </>
            )}
        </div>
    );
};

const PaperDay: FC<
    PaperWeekProps & {
        date: string;
        open: CalendarEntry[];
        done: CalendarEntry[];
        names: Map<CalendarEntry, string>;
        shut: boolean;
        onFold: () => void;
    }
> = ({
    t,
    today,
    date,
    open,
    done,
    names,
    shut,
    onFold,
    calendar,
    focus,
    closing,
    stacked,
    drag,
    milestones,
    onSelect,
    onOpen,
    onOpenTask,
    onStatus,
    onMenu,
    onAdd,
    readLine,
}) => {
    const locale = intlLocale(t.locale);
    const [writing, setWriting] = useState(false);
    const when = isoToDate(date);
    const running = spansOn(calendar, date);
    const due = milestones.get(date) ?? [];
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(when);
    const dayMonth = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(
        when
    );
    // On a phone a day with nothing to do is one line, and a word to write on it.
    const quiet = stacked && date !== today && !open.length && !running.length && !due.length;

    const row = (entry: CalendarEntry, part: 'open' | 'done') => (
        <EntryRow
            key={names.get(entry)}
            name={names.get(entry)}
            part={part}
            t={t}
            entry={entry}
            today={today}
            closing={closing.has(entry.task.id)}
            dim={focus !== null && entry.kind !== focus}
            onOpen={onOpen}
            onStatus={onStatus}
            onMenu={onMenu}
            onCarry={drag ? (e, en) => drag.startEntry(e, en, date) : undefined}
        />
    );

    return (
        <section
            data-date={date}
            className={[
                'zenith-tcal__paper-day',
                date === today ? 'is-today' : '',
                drag?.over === date ? 'is-over' : '',
                quiet && !writing ? 'is-quiet' : '',
            ]
                .filter(Boolean)
                .join(' ')}
            aria-label={`${weekday}, ${dayMonth}`}
            // A click on the empty lines is a pen put to them.
            onClick={(e) => {
                if ((e.target as HTMLElement).closest('button, input, li, header')) return;
                e.currentTarget
                    .querySelector<HTMLInputElement>('.zenith-tcal__addline-input')
                    ?.focus();
            }}
        >
            <header className="zenith-tcal__paper-head" onClick={() => onSelect(date)}>
                <span className="zenith-tcal__paper-num">{when.getDate()}</span>
                <span className="zenith-tcal__paper-weekday">{weekday}</span>
                {quiet && !writing && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word zenith-tcal__paper-write"
                        onClick={() => setWriting(true)}
                    >
                        {t('calendar.write.word')}
                    </button>
                )}
            </header>

            {due.length + running.length + open.length > 0 && (
                <ul className="zenith-tcal__sheet-list">
                    {due.map((project) => (
                        <MarkRow
                            key={`m:${project}`}
                            kind="milestone"
                            words={t('calendar.milestone', { project })}
                        />
                    ))}
                    {running.map((span) => (
                        <MarkRow
                            key={span.key}
                            kind="span"
                            color={spanColor(span.task)}
                            words={plainTitle(span.task.title)}
                            onOpen={(e) => onOpenTask(span.task, e)}
                        />
                    ))}
                    {open.map((entry) => row(entry, 'open'))}
                </ul>
            )}

            {(!quiet || writing) && (
                <AddLine
                    t={t}
                    label={t('calendar.day.placeholder', { day: dayMonth })}
                    onAdd={(add) => onAdd(add, date)}
                    readLine={readLine ? (text) => readLine(text, date) : undefined}
                    autoFocus={writing}
                    onLeave={() => setWriting(false)}
                />
            )}

            {done.length > 0 && stacked && (
                <DoneFold
                    t={t}
                    count={done.length}
                    open={!shut}
                    row={`done:${date}`}
                    onToggle={onFold}
                />
            )}
            {done.length > 0 && !shut && (
                <ul className="zenith-tcal__sheet-list">{done.map((e) => row(e, 'done'))}</ul>
            )}
            {!stacked && date < today && open.length + done.length + running.length === 0 && (
                <div className="zenith-tcal__paper-rules" aria-hidden="true" />
            )}
        </section>
    );
};
