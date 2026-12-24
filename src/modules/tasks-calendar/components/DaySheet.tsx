import React, { forwardRef, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import { DayLine, type DayLinePart } from '../../../components/shared/DayLine';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling, rollFigures } from '../../../components/shared/Rolling';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { plainTitle } from '../../tasks/services/titleLinks';
import type { CalendarClass } from '../../study/calendarClasses';
import type { CalendarEntry, CalendarSpan, EntryKind } from '../services/calendarTasks';
import { formatMinutes } from '../services/calendarTime';
import { hoursWords, readingOrder } from '../services/calendarWords';
import { spanColor } from '../services/spanColor';
import { AddLine, EntryRow, MarkRow, rowNames, type DayAdd, type EntryActions } from './EntryRow';

interface DaySheetProps extends EntryActions {
    t: Translator;
    date: string;
    today: string;
    /** Every entry on the day. */
    entries: CalendarEntry[];
    /** The multi-day tasks running through it. */
    running: CalendarSpan[];
    /** Every overdue task — offered for bringing forward to this day. */
    overdue: CalendarEntry[];
    focus: EntryKind | null;
    /** Tasks closed a moment ago, still in their places. */
    closing: ReadonlySet<string>;
    onOpenSpan: (span: CalendarSpan, event?: React.MouseEvent) => void;
    /** Write a task for this day; resolves true once it is written. */
    onAdd: (add: DayAdd) => Promise<boolean>;
    /** What the words would be read as — the day, the hour, how long — or ''. */
    readLine?: (text: string) => string;
    /** The open tasks with no day, to give this one to. */
    undated: CalendarEntry[];
    /** How much of the day is spoken for, and how much the day has. */
    load: { minutes: number; budget: number };
    /** The day as a line, and the minute it is when the day is today. */
    parts: DayLinePart[];
    now: number | null;
    /** The stretches of the day nothing holds, to put a task into. */
    windows: Array<{ start: number; end: number }>;
    onWindow: (window: { start: number; end: number }) => void;
    /** Bring these tasks to this day. */
    onBring: (entries: CalendarEntry[]) => void;
    /** Today's open tasks whose hour went by, and the rest of the day rebuilt. */
    missed: number;
    onReplan: () => void;
    classes?: CalendarClass[];
    /** Projects due on the day. */
    milestones: Array<{ title: string; open: () => void }>;
    /** Today's morning or evening ritual, at the hour it belongs to. */
    ritual?: { kind: 'morning' | 'evening'; open: () => void };
    /** The overdue list, opened from the head's own words. */
    lateOpen: boolean;
    onLateOpen: (open: boolean) => void;
}

/** Tasks a day shows before "more" is asked for. */
const ROWS_SHOWN = 6;

/**
 * The day the month has selected, as a card beside it.
 *
 * The day as a line first — what holds it and what is free — then its tasks in
 * the order of the hours, its classes, and at the foot what could be brought
 * here: the overdue, and what has no day at all. What is closed goes down
 * under "Done".
 */
export const DaySheet = forwardRef<HTMLInputElement, DaySheetProps>(
    (
        {
            t,
            date,
            today,
            entries,
            running,
            overdue,
            focus,
            closing,
            onOpen,
            onOpenSpan,
            onStatus,
            onMenu,
            onCarry,
            onAdd,
            readLine,
            undated,
            load,
            parts,
            now,
            windows,
            onWindow,
            onBring,
            missed,
            onReplan,
            classes = [],
            milestones,
            ritual,
            lateOpen,
            onLateOpen,
        },
        ref
    ) => {
        const locale = intlLocale(t.locale);
        const format = useMemo(
            () => ({
                dayMonth: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }),
                weekday: new Intl.DateTimeFormat(locale, { weekday: 'long' }),
                short: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
            }),
            [locale]
        );
        const when = isoToDate(date);
        const ahead = date >= today;

        const { open, done } = useMemo(() => readingOrder(entries), [entries]);
        // Kept per day: another one opens as it would have by itself.
        const [choice, setChoice] = useState<{ date: string; all?: boolean; done?: boolean }>({
            date,
        });
        const chosen = choice.date === date ? choice : { date };
        const [undatedOpen, setUndatedOpen] = useState(false);
        // Today what is done is out of the way; on a day behind it is the day.
        const doneOpen = chosen.done ?? date !== today;
        const shown = chosen.all ? open : open.slice(0, ROWS_SHOWN);
        const left = open.length - shown.length;

        // The overdue are brought to a day still ahead, never into the past.
        // On their own day they are in the list already.
        const here = new Set(open.map((e) => e.task.id));
        const bring = ahead ? overdue.filter((e) => !here.has(e.task.id)) : [];
        const waiting = ahead ? undated : [];

        const names = useMemo(() => rowNames([...open, ...done]), [open, done]);
        const bodyRef = useRef<HTMLDivElement>(null);
        const drawn = (list: CalendarEntry[]) => list.map((e) => names.get(e)).join('\n');
        const folded = useMemo(
            () =>
                new Map(doneOpen ? [] : done.map((e): [string, string] => [names.get(e)!, 'done'])),
            [doneOpen, done, names]
        );
        useRowMotion(bodyRef, `${drawn(shown)}\0${doneOpen ? drawn(done) : done.length}`, {
            folded,
            scene: date,
        });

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
                onCarry={onCarry}
            />
        );
        const bringRow = (entry: CalendarEntry) => (
            <EntryRow
                key={entry.key}
                t={t}
                entry={entry}
                today={today}
                closing={closing.has(entry.task.id)}
                onOpen={onOpen}
                onStatus={onStatus}
                onMenu={onMenu}
                onCarry={onCarry}
                bring={{
                    label: t('calendar.overdue.bring', { day: format.short.format(when) }),
                    run: () => onBring([entry]),
                }}
            />
        );

        const over = load.budget > 0 && load.minutes > load.budget * 60;
        const planned =
            load.minutes > 0
                ? t('calendar.lead.planned', { time: hoursWords(load.minutes, t) })
                : ahead && open.length === 0 && classes.length === 0
                  ? t('calendar.lead.free')
                  : '';

        return (
            <aside className="zenith-tcal__sheet" aria-label={format.dayMonth.format(when)}>
                <header className="zenith-tcal__sheet-head">
                    <h2 className="zenith-tcal__sheet-title">{format.dayMonth.format(when)}</h2>
                    {ritual && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--word zenith-tcal__ritual"
                            onClick={ritual.open}
                        >
                            {t(`calendar.ritual.${ritual.kind}`)}
                        </button>
                    )}
                    <p className="zenith-tcal__sheet-sub">
                        {format.weekday.format(when)}
                        {planned && ', '}
                        {planned && (
                            <span
                                className={over ? 'is-over' : undefined}
                                title={
                                    over ? t('calendar.load.of', { hours: load.budget }) : undefined
                                }
                            >
                                {rollFigures(planned)}
                            </span>
                        )}
                    </p>
                </header>

                {(ahead || parts.length > 0) && (
                    <DayLine
                        key={date === today ? 'today' : 'day'}
                        parts={parts}
                        now={now}
                        gaps={windows.map((w) => ({
                            ...w,
                            title: t('calendar.windows', {
                                time: `${formatMinutes(w.start)}–${formatMinutes(w.end)}`,
                            }),
                        }))}
                        onGap={onWindow}
                        label={[format.dayMonth.format(when), planned].filter(Boolean).join(', ')}
                    />
                )}

                <div className="zenith-tcal__sheet-body" ref={bodyRef}>
                    <ul className="zenith-tcal__sheet-list">
                        {milestones.map((m) => (
                            <MarkRow
                                key={`m:${m.title}`}
                                kind="milestone"
                                words={t('calendar.milestone', { project: m.title })}
                                onOpen={m.open}
                            />
                        ))}
                        {running.map((span) => (
                            <MarkRow
                                key={span.key}
                                kind="span"
                                color={spanColor(span.task)}
                                words={plainTitle(span.task.title)}
                                meta={
                                    span.to === date
                                        ? t('calendar.kind.due')
                                        : t('calendar.day.until', {
                                              day: format.short.format(isoToDate(span.to)),
                                          })
                                }
                                onOpen={(e) => onOpenSpan(span, e)}
                            />
                        ))}
                        {shown.map((entry) => row(entry, 'open'))}
                    </ul>

                    {(left > 0 || (chosen.all && open.length > ROWS_SHOWN)) && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--word zenith-tcal__sheet-more"
                            data-row="more"
                            onClick={() => setChoice({ ...chosen, all: !chosen.all })}
                        >
                            {left > 0
                                ? t('calendar.sheet.more', { count: left })
                                : t('calendar.undated.fewer')}
                        </button>
                    )}

                    <AddLine
                        // A line half written goes with its day.
                        key={date}
                        ref={ref}
                        t={t}
                        label={t('calendar.day.placeholder', { day: format.short.format(when) })}
                        onAdd={onAdd}
                        readLine={readLine}
                    />

                    {done.length > 0 && (
                        <>
                            <DoneFold
                                t={t}
                                count={done.length}
                                open={doneOpen}
                                row="done"
                                onToggle={() => setChoice({ ...chosen, done: !doneOpen })}
                            />
                            {doneOpen && (
                                <ul className="zenith-tcal__sheet-list">
                                    {done.map((entry) => row(entry, 'done'))}
                                </ul>
                            )}
                        </>
                    )}
                </div>

                {classes.length > 0 && (
                    <ul className="zenith-tcal__sheet-classes">
                        {classes.map((c) => (
                            <li key={c.key}>
                                <span className="zenith-tcal__sheet-hours">
                                    {formatMinutes(c.start)}–{formatMinutes(c.end)}
                                </span>
                                <span className="zenith-tcal__sheet-subject">{c.subject}</span>
                                <span className="zenith-tcal__sheet-room">{c.room}</span>
                            </li>
                        ))}
                    </ul>
                )}

                {(missed > 0 || bring.length > 0 || waiting.length > 0) && (
                    <footer className="zenith-tcal__sheet-foot">
                        {date === today && missed > 0 && (
                            <FootLine
                                tone="missed"
                                words={t('calendar.missed')}
                                count={missed}
                                act={{
                                    label: t('calendar.replan'),
                                    hint: t('calendar.replan.desc'),
                                    run: onReplan,
                                }}
                            />
                        )}
                        {bring.length > 0 && (
                            <FootLine
                                tone="late"
                                words={t('calendar.kind.overdue')}
                                count={bring.length}
                                open={lateOpen}
                                onToggle={() => onLateOpen(!lateOpen)}
                                act={{
                                    label:
                                        date === today
                                            ? t('tasks.overdue.toToday')
                                            : t('calendar.overdue.bringAll', {
                                                  day: format.short.format(when),
                                              }),
                                    run: () => onBring(bring),
                                }}
                            >
                                {bring.map(bringRow)}
                            </FootLine>
                        )}
                        {waiting.length > 0 && (
                            <FootLine
                                tone="undated"
                                words={t('calendar.undated')}
                                count={waiting.length}
                                open={undatedOpen}
                                onToggle={() => setUndatedOpen((v) => !v)}
                            >
                                {waiting.map(bringRow)}
                            </FootLine>
                        )}
                    </footer>
                )}
            </aside>
        );
    }
);

DaySheet.displayName = 'DaySheet';

/** "Done 3", which folds what is under it. */
export const DoneFold: FC<{
    t: Translator;
    count: number;
    open: boolean;
    row?: string;
    onToggle: () => void;
}> = ({ t, count, open, row, onToggle }) => (
    <button
        type="button"
        className="zenith-btn zenith-btn--word zenith-tcal__donefold"
        aria-expanded={open}
        data-row={row}
        onClick={onToggle}
    >
        <ChevronRight size={ICON.sm} />
        {t('calendar.done')} <Rolling value={count} />
    </button>
);

/** A line at the sheet's foot: how many there are, and what can be done with all of them. */
const FootLine: FC<{
    tone: 'missed' | 'late' | 'undated';
    words: string;
    count: number;
    open?: boolean;
    onToggle?: () => void;
    act?: { label: string; hint?: string; run: () => void };
    children?: ReactNode;
}> = ({ tone, words, count, open, onToggle, act, children }) => {
    const said = (
        <>
            {words}, <Rolling value={count} />
        </>
    );
    return (
        <section className={`zenith-tcal__footline is-${tone}`}>
            <div className="zenith-tcal__footline-row">
                {onToggle ? (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word zenith-tcal__footline-words"
                        aria-expanded={!!open}
                        onClick={onToggle}
                    >
                        <span>{said}</span>
                    </button>
                ) : (
                    <span className="zenith-tcal__footline-words">{said}</span>
                )}
                {act && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        title={act.hint}
                        onClick={act.run}
                    >
                        {act.label}
                    </button>
                )}
            </div>
            {open && <ul className="zenith-tcal__sheet-list">{children}</ul>}
        </section>
    );
};
