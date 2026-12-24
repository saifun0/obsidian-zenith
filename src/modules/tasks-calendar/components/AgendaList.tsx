import React, { useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import { PageEmpty } from '../../../components/shared/PageEmpty';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { plainTitle } from '../../tasks/services/titleLinks';
import type { CalendarClass } from '../../study/calendarClasses';
import {
    agenda,
    type Calendar,
    type CalendarEntry,
    type EntryKind,
} from '../services/calendarTasks';
import { formatMinutes } from '../services/calendarTime';
import { isClosed, readingOrder, relativeWords } from '../services/calendarWords';
import { EntryRow, MarkRow, rowNames, type EntryActions } from './EntryRow';
import { noteName } from './TaskChip';

interface AgendaListProps extends EntryActions {
    t: Translator;
    /** A phone: what is late is a count, its names are a tap away. */
    narrow: boolean;
    today: string;
    /** Every date in the range, in order. Days with nothing on them are dropped. */
    days: string[];
    calendar: Calendar;
    focus: EntryKind | null;
    /** Tasks closed a moment ago, still in their places. */
    closing: ReadonlySet<string>;
    overdue: CalendarEntry[];
    classes: ReadonlyMap<string, CalendarClass[]> | null;
    /** Projects by the date they are due on. */
    milestones: ReadonlyMap<string, string[]>;
    onOpenProject: (title: string) => void;
    /** Move these tasks to today. */
    onBring: (entries: CalendarEntry[]) => void;
}

/** More than this without an hour, on a day that has hours, stands behind a word. */
const LOOSE_SHOWN = 3;
/** Late tasks named before the rest are only counted. */
const LATE_NAMED = 3;

/** What a task belongs to, in a word: its tag, or its note when that has a name. */
function belongsTo(entry: CalendarEntry): string {
    const [tag] = entry.task.tags;
    if (tag) return `#${tag.replace(/^#/, '')}`;
    const note = noteName(entry.task.filePath);
    // A daily note is named by its date, which the heading has said already.
    return /^\d{4}-\d{2}-\d{2}$/.test(note) ? '' : note;
}

/**
 * What is ahead, day after day, from today to the end of the next month.
 *
 * Only the days something is on, each with its tasks, its classes and the
 * projects due on it. It is a list of what is to be done: what has been is in
 * the month and the year.
 */
export const AgendaList: FC<AgendaListProps> = ({
    t,
    narrow,
    today,
    days,
    calendar,
    focus,
    closing,
    overdue,
    classes,
    milestones,
    onOpen,
    onStatus,
    onMenu,
    onOpenProject,
    onBring,
}) => {
    const locale = intlLocale(t.locale);
    const weekday = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: 'long' }), [locale]);
    const dayMonth = useMemo(
        () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }),
        [locale]
    );
    const [openDays, setOpenDays] = useState<ReadonlySet<string>>(new Set());
    const listRef = useRef<HTMLDivElement>(null);

    const groups = useMemo(() => {
        const byDate = new Map(
            agenda(calendar, days).map(({ date, entries }) => [
                date,
                readingOrder(entries.filter((e) => !isClosed(e) && e.kind !== 'overdue')).open,
            ])
        );
        return days
            .map((date) => ({
                date,
                entries: byDate.get(date) ?? [],
                due: milestones.get(date) ?? [],
            }))
            .filter((day) => day.entries.length > 0 || day.due.length > 0);
    }, [calendar, days, milestones]);

    const names = useMemo(() => rowNames(groups.flatMap((g) => g.entries)), [groups]);
    useRowMotion(
        listRef,
        groups.map((g) => g.entries.map((e) => names.get(e)).join('\n')).join('\0') +
            [...openDays].join()
    );

    if (groups.length === 0 && overdue.length === 0) {
        return <PageEmpty className="zenith-tcal__empty" lead={t('calendar.agenda.empty')} />;
    }

    const day = ({ date, entries, due }: (typeof groups)[number]) => {
        const when = isoToDate(date);
        const rows: Array<{ at: number; row: ReactNode }> = [];
        for (const project of due) {
            rows.push({
                at: -1,
                row: (
                    <MarkRow
                        key={`m:${project}`}
                        kind="milestone"
                        words={t('calendar.milestone', { project })}
                        onOpen={() => onOpenProject(project)}
                    />
                ),
            });
        }
        for (const c of classes?.get(date) ?? []) {
            rows.push({
                at: c.start,
                row: (
                    <MarkRow
                        key={c.key}
                        kind="class"
                        when={formatMinutes(c.start)}
                        words={c.subject}
                        meta={c.room}
                    />
                ),
            });
        }
        const timed = entries.filter((e) => e.startMinutes !== undefined);
        const loose = entries.filter((e) => e.startMinutes === undefined);
        const hours = timed.length > 0 || (classes?.get(date)?.length ?? 0) > 0;
        const fold = hours && loose.length > LOOSE_SHOWN && !openDays.has(date);
        for (const entry of fold ? timed : entries) {
            rows.push({
                at: entry.startMinutes ?? Infinity,
                row: (
                    <EntryRow
                        key={names.get(entry)}
                        name={names.get(entry)}
                        part="open"
                        t={t}
                        entry={entry}
                        today={today}
                        closing={closing.has(entry.task.id)}
                        dim={focus !== null && entry.kind !== focus}
                        meta={<span className="zenith-tcal__srow-goal">{belongsTo(entry)}</span>}
                        onOpen={onOpen}
                        onStatus={onStatus}
                        onMenu={onMenu}
                    />
                ),
            });
        }
        rows.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));

        // The ones with a name of their own: today, tomorrow, in a week.
        const near = [days[0], days[1], days[7]].includes(date);
        return (
            <section
                className={`zenith-tcal__agenda-day ${date === today ? 'is-today' : ''}`}
                key={date}
            >
                <header className="zenith-tcal__agenda-head">
                    <span className="zenith-tcal__paper-num">{when.getDate()}</span>
                    <span className="zenith-tcal__paper-weekday">
                        {date.slice(0, 7) === today.slice(0, 7)
                            ? weekday.format(when)
                            : // Past the month's end the number alone names no day.
                              `${dayMonth
                                  .formatToParts(when)
                                  .filter((p) => p.type === 'month')
                                  .map((p) => p.value)
                                  .join('')}, ${weekday.format(when)}`}
                    </span>
                    {near && (
                        <span className="zenith-tcal__agenda-near">
                            {relativeWords(date, today, t)}
                        </span>
                    )}
                </header>
                <div className="zenith-tcal__agenda-rows">
                    <ul className="zenith-tcal__sheet-list">{rows.map(({ row }) => row)}</ul>
                    {fold && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--word zenith-tcal__sheet-more"
                            onClick={() => setOpenDays((cur) => new Set([...cur, date]))}
                        >
                            {t('calendar.agenda.loose', { count: loose.length })}
                        </button>
                    )}
                </div>
            </section>
        );
    };

    return (
        <div className="zenith-tcal__agenda">
            {overdue.length > 0 && (
                <div className="zenith-tcal__late">
                    <p>
                        <span className="zenith-tcal__late-word">
                            {t.plural('calendar.lead.late', overdue.length)}
                            {!narrow && ':'}
                        </span>{' '}
                        {overdue.slice(0, narrow ? 0 : LATE_NAMED).map((e, i) => (
                            <React.Fragment key={e.key}>
                                {i > 0 && ', '}
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--link zenith-btn--inline"
                                    onClick={(event) => onOpen(e, event)}
                                >
                                    {plainTitle(e.task.title)}
                                </button>
                            </React.Fragment>
                        ))}
                        {!narrow &&
                            overdue.length > LATE_NAMED &&
                            ` ${t('calendar.more', { count: overdue.length - LATE_NAMED })}`}
                    </p>
                    <button
                        type="button"
                        className={`zenith-btn ${narrow ? 'zenith-btn--word zenith-tcal__ritual' : 'zenith-btn--outline'}`}
                        onClick={() => onBring(overdue)}
                    >
                        {t(narrow ? 'tasks.menu.today' : 'calendar.agenda.toToday')}
                    </button>
                </div>
            )}
            <div ref={listRef}>{groups.map(day)}</div>
        </div>
    );
};
