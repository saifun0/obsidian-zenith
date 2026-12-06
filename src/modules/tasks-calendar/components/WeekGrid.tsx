import React, { useMemo, useRef, type FC, useState } from 'react';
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
    const [lateOpen, setLateOpen] = useState(false);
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
            <div className="zenith-tcal__week-heads" style={columns}>
                <span className="zenith-tcal__gutter-head" aria-hidden="true" />
                {days.map((date) => (
                    <div
                        className={`zenith-tcal__week-head ${date === today ? 'is-today' : ''}`}
                        key={date}
                    >
                        <span className="zenith-tcal__col-weekday">
                            {weekday.format(isoToDate(date))}
                        </span>
                        {onOpenDay ? (
                            <button
                                className="zenith-tcal__daynum"
                                onClick={() => onOpenDay(date)}
                                title={t('calendar.openDailyNote')}
                            >
                                {Number(date.slice(8, 10))}
                            </button>
                        ) : (
                            <span className="zenith-tcal__daynum">{Number(date.slice(8, 10))}</span>
                        )}
                    </div>
                ))}
            </div>

            <div
                className="zenith-tcal__band"
                style={{
                    ...columns,
                    // A lane per ribbon, then one row for the chip stacks.
                    // `repeat()` rejects a count of zero, so a week with no bars
                    // states the chip row alone.
                    gridTemplateRows:
                        lanes > 0 ? `repeat(${lanes}, var(--tcal-lane-h)) auto` : 'auto',
                }}
            >
                <span className="zenith-tcal__band-label">{t('calendar.allDay')}</span>

                {segments.map((segment) => (
                    <SpanRibbon
                        key={segment.span.key}
                        segment={segment}
                        t={t}
                        dim={focus !== null && focus !== 'process'}
                        columnOffset={DAY_COLUMN_OFFSET}
                        rowOffset={1}
                        onOpen={onOpenSpan}
                    />
                ))}

                {days.map((date, i) => (
                    <div
                        className={`zenith-tcal__band-stack ${date === today ? 'is-today' : ''}`}
                        key={`band-${date}`}
                        style={{ gridColumn: DAY_COLUMN_OFFSET + i, gridRow: lanes + 1 }}
                    >
                        {(() => {
                            const all = split.allDay.get(date) ?? [];
                            const late = all.filter((e) => e.kind === 'overdue');
                            // Two or more overdue fold into a line of their own,
                            // so the day's own tasks are not under them.
                            const fold = late.length >= 2 && !lateOpen;
                            return (
                                <>
                                    {late.length >= 2 && (
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--word zenith-tcal__band-late"
                                            aria-expanded={lateOpen}
                                            onClick={() => setLateOpen((v) => !v)}
                                        >
                                            {lateOpen ? '▾' : '▸'}{' '}
                                            {t('calendar.widget.overdue', { count: late.length })}
                                        </button>
                                    )}
                                    {(fold ? all.filter((e) => e.kind !== 'overdue') : all).map(
                                        (entry) => (
                                            <TaskChip
                                                key={entry.key}
                                                entry={entry}
                                                t={t}
                                                compact={days.length > 1}
                                                dim={focus !== null && entry.kind !== focus}
                                                onOpen={onOpenEntry}
                                                onMenu={onMenu}
                                                onPointerDown={
                                                    drag && canPlace(entry.task, date)
                                                        ? (e) => drag.startChip(e, entry, date)
                                                        : undefined
                                                }
                                                swallowClick={drag?.swallowClick}
                                            />
                                        )
                                    )}
                                </>
                            );
                        })()}
                    </div>
                ))}
            </div>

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
            />
        </div>
    );
};
