import React, { useCallback, useMemo, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { RotateCw, CalendarCheck, ChevronLeft, ChevronRight, Grid3x3, Info } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import type { JournalTracker } from '../../../core/journalConfig';
import { usableTrackers } from '../services/usableTrackers';
import type { TrackerValue } from '../../../store/journalSlice';
import { PageHead, PageHeadButton } from '../../../components/shared';
import { entriesByDate, journalStats } from '../services/journalStats';
import { journalTally } from '../services/journalTally';
import { setTrackerValue, openDailyNote, createDailyNote } from '../services/journalActions';
import { addDays, addMonths, monthTitle } from '../services/journalDates';
import { useFeature } from '../../../core/useFeature';
import { openReviewNote } from '../services/reviewNotes';
import { JournalCalendar } from './JournalCalendar';
import { YearPixels } from './YearPixels';
import { DayPanel } from './DayPanel';
import { CoverageStrip } from './CoverageStrip';
import { HabitMonth } from './HabitMonth';
import { habitStreak } from '../services/habitMonth';

const WINDOW_DAYS = 30;

/**
 * JournalApp — the Journal view: a month at a time, with the selected day's
 * check-in, tasks and note preview beside it.
 *
 * The page is titled with the month it shows, as the Tasks page is with the
 * day: the tab above it already says "Journal".
 */
export const JournalApp: FC = () => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const locale = intlLocale(t.locale);

    const entries = useZenithStore((s) => s.journalEntries);
    const journalLoading = useZenithStore((s) => s.journalLoading);
    const tasks = useZenithStore((s) => s.tasks);
    const settings = useZenithStore((s) => s.settings);

    const today = getTodayString();
    const [selected, setSelected] = useState(today);
    const [monthAnchor, setMonthAnchor] = useState(today);

    // Switched-off trackers keep their history but leave every surface.
    const trackers = useMemo(() => usableTrackers(settings), [settings]);
    const byDate = useMemo(() => entriesByDate(entries), [entries]);
    const entry = byDate.get(selected);
    /** The last thirty days — the line under the title, whatever month is shown. */
    const stats = useMemo(
        () => journalStats(entries, trackers, today, WINDOW_DAYS, settings.journalWeekStart),
        [entries, trackers, today, settings.journalWeekStart]
    );

    /** Each habit's run as of the open day, for the check-in. */
    const streaks = useMemo(
        () => new Map(trackers.map((tr) => [tr.id, habitStreak(byDate, tr, selected, today)])),
        [trackers, byDate, selected, today]
    );

    const statsOn = useFeature('journal.stats');
    const wordsOn = useFeature('journal.wordCount');
    const monthOn = useFeature('journal.habitMonth');
    const moodColorsOn = useFeature('journal.moodColors');
    const yearPixelsOn = useFeature('journal.yearPixels');
    const reviewsOn = useFeature('journal.reviews');
    const [scale, setScale] = useState<'month' | 'year'>('month');
    const [pixelYear, setPixelYear] = useState(() => Number(today.slice(0, 4)));
    const [pixelTrackerId, setPixelTrackerId] = useState<string | null>(null);
    const pixelTracker =
        trackers.find((tr) => tr.id === pixelTrackerId) ??
        trackers.find((tr) => tr.kind === 'scale') ??
        trackers[0];

    /** The calendar tints days by the first scale tracker — normally the mood. */
    const colorBy = useMemo(
        () => (moodColorsOn ? trackers.find((tr) => tr.kind === 'scale') : undefined),
        [trackers, moodColorsOn]
    );

    /** Days with a task due — a marker dot in the calendar. */
    const taskDays = useMemo(() => {
        const days = new Set<string>();
        for (const task of tasks) {
            if (task.dueDate && task.status !== 'done' && task.status !== 'cancelled') {
                days.add(task.dueDate);
            }
        }
        return days;
    }, [tasks]);

    /**
     * The selected day's tasks: everything due that day, plus whatever lives in
     * that day's note (captured tasks carry no due date of their own, and are
     * still very much that day's work).
     */
    const dayTasks = useMemo(() => {
        const notePath = entry?.filePath;
        const seen = new Set<string>();
        return tasks.filter((task) => {
            if (seen.has(task.id)) return false;
            const match = task.dueDate === selected || (!!notePath && task.filePath === notePath);
            if (match) seen.add(task.id);
            return match;
        });
    }, [tasks, selected, entry?.filePath]);

    /**
     * Bumped by the refresh button. The habit grid watches it and replays its
     * entrance — refreshing is someone asking to see the month again, and it
     * is the one moment you can be sure they are looking at it.
     */
    const [replay, setReplay] = useState(0);

    const refresh = useCallback(async () => {
        setReplay((n) => n + 1);
        await Promise.all([plugin.dataService.reloadJournal(), plugin.dataService.reloadTasks()]);
    }, [plugin]);

    const goToday = () => {
        setSelected(today);
        setMonthAnchor(today);
        setPixelYear(Number(today.slice(0, 4)));
    };

    const selectDate = (date: string) => {
        setSelected(date);
        // Clicking a trailing/leading cell should follow the month it belongs
        // to, otherwise the next click lands in a grid that just moved.
        if (date.slice(0, 7) !== monthAnchor.slice(0, 7)) setMonthAnchor(date);
    };

    const changeTracker = (tracker: JournalTracker, next: TrackerValue | null) =>
        void setTrackerValue(app, settings, selected, tracker.id, next);

    /**
     * Recording a day straight from the habit grid.
     *
     * Any day of the month, not just the selected one — catching up on
     * yesterday is the thing a month-wide grid exists to make possible, and it
     * writes through exactly the same call the day panel uses, into that day's
     * own note.
     */
    const setHabit = (tracker: JournalTracker, date: string, next: TrackerValue | null) =>
        void setTrackerValue(app, settings, date, tracker.id, next);

    const showYear = yearPixelsOn && scale === 'year';
    /** The title's arrows: a month at a time, or a year in the year's view. */
    const step = (delta: number) => {
        if (showYear) {
            setPixelYear((year) => year + delta);
            return;
        }
        // The day under the month goes with it, to the same date — the 31st
        // to the last day of a shorter month. Left behind, the day sheet
        // showed September under October's grid, with no column lit for it.
        const first = addMonths(`${monthAnchor.slice(0, 7)}-01`, delta);
        const length = new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0).getDate();
        const day = Math.min(Number(selected.slice(8, 10)), length);
        setMonthAnchor(first);
        setSelected(`${first.slice(0, 8)}${String(day).padStart(2, '0')}`);
    };
    const openDay = (date: string) => void openDailyNote(app, settings, date);
    const openWeek = reviewsOn
        ? (date: string) => void openReviewNote(app, settings, 'week', date)
        : undefined;

    return (
        <div className="zenith-journal">
            <div className="zenith-journal__top">
                <PageHead
                    title={showYear ? String(pixelYear) : monthTitle(monthAnchor, locale)}
                    tally={statsOn ? journalTally(stats, today, t, { words: wordsOn }) : undefined}
                    // The month is the whole page's — the habits and the
                    // day both — so it is stepped from the title, and written
                    // once. The year in pixels is the same page at another
                    // scale: its year takes the title, and the arrows step it.
                    beside={
                        <>
                            <PageHeadButton
                                icon={ChevronLeft}
                                label={t(showYear ? 'journal.year.prev' : 'clock.prevMonth')}
                                onClick={() => step(-1)}
                            />
                            <PageHeadButton
                                icon={ChevronRight}
                                label={t(showYear ? 'journal.year.next' : 'clock.nextMonth')}
                                onClick={() => step(1)}
                            />
                        </>
                    }
                    tools={[
                        {
                            id: 'today',
                            icon: CalendarCheck,
                            glyph: 'calendar-check',
                            label: t('journal.goToday'),
                            onClick: goToday,
                        },
                        ...(yearPixelsOn
                            ? [
                                  {
                                      id: 'year',
                                      icon: Grid3x3,
                                      glyph: 'grid',
                                      label: t('journal.year.open'),
                                      pressed: showYear,
                                      onClick: () => {
                                          if (showYear) {
                                              setScale('month');
                                              return;
                                          }
                                          setPixelYear(Number(monthAnchor.slice(0, 4)));
                                          setScale('year');
                                      },
                                  },
                              ]
                            : []),
                        // A notice, not a panel: reading it moves nothing on the
                        // page, and it goes away by itself once read. A toggle
                        // pushed the whole calendar down and had to be turned
                        // off again by hand.
                        {
                            id: 'explain',
                            icon: Info,
                            glyph: 'info',
                            label: t('habits.explain'),
                            onClick: () => new Notice(t('habits.legend'), 12000),
                        },
                        {
                            id: 'refresh',
                            icon: RotateCw,
                            glyph: 'rotate-cw',
                            label: t('common.refresh'),
                            onClick: () => void refresh(),
                            disabled: journalLoading,
                        },
                    ]}
                />
                {/* Where the tally's days fall, oldest on the left: the line
                    under the head, drawn out of the thirty days themselves. */}
                {statsOn && <CoverageStrip stats={stats} today={today} height={3} />}
            </div>

            {/* The month, once. It used to be drawn twice — the habit grid,
                then a calendar under it answering the same "which days" — and
                the day you open the journal to record sat under both, two
                screens down on a phone. The grid's header is the calendar now:
                a day is chosen there, its week opened there, its column lit
                through every habit. The calendar stays for a journal the grid
                has nothing to show for — switched off, or without trackers.

                The wrapper is the container the grid's narrow layout asks the
                width of. */}
            {showYear ? (
                <YearPixels
                    year={pixelYear}
                    byDate={byDate}
                    trackers={trackers}
                    tracker={pixelTracker}
                    selected={selected}
                    today={today}
                    onSelect={(date) => {
                        setSelected(date);
                        setMonthAnchor(date);
                    }}
                    onTracker={setPixelTrackerId}
                />
            ) : monthOn && trackers.length > 0 ? (
                <div className="zenith-jstats">
                    <HabitMonth
                        byDate={byDate}
                        trackers={trackers}
                        anchor={monthAnchor}
                        today={today}
                        animate={settings.uiAnimations}
                        replay={replay}
                        onSetValue={setHabit}
                        selected={selected}
                        onSelectDay={selectDate}
                        onOpenDay={openDay}
                        onWeek={openWeek}
                        taskDays={taskDays}
                    />
                </div>
            ) : (
                <JournalCalendar
                    monthAnchor={monthAnchor}
                    selected={selected}
                    today={today}
                    byDate={byDate}
                    weekStart={settings.journalWeekStart}
                    colorBy={colorBy}
                    trackers={trackers}
                    taskDays={taskDays}
                    onSelect={selectDate}
                    onOpen={openDay}
                    onWeek={openWeek}
                />
            )}

            <DayPanel
                date={selected}
                today={today}
                entry={entry}
                trackers={trackers}
                tasks={dayTasks}
                streaks={streaks}
                onOpen={() => void openDailyNote(app, settings, selected)}
                onCreate={() => void createDailyNote(app, settings, selected)}
                onTrackerChange={changeTracker}
                onShiftDay={(delta) => selectDate(addDays(selected, delta))}
            />
        </div>
    );
};
