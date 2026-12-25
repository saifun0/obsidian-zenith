import React, { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Notice, Platform } from 'obsidian';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import type { JournalTracker } from '../../../core/journalConfig';
import { usableTrackers } from '../services/usableTrackers';
import type { TrackerValue } from '../../../store/journalSlice';
import { PageHead, PageHeadButton } from '../../../components/shared';
import { entriesByDate, isJournalled, journalStats } from '../services/journalStats';
import { journalTally } from '../services/journalTally';
import {
    createDailyNote,
    openDailyNote,
    setTrackerValue,
    writeToNotes,
} from '../services/journalActions';
import { addDays, addMonths, dayTitle, monthTitle } from '../services/journalDates';
import { yearAgo } from '../services/yearAgo';
import { useFeature } from '../../../core/useFeature';
import { openReviewNote } from '../services/reviewNotes';
import { JournalCalendar } from './JournalCalendar';
import { YearReview } from './YearReview';
import { DayPanel } from './DayPanel';
import { WeekStrip } from './WeekStrip';
import { HabitMonth } from './HabitMonth';
import { habitStreak } from '../services/habitMonth';

const WINDOW_DAYS = 30;
/** Narrower than this the page is a day with the month under it, not the other way round. */
const WIDE_FROM = 620;

/**
 * JournalApp — the Journal view: a month at a time, with the selected day's
 * check-in, tasks and note preview beside it.
 *
 * The page is titled with the month it shows, as the Tasks page is with the
 * day: the tab above it already says "Journal". On a phone, where the month is
 * a screen away from the day it is opened for, the page is the day: its week
 * in a strip, its marks, its note, and the month after them.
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
    const agoOn = useFeature('journal.yearAgo');
    const monthOn = useFeature('journal.habitMonth');
    const moodColorsOn = useFeature('journal.moodColors');
    const yearPixelsOn = useFeature('journal.yearPixels');
    const reviewsOn = useFeature('journal.reviews');
    const rootRef = useRef<HTMLDivElement>(null);
    const [narrow, setNarrow] = useState(Platform.isPhone);
    useEffect(() => {
        const el = rootRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(([entry]) =>
            setNarrow(entry.contentRect.width > 0 && entry.contentRect.width < WIDE_FROM)
        );
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    const ago = useMemo(
        () => (agoOn ? yearAgo(byDate, selected) : null),
        [agoOn, byDate, selected]
    );
    const [scale, setScale] = useState<'month' | 'year'>('month');
    const [pixelYear, setPixelYear] = useState(() => Number(today.slice(0, 4)));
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
    const toggleYear = () => {
        if (showYear) {
            setScale('month');
            return;
        }
        setPixelYear(Number(monthAnchor.slice(0, 4)));
        setScale('year');
    };

    /** A month back or on, or a year in the year's view. */
    const arrows = (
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
    );
    const yearButton = yearPixelsOn && (
        <button
            type="button"
            className={`zenith-btn ${narrow ? 'zenith-btn--word' : 'zenith-btn--outline zenith-btn--md'}`}
            onClick={toggleYear}
        >
            {t(showYear ? 'journal.year.month' : 'journal.year.open')}
        </button>
    );

    const year = showYear && (
        <YearReview
            year={pixelYear}
            selected={selected}
            onSelect={(date) => {
                setSelected(date);
                setMonthAnchor(date);
            }}
        />
    );
    /* The month, once. The habits' header is the calendar: a day is chosen
       there, its week opened there, its column lit through every habit. The
       calendar stays for a journal the grid has nothing to show for — switched
       off, or without trackers.

       The wrapper is the container the grid's narrow layout asks the width of. */
    const month =
        monthOn && trackers.length > 0 ? (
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
        );

    const lead = statsOn ? journalTally(stats, today, t, narrow) : undefined;
    const yearDays = entries.filter(
        (e) => e.date.startsWith(`${pixelYear}-`) && isJournalled(e)
    ).length;
    const yearLead = t.plural('journal.year.lead', yearDays);
    const title = showYear
        ? String(pixelYear)
        : narrow
          ? dayTitle(selected, locale)
          : monthTitle(monthAnchor, locale);

    return (
        <div className={`zenith-journal ${narrow ? 'is-narrow' : ''}`} ref={rootRef}>
            <PageHead
                title={title}
                lead={showYear ? yearLead : lead}
                // The month is the whole page's — the habits and the day both —
                // so it is stepped from the title. On a phone the title is the
                // day, and its strip steps it.
                beside={!narrow || showYear ? arrows : undefined}
                more={t('journal.menu')}
                menu={[
                    {
                        id: 'journal',
                        actions: [
                            {
                                id: 'today',
                                icon: 'calendar-check',
                                title: t('journal.goToday'),
                                run: goToday,
                            },
                            {
                                id: 'note',
                                icon: 'file-text',
                                title: t(entry ? 'journal.openNote' : 'journal.createNote'),
                                run: () => openDay(selected),
                            },
                            // A notice, not a panel: reading it moves nothing
                            // on the page, and it goes away by itself.
                            {
                                id: 'explain',
                                icon: 'info',
                                title: t('habits.explain'),
                                run: () => new Notice(t('habits.legend'), 12000),
                            },
                            {
                                id: 'refresh',
                                icon: 'rotate-cw',
                                title: t('common.refresh'),
                                disabled: journalLoading,
                                run: () => void refresh(),
                            },
                        ],
                    },
                ]}
                main={narrow ? undefined : yearButton}
            />
            {narrow && showYear && <div className="zenith-journal__scale">{yearButton}</div>}
            {narrow && !showYear && (
                <WeekStrip
                    selected={selected}
                    today={today}
                    weekStart={settings.journalWeekStart}
                    byDate={byDate}
                    trackers={trackers}
                    onPick={selectDate}
                />
            )}
            {showYear ? year : !narrow && month}

            <DayPanel
                date={selected}
                entry={entry}
                trackers={trackers}
                tasks={dayTasks}
                streaks={streaks}
                ago={ago}
                narrow={narrow}
                onOpen={(date = selected) => openDay(date)}
                onCreate={() => void createDailyNote(app, settings, selected)}
                onWrite={(text) => writeToNotes(app, settings, selected, text)}
                onTrackerChange={changeTracker}
                onShiftDay={(delta) => selectDate(addDays(selected, delta))}
            >
                {!showYear && (
                    <section className="zenith-jday__month">
                        <header>
                            <h2 className="zenith-jday__section-title">
                                {monthTitle(monthAnchor, locale)}
                            </h2>
                            {arrows}
                            {yearButton}
                        </header>
                        {month}
                    </section>
                )}
            </DayPanel>
        </div>
    );
};
