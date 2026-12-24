import React, { useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import {
    layoutSpans,
    type Calendar,
    type CalendarEntry,
    type EntryKind,
    type SpanSegment,
} from '../services/calendarTasks';
import { splitTimed } from '../services/calendarTime';
import { capital, hoursShort, readingOrder } from '../services/calendarWords';
import { TaskChip } from './TaskChip';
import { SpanRibbon } from './SpanRibbon';
import { TimeGrid } from './TimeGrid';
import { useSpotlight } from './useSpotlight';
import { canPlace, type GridSlot } from '../services/calendarDrag';
import type { Task } from '../../../store/taskSlice';
import type { PrayerLine } from './useCalendarPrayers';
import type { FrameBlock } from '../services/calendarFrames';
import { useScheduleDrag, type ScheduleShift, type SlotAt } from './useScheduleDrag';
import type { CalendarClass } from '../../study/calendarClasses';

/** Tasks a day's band shows before "more". */
const BAND_ROWS = 2;

/** The hour gutter occupies column 1, so the first day starts at column 2. */
const DAY_COLUMN_OFFSET = 2;

interface WeekGridProps {
    t: Translator;
    today: string;
    /**
     * The dates this grid shows: the week's seven, already rotated to the
     * user's week start — or a single date, which is the day view. The two
     * differ in nothing else, so they are one component.
     */
    days: string[];
    calendar: Calendar;
    focus: EntryKind | null;
    /** How long a `⏰` with no stated end is drawn as, in minutes. */
    defaultSlot: number;
    /** Draw all 24 hours rather than the waking-hours window. */
    allHours: boolean;
    /** Tasks can be moved on the hour grid. */
    dragSchedule?: boolean;
    onOpenDay?: (date: string) => void;
    onOpenEntry: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    onOpenSpan: (segment: SpanSegment, event?: React.MouseEvent) => void;
    /** The Study timetable, behind the hours; absent while off. */
    classes?: Map<string, CalendarClass[]> | null;
    /** Writes a move made on the grid. */
    onShift: ScheduleShift;
    onMenu?: (entry: CalendarEntry, at: MouseEvent) => void;
    /** The tasks with no day, offered for an empty hour. */
    undated: Task[];
    prayers?: Map<string, PrayerLine[]> | null;
    frames?: Map<string, FrameBlock[]> | null;
    zoom?: number;
    onZoom?: (delta: number) => void;
    /** Tasks closed a moment ago: struck where they stand. */
    closing: ReadonlySet<string>;
    /** Minutes of a day that are spoken for. */
    minutesOf: (date: string) => number;
    /** What stands over the hours instead of the heads and the all-day band. */
    top?: ReactNode;
    /** Today's free stretches, said on the grid. */
    free?: { date: string; windows: Array<{ start: number; end: number }> };
    /** Set where a free stretch is a thing to press rather than a word. */
    onFree?: (window: { start: number; end: number }) => void;
    /** A new task written at a stretch of the grid. */
    onCreate: (slot: GridSlot, text: string, ranged: boolean) => void;
}

/**
 * A week (or a day), in three bands: day headers, everything all-day, then the
 * hours.
 *
 * The split is the point of this view. A task that states an hour goes on the
 * grid at that hour, where its distance from the task above it means something;
 * everything else — the 🛫→📅 bars, tasks due "on Thursday", the ones captured
 * in a daily note — goes in the band above, because pinning them to a row would
 * invent a time nobody chose. The band scrolls on its own and is capped, so a
 * day with twelve undated tasks can't push the hours off the screen.
 *
 * All three bands are separate grids over the same columns rather than seven
 * self-contained columns, because a ribbon has to cross them and the hours have
 * to line up across all of them.
 */
export const WeekGrid: FC<WeekGridProps> = ({
    t,
    today,
    days,
    calendar,
    focus,
    defaultSlot,
    allHours,
    dragSchedule = false,
    onOpenDay,
    onOpenEntry,
    onOpenSpan,
    classes,
    onShift,
    onMenu,
    undated,
    onCreate,
    prayers,
    frames,
    zoom,
    onZoom,
    closing,
    minutesOf,
    top,
    free,
    onFree,
}) => {
    const locale = intlLocale(t.locale);
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    const { segments, lanes } = layoutSpans(calendar.spans, days);
    // Over all three bands: a task's all-day chip and its block on the hours
    // are the same task, and light together.
    const spotlight = useSpotlight<HTMLDivElement>();

    const split = useMemo(() => {
        const timed = new Map<string, CalendarEntry[]>();
        const allDay = new Map<string, CalendarEntry[]>();
        for (const date of days) {
            const parts = splitTimed(calendar.byDate.get(date) ?? []);
            timed.set(date, parts.timed);
            allDay.set(date, parts.allDay);
        }
        return { timed, allDay };
    }, [days, calendar]);

    const slotAt = useRef<SlotAt | null>(null);
    // A day's band opened past its first lines; one at a time.
    const [bandOpen, setBandOpen] = useState('');
    const drag = useScheduleDrag({
        enabled: dragSchedule,
        t,
        defaultSlot,
        slotAt,
        allDayByDate: split.allDay,
        onShift,
        undated,
        onCreate,
    });

    const columns = {
        ['--tcal-days' as string]: days.length,
    } as React.CSSProperties;

    return (
        <div className={`zenith-tcal__week${drag?.ghost ? ' is-scheduling' : ''}`} {...spotlight}>
            {top ?? (
                <>
                    <div className="zenith-tcal__week-heads" style={columns}>
                        <span aria-hidden="true" />
                        {days.map((date) => {
                            const minutes = minutesOf(date);
                            const number = Number(date.slice(8, 10));
                            return (
                                <div
                                    className={`zenith-tcal__week-head ${date === today ? 'is-today' : ''}`}
                                    key={date}
                                >
                                    {onOpenDay ? (
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--word zenith-tcal__paper-num"
                                            onClick={() => onOpenDay(date)}
                                            title={t('calendar.openDailyNote')}
                                        >
                                            {number}
                                        </button>
                                    ) : (
                                        <span className="zenith-tcal__paper-num">{number}</span>
                                    )}
                                    <span className="zenith-tcal__paper-weekday">
                                        {capital(weekday.format(isoToDate(date)), locale)}
                                    </span>
                                    {minutes > 0 && (
                                        <span className="zenith-tcal__load">
                                            {hoursShort(minutes, t)}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    <div
                        className="zenith-tcal__band"
                        style={{
                            ...columns,
                            // A lane per run, then one row for the lists.
                            // `repeat()` rejects a count of zero, so a week with no runs
                            // states the one row alone.
                            gridTemplateRows:
                                lanes > 0 ? `repeat(${lanes}, var(--tcal-lane-h)) auto` : 'auto',
                        }}
                    >
                        <span className="zenith-tcal__band-label">{t('calendar.allDay')}</span>

                        {segments.map((segment) => (
                            <SpanRibbon
                                key={segment.span.key}
                                segment={segment}
                                dim={focus !== null && focus !== 'process'}
                                columnOffset={DAY_COLUMN_OFFSET}
                                rowOffset={1}
                                onOpen={onOpenSpan}
                            />
                        ))}

                        {days.map((date, i) => {
                            // What is late comes after the day's own, not over it.
                            const { open, done } = readingOrder(split.allDay.get(date) ?? []);
                            const list = [
                                ...open.filter((e) => e.kind !== 'overdue'),
                                ...open.filter((e) => e.kind === 'overdue'),
                            ];
                            const all = bandOpen === date;
                            const shown =
                                all || list.length <= BAND_ROWS + 1
                                    ? list
                                    : list.slice(0, BAND_ROWS);
                            const hidden = list.length - shown.length;
                            return (
                                <div
                                    className={`zenith-tcal__band-stack ${date === today ? 'is-today' : ''}`}
                                    key={`band-${date}`}
                                    style={{
                                        gridColumn: DAY_COLUMN_OFFSET + i,
                                        gridRow: lanes + 1,
                                    }}
                                >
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
                                                drag && canPlace(entry.task, date)
                                                    ? (e) => drag.startChip(e, entry, date)
                                                    : undefined
                                            }
                                            swallowClick={drag?.swallowClick}
                                        />
                                    ))}
                                    {(hidden > 0 || all) && (
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--word zenith-tcal__band-more"
                                            aria-expanded={all}
                                            onClick={() => setBandOpen(all ? '' : date)}
                                        >
                                            {all
                                                ? t('calendar.undated.fewer')
                                                : t('calendar.more', { count: hidden })}
                                        </button>
                                    )}
                                    {done.length > 0 && (
                                        <span className="zenith-tcal__band-done">
                                            {t.plural('calendar.year.done', done.length)}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            <TimeGrid
                t={t}
                days={days}
                today={today}
                timedByDate={split.timed}
                focus={focus}
                defaultSlot={defaultSlot}
                allHours={allHours}
                onOpenEntry={onOpenEntry}
                drag={drag}
                slotAtRef={slotAt}
                classes={classes}
                prayers={prayers}
                frames={frames}
                zoom={zoom}
                onZoom={onZoom}
                onMenu={onMenu}
                closing={closing}
                free={free}
                onFree={onFree}
            />
        </div>
    );
};
