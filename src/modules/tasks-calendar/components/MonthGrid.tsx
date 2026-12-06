import React, { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Plus } from 'lucide-react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import {
    addDays,
    isoToDate,
    monthWeeks,
    weekdayLabels,
    type WeekStart,
} from '../../../core/calendarDates';
import {
    layoutSpans,
    spansOn,
    type Calendar,
    type CalendarEntry,
    type EntryKind,
    type SpanSegment,
} from '../services/calendarTasks';
import { canMoveEntry } from '../services/calendarMove';
import { TaskChip } from './TaskChip';
import { SpanRibbon } from './SpanRibbon';
import { useSpotlight } from './useSpotlight';
import type { MonthDrag } from './useMonthDrag';

import { ICON } from '../../../components/shared/iconSize';

/** A chip's height and the gap under it, as the stylesheet draws them. */
const CHIP_H = 21;
/** The space kept under the last chip of a day. */
const ROW_PAD = 6;
/** The day number's line. */
const HEAD_H = 26;
/** A ribbon lane (`--tcal-lane-h`). */
const LANE_H = 18;
/** Where the rows do not share a height: four chips and a "+N". */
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
    onOpenSpan: (segment: SpanSegment) => void;
    /** Keys on the grid: arrows move the day, PageUp/PageDown the month. */
    onStepMonth: (delta: number) => void;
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
    onStepMonth,
}) => {
    const locale = intlLocale(t.locale);
    const weekdays = weekdayLabels(locale, weekStart);
    const weeks = useMemo(() => monthWeeks(month, weekStart), [month, weekStart]);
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
    const weeksRef = useRef<HTMLDivElement>(null);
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

    /** Arrows walk the days, the page keys the months; Enter adds to the day. */
    const onKeyDown = (e: React.KeyboardEvent) => {
        const step: Record<string, number> = {
            ArrowLeft: -1,
            ArrowRight: 1,
            ArrowUp: -7,
            ArrowDown: 7,
        };
        if (e.key in step) {
            e.preventDefault();
            onSelect(addDays(selected, step[e.key]));
        } else if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault();
            onStepMonth(e.key === 'PageUp' ? -1 : 1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            onAdd(selected);
        }
    };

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
                ref={weeksRef}
                role="grid"
                aria-label={monthKey}
                tabIndex={0}
                onKeyDown={onKeyDown}
                style={{ ['--tcal-weeks' as string]: weeks.length }}
                {...spotlight}
            >
                {weeks.map((dates) => {
                    const { segments, lanes } = compact
                        ? { segments: [], lanes: 0 }
                        : layoutSpans(calendar.spans, dates);
                    const room = fill
                        ? Math.max(
                              1,
                              Math.floor((rowH - ROW_PAD - HEAD_H - lanes * LANE_H) / CHIP_H)
                          )
                        : NATURAL_BUDGET + 1;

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
                                        onClick={() => onSelect(date)}
                                        onDoubleClick={() => onAdd(date)}
                                    />
                                );
                            })}

                            {dates.map((date, i) => (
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
                                    onClick={() => onSelect(date)}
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
                                </div>
                            ))}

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
                                            running={spansOn(calendar, date).length > 0}
                                            column={i + 1}
                                        />
                                    );
                                }
                                // The last line goes to "+N" only when something
                                // would otherwise be cut.
                                const fits = entries.length <= room;
                                const shown = entries.slice(0, fits ? room : Math.max(0, room - 1));
                                const hidden = entries.length - shown.length;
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
                                                onPointerDown={
                                                    drag && canMoveEntry(entry)
                                                        ? (e) => drag.startEntry(e, entry, date)
                                                        : undefined
                                                }
                                                swallowClick={drag?.swallowClick}
                                            />
                                        ))}
                                        {hidden > 0 && (
                                            <button
                                                type="button"
                                                className="zenith-tcal__more"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onSelect(date);
                                                }}
                                                tabIndex={-1}
                                            >
                                                {t('calendar.more', { count: hidden })}
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    );
                })}
            </div>

            {drag?.ghost && (
                <div
                    className="zenith-tcal__carry"
                    style={{ left: drag.ghost.x + 12, top: drag.ghost.y + 10 }}
                    aria-hidden="true"
                >
                    {drag.ghost.label}
                </div>
            )}
        </div>
    );
};

/**
 * A day on the phone's grid: a dot per thing on it, in its kind's colour, and
 * a line under them while a multi-day task runs through. The list under the
 * month says what they are.
 */
const Dots: FC<{ entries: CalendarEntry[]; running: boolean; column: number }> = ({
    entries,
    running,
    column,
}) => {
    if (entries.length === 0 && !running) return null;
    return (
        <div
            className="zenith-tcal__dots"
            style={{ gridColumn: column, gridRow: 2 }}
            aria-hidden="true"
        >
            <span className="zenith-tcal__dots-row">
                {entries.slice(0, DOTS).map((entry) => (
                    <span key={entry.key} className={`zenith-tcal__dot is-${entry.kind}`} />
                ))}
            </span>
            {running && <span className="zenith-tcal__dots-run" />}
        </div>
    );
};
