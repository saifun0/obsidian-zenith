import React, { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Check, Plus } from 'lucide-react';
import { claimSwipes } from '../../../core/useSwipeActions';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate, monthWeeks, weekdayLabels, type WeekStart } from '../../../core/calendarDates';
import { DayLine, type DayLinePart } from '../../../components/shared/DayLine';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling } from '../../../components/shared/Rolling';
import { plainTitle } from '../../tasks/services/titleLinks';
import {
    layoutSpans,
    spansOn,
    type Calendar,
    type CalendarEntry,
    type EntryKind,
    type SpanSegment,
} from '../services/calendarTasks';
import { entryMarks } from '../services/calendarGhosts';
import { canMoveEntry } from '../services/calendarMove';
import { hoursShort, readingOrder } from '../services/calendarWords';
import { MONTH, fitDay, measureIn, titleLines, type Measure } from '../services/monthFit';
import { TaskChip } from './TaskChip';
import { SpanRibbon } from './SpanRibbon';
import { useSpotlight } from './useSpotlight';
import type { MonthDrag } from './useMonthDrag';
import type { EntryMenuOpener } from './EntryRow';

/** Tasks a day shows where the weeks take their own height. */
const NATURAL_ROWS = 3;
/** Dots a day shows on the small grid. */
const DOTS = 3;

interface MonthGridProps {
    t: Translator;
    /** `YYYY-MM-01` of the month on the page. */
    month: string;
    today: string;
    /** The minute it is, for today's thread. */
    now: number;
    /** The day the sheet beside the grid is about. */
    selected: string;
    weekStart: WeekStart;
    calendar: Calendar;
    focus: EntryKind | null;
    /** Tasks closed a moment ago: struck where they stand. */
    closing: ReadonlySet<string>;
    /** What holds a day and how much of it that is; for the days still ahead. */
    dayOf: (date: string) => { parts: DayLinePart[]; minutes: number } | null;
    /**
     * The phone's grid: a number and a few dots per day, the day's list under
     * it. Seven columns of names are forty pixels wide there — the first letter
     * of each task, which says nothing.
     */
    compact: boolean;
    /** The weeks share the height they are given rather than taking their own. */
    fill: boolean;
    /** Set while tasks can be carried from day to day. */
    drag: MonthDrag | null;
    onSelect: (date: string) => void;
    /** A new task for this day — the sheet's line, focused. */
    onAdd: (date: string) => void;
    onOpenEntry: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    onOpenSpan: (segment: SpanSegment, event?: React.MouseEvent) => void;
    onMenu?: EntryMenuOpener;
    /** Only the selected day's week: a phone's month, folded. */
    folded?: boolean;
    /** A sideways swipe on the grid: the next period, or the one before. */
    onSwipe?: (delta: number) => void;
    /** Dates a project is due on. */
    milestones: ReadonlyMap<string, string[]>;
}

/** The grid as it stands on the page: each week's height, and a column's width. */
interface Sizes {
    rows: number[];
    column: number;
    measure: Measure;
}

/**
 * The month, one page of it.
 *
 * The page is the month's weeks, and they are not given the same room: a week
 * that is over keeps its numbers and how much was done, and what it leaves
 * goes to the week being lived and the ones ahead. A day shows its open tasks
 * as words, as many as fit, and says how many more; what is done is a count.
 * The day itself is a thing you select: its card beside the grid has it whole.
 *
 * A row is a single CSS grid, because that is what lets a run of days cross
 * columns. The day is a cell laid under everything in its column — the click
 * target, the drop target, the selection — and the number and the tasks sit
 * over it, letting empty clicks through.
 */
export const MonthGrid: FC<MonthGridProps> = ({
    t,
    month,
    today,
    now,
    selected,
    weekStart,
    calendar,
    focus,
    closing,
    dayOf,
    compact,
    fill,
    drag,
    onSelect,
    onAdd,
    onOpenEntry,
    onOpenSpan,
    onMenu,
    folded,
    onSwipe,
    milestones,
}) => {
    const locale = intlLocale(t.locale);
    const weekdays = weekdayLabels(locale, weekStart);
    const allWeeks = useMemo(() => monthWeeks(month, weekStart), [month, weekStart]);
    const weeks = useMemo(
        () =>
            folded ? allWeeks.filter((dates) => dates.includes(selected)).slice(0, 1) : allWeeks,
        [allWeeks, folded, selected]
    );
    const swipe = usePageSwipe(onSwipe);
    const monthKey = month.slice(0, 7);
    const spotlight = useSpotlight<HTMLDivElement>();
    const longDay = useMemo(
        () => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
        [locale]
    );

    /**
     * What there is to fill, measured: a cell shows the tasks that fit in it.
     * The weeks take their height from the page and not from what is in them,
     * so filling one never changes the room there is.
     */
    const weeksRef = useRef<HTMLDivElement | null>(null);
    const [sizes, setSizes] = useState<Sizes | null>(null);
    useEffect(() => {
        const el = weeksRef.current;
        if (!el || compact || typeof ResizeObserver === 'undefined') return;
        const style = getComputedStyle(el);
        const measure = measureIn(`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`);
        const ro = new ResizeObserver(() =>
            setSizes({
                rows: Array.from(el.children, (row) => (row as HTMLElement).offsetHeight),
                column: el.clientWidth / 7,
                measure,
            })
        );
        ro.observe(el);
        return () => ro.disconnect();
    }, [compact, weeks]);

    const phase = (dates: string[]): string =>
        dates[6] < today ? 'past' : dates[0] > today ? 'next' : 'now';

    return (
        <div
            className={[
                'zenith-tcal__month',
                compact ? 'is-compact' : '',
                fill ? 'is-fill' : '',
                drag?.ghost ? 'is-carrying' : '',
            ]
                .filter(Boolean)
                .join(' ')}
        >
            <div className="zenith-tcal__weekdays" aria-hidden="true">
                {weekdays.map((label) => (
                    <span key={label} className="zenith-tcal__weekday">
                        {label}
                    </span>
                ))}
            </div>

            <div
                className="zenith-tcal__weeks"
                role="grid"
                aria-label={monthKey}
                tabIndex={0}
                style={{
                    ['--tcal-rows' as string]: weeks
                        .map((dates) => `var(--tcal-week-${phase(dates)})`)
                        .join(' '),
                }}
                {...spotlight}
                {...swipe.handlers}
                ref={(el) => {
                    weeksRef.current = el;
                    swipe.ref(el);
                }}
            >
                {weeks.map((dates, week) => {
                    const info = dates.map((date) =>
                        compact || date < today ? null : dayOf(date)
                    );
                    const threads = info.some((day) => day && day.parts.length > 0);
                    const height = fill && sizes ? (sizes.rows[week] ?? 0) : 0;
                    const laid = compact
                        ? { segments: [], lanes: 0 }
                        : layoutSpans(calendar.spans, dates);
                    // A week of many runs keeps a line for its tasks: the lanes
                    // past what fits are not drawn, and each day they cross
                    // counts them among its "more".
                    const top = MONTH.head + (threads ? MONTH.strip : 0);
                    const lanes =
                        height > 0
                            ? Math.min(
                                  laid.lanes,
                                  Math.max(
                                      0,
                                      Math.floor(
                                          (height - top - MONTH.line - MONTH.foot) / MONTH.lane
                                      )
                                  )
                              )
                            : laid.lanes;
                    const segments = laid.segments.filter((s) => s.lane < lanes);
                    const cutRuns = new Array<number>(7).fill(0);
                    for (const s of laid.segments) {
                        if (s.lane < lanes) continue;
                        for (let c = s.from; c <= s.to; c++) cutRuns[c]++;
                    }
                    const room = height - top - lanes * MONTH.lane;

                    return (
                        <div
                            className={`zenith-tcal__row is-${phase(dates)}`}
                            role="row"
                            key={dates[0]}
                            style={{
                                // The number, a track per run, the tasks taking
                                // what is left, and the counts at the foot.
                                gridTemplateRows: compact
                                    ? undefined
                                    : `auto ${'var(--tcal-lane-h) '.repeat(lanes)}1fr auto`,
                            }}
                        >
                            {dates.map((date, i) => (
                                <div
                                    key={`cell-${date}`}
                                    role="gridcell"
                                    aria-selected={date === selected}
                                    aria-label={longDay.format(isoToDate(date))}
                                    data-date={date}
                                    className={[
                                        'zenith-tcal__cell',
                                        date === today ? 'is-today' : '',
                                        date === selected ? 'is-selected' : '',
                                        drag?.over === date ? 'is-over' : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' ')}
                                    style={{ gridColumn: i + 1, gridRow: '1 / -1' }}
                                    onClick={() => {
                                        if (!swipe.swallowClick()) onSelect(date);
                                    }}
                                    onDoubleClick={() => onAdd(date)}
                                />
                            ))}

                            {dates.map((date, i) => {
                                const day = info[i];
                                return (
                                    <div
                                        key={`head-${date}`}
                                        className={[
                                            'zenith-tcal__head',
                                            date === today ? 'is-today' : '',
                                            date === selected ? 'is-selected' : '',
                                            date.startsWith(monthKey) ? '' : 'is-out',
                                        ]
                                            .filter(Boolean)
                                            .join(' ')}
                                        style={{ gridColumn: i + 1, gridRow: 1 }}
                                        onClick={() => {
                                            if (!swipe.swallowClick()) onSelect(date);
                                        }}
                                        onDoubleClick={() => onAdd(date)}
                                    >
                                        <span className="zenith-tcal__daynum">
                                            {Number(date.slice(8, 10))}
                                        </span>
                                        {!compact && (
                                            <button
                                                type="button"
                                                className="zenith-btn zenith-btn--ghost zenith-btn--fine zenith-tcal__add"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onAdd(date);
                                                }}
                                                onDoubleClick={(e) => e.stopPropagation()}
                                                aria-label={t('calendar.day.add')}
                                                title={t('calendar.day.add')}
                                                tabIndex={-1}
                                            >
                                                <Plus size={ICON.sm} />
                                            </button>
                                        )}
                                        {day && day.minutes > 0 && (
                                            <span className="zenith-tcal__load">
                                                {hoursShort(day.minutes, t)}
                                            </span>
                                        )}
                                        {day && day.parts.length > 0 && (
                                            <DayLine
                                                size="strip"
                                                parts={day.parts}
                                                now={date === today ? now : null}
                                            />
                                        )}
                                    </div>
                                );
                            })}

                            {segments.map((segment) => (
                                <SpanRibbon
                                    key={segment.span.key}
                                    segment={segment}
                                    dim={focus !== null && focus !== 'process'}
                                    columnOffset={1}
                                    rowOffset={2}
                                    onOpen={onOpenSpan}
                                    onPointerDown={
                                        drag ? (e) => drag.startSpan(e, segment.span) : undefined
                                    }
                                    swallowClick={drag?.swallowClick}
                                />
                            ))}

                            {dates.map((date, i) => {
                                const entries = calendar.byDate.get(date) ?? [];
                                const due = milestones.get(date) ?? [];
                                if (compact) {
                                    return (
                                        <Dots
                                            key={`dots-${date}`}
                                            entries={entries}
                                            focus={focus}
                                            running={spansOn(calendar, date).length > 0}
                                            milestone={due.length > 0}
                                            column={i + 1}
                                        />
                                    );
                                }
                                const { open, done } = readingOrder(entries);
                                const lines = due.length + open.length;
                                let fit = NATURAL_ROWS;
                                if (height > 0 && sizes) {
                                    const width = sizes.column - MONTH.sides;
                                    fit = fitDay(
                                        [
                                            ...due.map(() => MONTH.line),
                                            ...open.map(
                                                (e) =>
                                                    MONTH.line *
                                                    titleLines(
                                                        plainTitle(e.task.title),
                                                        width -
                                                            (e.startMinutes !== undefined
                                                                ? MONTH.hour
                                                                : 0),
                                                        sizes.measure
                                                    )
                                            ),
                                        ],
                                        room,
                                        done.length > 0
                                    );
                                }
                                const shownDue = due.slice(0, fit);
                                const shown = open.slice(0, Math.max(0, fit - due.length));
                                const hidden = lines - shownDue.length - shown.length + cutRuns[i];
                                const out = date.startsWith(monthKey) ? '' : 'is-out';
                                const foot = hidden > 0 || done.length > 0;
                                return (
                                    <React.Fragment key={`day-${date}`}>
                                        <div
                                            className={`zenith-tcal__stack ${out}`}
                                            style={{
                                                gridColumn: i + 1,
                                                // A day with nothing at its foot was given
                                                // that line as well when it was fitted.
                                                gridRow: foot ? lanes + 2 : `${lanes + 2} / span 2`,
                                            }}
                                        >
                                            {shownDue.map((project) => (
                                                <span
                                                    key={project}
                                                    className="zenith-tcal__due"
                                                    title={t('calendar.milestone', { project })}
                                                >
                                                    {t('calendar.milestone.short', { project })}
                                                </span>
                                            ))}
                                            {shown.map((entry) => (
                                                <TaskChip
                                                    key={entry.key}
                                                    entry={entry}
                                                    t={t}
                                                    dim={focus !== null && entry.kind !== focus}
                                                    closing={closing.has(entry.task.id)}
                                                    onOpen={onOpenEntry}
                                                    onMenu={onMenu}
                                                    onPointerDown={
                                                        drag && canMoveEntry(entry)
                                                            ? (e) => drag.startEntry(e, entry, date)
                                                            : undefined
                                                    }
                                                    swallowClick={drag?.swallowClick}
                                                />
                                            ))}
                                        </div>
                                        {foot && (
                                            <div
                                                className={`zenith-tcal__cellfoot ${out}`}
                                                style={{ gridColumn: i + 1, gridRow: lanes + 3 }}
                                            >
                                                {hidden > 0 && (
                                                    <span>
                                                        {t('calendar.more', { count: hidden })}
                                                    </span>
                                                )}
                                                {done.length > 0 && (
                                                    <span
                                                        className="zenith-tcal__cellfoot-done"
                                                        title={t.plural(
                                                            'calendar.year.done',
                                                            done.length
                                                        )}
                                                    >
                                                        <Check size={ICON.xs} />{' '}
                                                        <Rolling value={done.length} />
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

/**
 * A day on the phone's grid: a dot per task still open — red for one that is
 * late, amber for a project's deadline — and a dash where everything is done.
 * The list under the month says what they are.
 */
const Dots: FC<{
    entries: CalendarEntry[];
    focus: EntryKind | null;
    running: boolean;
    milestone: boolean;
    column: number;
}> = ({ entries, focus, running, milestone, column }) => {
    const { open, done } = readingOrder(entries);
    if (open.length === 0 && done.length === 0 && !running && !milestone) return null;
    return (
        <div
            className="zenith-tcal__dots"
            style={{ gridColumn: column, gridRow: 2 }}
            aria-hidden="true"
        >
            {milestone && <span className="zenith-tcal__dot is-milestone" />}
            {open.slice(0, milestone ? DOTS - 1 : DOTS).map((entry) => (
                <span
                    key={entry.key}
                    className={`zenith-tcal__dot is-${entry.kind} ${entryMarks(entry)}${
                        focus !== null && entry.kind !== focus ? ' is-dim' : ''
                    }`}
                />
            ))}
            {open.length === 0 && !milestone && (running || done.length > 0) && (
                <span className={`zenith-tcal__dash ${running ? 'is-running' : ''}`} />
            )}
        </div>
    );
};

/** Travel that makes a sideways touch a turn of the page. */
const PAGE_SWIPE_PX = 56;

/**
 * A finger drawn sideways across the grid turns the page — the month, or the
 * week when the month is folded. Touch only, claimed from Obsidian's own
 * sidebar swipe except at the window's edges; up and down stay a scroll.
 */
function usePageSwipe(onSwipe?: (delta: number) => void) {
    const release = useRef<(() => void) | null>(null);
    const start = useRef<{ x: number; y: number; id: number } | null>(null);
    const swallowUntil = useRef(0);
    const latest = useRef(onSwipe);
    latest.current = onSwipe;
    const enabled = !!onSwipe;

    useEffect(() => () => release.current?.(), []);

    return {
        ref: (el: HTMLElement | null) => {
            release.current?.();
            release.current = el && enabled ? claimSwipes(el) : null;
        },
        swallowClick: () => Date.now() < swallowUntil.current,
        handlers: enabled
            ? {
                  onPointerDown: (e: React.PointerEvent) => {
                      if (e.pointerType !== 'touch' || !e.isPrimary) return;
                      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
                  },
                  onPointerUp: (e: React.PointerEvent) => {
                      const s = start.current;
                      start.current = null;
                      if (!s || s.id !== e.pointerId) return;
                      const dx = e.clientX - s.x;
                      const dy = e.clientY - s.y;
                      if (Math.abs(dx) < PAGE_SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 2) return;
                      swallowUntil.current = Date.now() + 400;
                      latest.current?.(dx < 0 ? 1 : -1);
                  },
                  onPointerCancel: () => {
                      start.current = null;
                  },
              }
            : {},
    };
}
