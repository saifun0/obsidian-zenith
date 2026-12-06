import React, { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { claimSwipes } from '../../../core/useSwipeActions';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate, monthWeeks, weekdayLabels, type WeekStart } from '../../../core/calendarDates';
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
import { TaskChip } from './TaskChip';
import { SpanRibbon } from './SpanRibbon';
import { useSpotlight } from './useSpotlight';
import type { MonthDrag } from './useMonthDrag';
import type { EntryMenuOpener } from './DaySheet';

import { ICON } from '../../../components/shared/iconSize';

/** A chip's height and the gap under it, as the stylesheet draws them. */
const CHIP_H = 21;
/** The space kept under the last chip of a day. */
const ROW_PAD = 6;
/** The day number's line. */
const HEAD_H = 26;
/** A ribbon lane (`--tcal-lane-h`). */
const LANE_H = 18;
/** Where the rows do not share a height: four chips, and a "+N" by the number. */
const NATURAL_BUDGET = 4;
/** Dots a day shows on the small grid. */
const DOTS = 4;

interface MonthGridProps {
    t: Translator;
    /** `YYYY-MM-01` of the month on the page. */
    month: string;
    today: string;
    /** The day the sheet beside the grid is about. */
    selected: string;
    weekStart: WeekStart;
    calendar: Calendar;
    focus: EntryKind | null;
    /**
     * The phone's grid: a number and a few dots per day, the day's list under
     * it. Seven columns of chips are forty pixels wide there — the first letter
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
    /**
     * The phone's month folds to the selected week, leaving the screen to the
     * day's list; absent where the month has the room.
     */
    fold?: { folded: boolean; toggle: () => void };
    /** A sideways swipe on the grid: the next period, or the one before. */
    onSwipe?: (delta: number) => void;
    /** Dates a project is due on: a diamond by the day's number. */
    milestones?: ReadonlyMap<string, string[]>;
}

/**
 * The month, one page of it.
 *
 * It was a scroll of months for a while, on the argument that the end of
 * August and the start of September are adjacent in life. They are, and the
 * week the month starts in shows both. What the scroll cost was everything
 * else: no month ever filled the screen, so the rows were a fixed height and
 * mostly empty; the title followed the scroll and changed under the pointer;
 * and the only way to see a busy day whole was to leave for the week view.
 *
 * Now the page is the month's weeks, sharing the height between them, and the
 * day is a thing you select: its sheet beside the grid holds every task on it,
 * a line to add one, and the overdue to bring forward. A cell shows as many
 * chips as it has room for and says how many more.
 *
 * A row is a single CSS grid, because that is what lets a multi-day ribbon
 * cross columns. The day itself is a cell laid under everything in its column
 * — the click target, the drop target, the selection — and the number and the
 * chips sit over it, letting empty clicks through.
 */
export const MonthGrid: FC<MonthGridProps> = ({
    t,
    month,
    today,
    selected,
    weekStart,
    calendar,
    focus,
    compact,
    fill,
    drag,
    onSelect,
    onAdd,
    onOpenEntry,
    onOpenSpan,
    onMenu,
    fold,
    onSwipe,
    milestones,
}) => {
    const locale = intlLocale(t.locale);
    const weekdays = weekdayLabels(locale, weekStart);
    const allWeeks = useMemo(() => monthWeeks(month, weekStart), [month, weekStart]);
    const weeks = useMemo(
        () =>
            fold?.folded
                ? allWeeks.filter((dates) => dates.includes(selected)).slice(0, 1)
                : allWeeks,
        [allWeeks, fold?.folded, selected]
    );
    const swipe = usePageSwipe(onSwipe);
    const monthKey = month.slice(0, 7);
    const spotlight = useSpotlight<HTMLDivElement>();
    const longDay = useMemo(
        () => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
        [locale]
    );

    /**
     * How tall a week is, measured: a cell shows as many chips as fit in it.
     * Only the answer is state, and only where the rows share the height.
     */
    const weeksRef = useRef<HTMLDivElement | null>(null);
    const [rowH, setRowH] = useState(0);
    useEffect(() => {
        const el = weeksRef.current;
        if (!el || !fill || compact || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(() => {
            const first = el.firstElementChild as HTMLElement | null;
            setRowH(first ? first.offsetHeight : 0);
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [fill, compact, weeks.length]);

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
                style={{ ['--tcal-weeks' as string]: weeks.length }}
                {...spotlight}
                {...swipe.handlers}
                ref={(el) => {
                    weeksRef.current = el;
                    swipe.ref(el);
                }}
            >
                {weeks.map((dates) => {
                    const laid = compact
                        ? { segments: [], lanes: 0 }
                        : layoutSpans(calendar.spans, dates);
                    // A week of many bars keeps a line for chips: the lanes
                    // past what fits are not drawn, and each day they cross
                    // counts them in its "+N".
                    const maxLanes =
                        fill && rowH > 0
                            ? Math.max(0, Math.floor((rowH - ROW_PAD - HEAD_H - CHIP_H) / LANE_H))
                            : laid.lanes;
                    const lanes = Math.min(laid.lanes, maxLanes);
                    const segments = laid.segments.filter((s) => s.lane < lanes);
                    const cutBars = new Array<number>(7).fill(0);
                    for (const s of laid.segments) {
                        if (s.lane < lanes) continue;
                        for (let c = s.from; c <= s.to; c++) cutBars[c]++;
                    }
                    const room = fill
                        ? Math.max(
                              1,
                              Math.floor((rowH - ROW_PAD - HEAD_H - lanes * LANE_H) / CHIP_H)
                          )
                        : NATURAL_BUDGET;

                    return (
                        <div
                            className="zenith-tcal__row"
                            role="row"
                            key={dates[0]}
                            style={{
                                // Day numbers, a track per ribbon lane, then the
                                // chips taking whatever height is left.
                                gridTemplateRows: `auto ${'var(--tcal-lane-h) '.repeat(lanes)}1fr`,
                            }}
                        >
                            {dates.map((date, i) => {
                                const out = !date.startsWith(monthKey);
                                const weekend = isoToDate(date).getDay() % 6 === 0;
                                return (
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
                                            date < today ? 'is-past' : '',
                                            out ? 'is-out' : '',
                                            weekend ? 'is-weekend' : '',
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
                                );
                            })}

                            {dates.map((date, i) => {
                                const hidden = compact
                                    ? 0
                                    : Math.max(0, (calendar.byDate.get(date)?.length ?? 0) - room) +
                                      cutBars[i];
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
                                        {milestones?.has(date) && (
                                            <span
                                                className="zenith-tcal__milestone"
                                                title={milestones
                                                    .get(date)!
                                                    .map((p) => `◆ ${p}`)
                                                    .join('\n')}
                                            >
                                                ◆
                                            </span>
                                        )}
                                        {hidden > 0 && (
                                            // On the number's line, so every line
                                            // under it is a chip.
                                            <button
                                                type="button"
                                                className="zenith-tcal__more"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onSelect(date);
                                                }}
                                                onDoubleClick={(e) => e.stopPropagation()}
                                                tabIndex={-1}
                                            >
                                                {t('calendar.more', { count: hidden })}
                                            </button>
                                        )}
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
                                    </div>
                                );
                            })}

                            {segments.map((segment) => (
                                <SpanRibbon
                                    key={segment.span.key}
                                    segment={segment}
                                    t={t}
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
                                if (compact) {
                                    return (
                                        <Dots
                                            key={`dots-${date}`}
                                            entries={entries}
                                            focus={focus}
                                            running={spansOn(calendar, date).length > 0}
                                            column={i + 1}
                                        />
                                    );
                                }
                                const shown = entries.slice(0, room);
                                return (
                                    <div
                                        className={`zenith-tcal__stack ${
                                            date.startsWith(monthKey) ? '' : 'is-out'
                                        }`}
                                        key={`stack-${date}`}
                                        style={{ gridColumn: i + 1, gridRow: lanes + 2 }}
                                    >
                                        {shown.map((entry) => (
                                            <TaskChip
                                                key={entry.key}
                                                entry={entry}
                                                t={t}
                                                compact
                                                dim={focus !== null && entry.kind !== focus}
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
                                );
                            })}
                        </div>
                    );
                })}
            </div>

            {fold && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--fine zenith-tcal__fold"
                    onClick={fold.toggle}
                    aria-label={t(fold.folded ? 'calendar.fold.month' : 'calendar.fold.week')}
                    title={t(fold.folded ? 'calendar.fold.month' : 'calendar.fold.week')}
                >
                    {fold.folded ? <ChevronDown size={ICON.sm} /> : <ChevronUp size={ICON.sm} />}
                </button>
            )}
        </div>
    );
};

/**
 * A day on the phone's grid: a dot per thing on it, in its kind's colour, and
 * a line under them while a multi-day task runs through. The list under the
 * month says what they are. A day with more than the row holds says how many
 * more, so four tasks and fifteen do not look alike.
 */
const Dots: FC<{
    entries: CalendarEntry[];
    focus: EntryKind | null;
    running: boolean;
    column: number;
}> = ({ entries, focus, running, column }) => {
    if (entries.length === 0 && !running) return null;
    const over = entries.length > DOTS;
    const shown = entries.slice(0, over ? DOTS - 1 : DOTS);
    return (
        <div
            className="zenith-tcal__dots"
            style={{ gridColumn: column, gridRow: 2 }}
            aria-hidden="true"
        >
            <span className="zenith-tcal__dots-row">
                {shown.map((entry) => (
                    <span
                        key={entry.key}
                        className={`zenith-tcal__dot is-${entry.kind} ${entryMarks(entry)}${
                            focus !== null && entry.kind !== focus ? ' is-dim' : ''
                        }`}
                    />
                ))}
                {over && (
                    <span className="zenith-tcal__dots-more">+{entries.length - shown.length}</span>
                )}
            </span>
            {running && <span className="zenith-tcal__dots-run" />}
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
