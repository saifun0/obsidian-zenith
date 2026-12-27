import React, {
    createElement,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type FC,
} from 'react';
import { Notice, Platform } from 'obsidian';
import { rollFigures } from '../../../components/shared/Rolling';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { openFileAtLine } from '../../../core/openInVault';
import { openDialog } from '../../../core/openDialog';
import type { TaskStatus } from '../../../core/constants';
import { undoNotice } from '../../../core/undoNotice';
import type { Task } from '../../../store/taskSlice';
import {
    addDays,
    addMonths,
    isoToDate,
    isoWeek,
    monthGrid,
    monthTitle,
    sameMonth,
    weekGrid,
} from '../../../core/calendarDates';
import { buildDateMatcher, relativeNotePath } from '../../journal/services/journalDates';
import { openDailyNote } from '../../journal/services/journalActions';
import { TaskWriter } from '../../tasks/services/taskWriter';
import type { TaskPatch } from '../../tasks/services/taskFormat';
import { resolveTaskTarget } from '../../tasks/services/taskTarget';
import { quickParse } from '../../tasks/services/quickParse';
import { draftOf } from '../../tasks/components/TaskQuickLine';
import { TaskEditorModal } from '../../tasks/components/TaskEditorModal';
import { listedTasks } from '../../tasks/services/goalTree';
import { plainTitle } from '../../tasks/services/titleLinks';
import { useCalendarClasses } from '../../study/calendarClasses';
import {
    buildCalendar,
    countEntries,
    overdueEntries,
    spansOn,
    type CalendarEntry,
    type CalendarSpan,
    type EntryKind,
    type SpanSegment,
} from '../services/calendarTasks';
import {
    clearTimePatch,
    moveEntryPatch,
    moveSpanPatch,
    moveTargets,
    unsetEntryPatch,
} from '../services/calendarMove';
import { showEntryMenu } from './entryMenu';
import { formatMinutes } from '../services/calendarTime';
import { dayLoad, undatedTasks } from '../services/calendarPlan';
import { withPicked, withRecurrences } from '../services/calendarGhosts';
import { isFiltering, parseSearch } from '../../tasks/services/taskSearch';
import { queryTasks } from '../../tasks/services/taskFilter';
import { SearchField } from '../../../components/ui/fields';
import { CalendarKeysModal } from './keysModal';
import { useCalendarPrayers } from './useCalendarPrayers';
import { framesOn } from '../services/calendarFrames';
import { FramesDialog } from './FramesDialog';
import { SlotModal } from './useScheduleDrag';
import {
    DAY_FROM,
    DAY_TO,
    busyOf,
    freeWindows,
    replanTail,
    type Stretch,
} from '../services/calendarDay';
import { capital, dayParts, hoursWords, isClosed, rangeTitle } from '../services/calendarWords';
import { slotChange } from '../services/calendarDrag';
import { useNow } from '../../../core/useNow';
import { formatDuration } from '../../tasks/services/taskFormat';
import { CalendarHead, type CalendarToggle, type CalendarViewMode } from './CalendarHead';
import { MonthGrid } from './MonthGrid';
import { WeekGrid } from './WeekGrid';
import { AgendaList } from './AgendaList';
import { PaperWeek } from './PaperWeek';
import { YearGrid } from './YearGrid';
import { RitualModal } from '../../journal/RitualModal';
import { ritualFor } from '../../journal/services/rituals';
import { DaySheet } from './DaySheet';
import { DayLoose } from './DayLoose';
import { DayStrip } from './DayStrip';
import { type DayAdd, type EntryMenuOpener } from './EntryRow';
import { useClosing } from './useClosing';
import { useMonthDrag } from './useMonthDrag';
import { useFeature } from '../../../core/useFeature';

const MODES: CalendarViewMode[] = ['year', 'month', 'week', 'day', 'list'];

/**
 * The views that are switched on. The month is always there: it is the
 * calendar, not a feature of it; and so is the year, which is twelve of them.
 */
export function calendarModes(timeViews: boolean, agenda: boolean): CalendarViewMode[] {
    return MODES.filter((m) => (m !== 'week' && m !== 'day') || timeViews).filter(
        (m) => m !== 'list' || agenda
    );
}

/**
 * Validate the persisted view mode — it comes back from `data.json`, and may
 * name a view that has been switched off since.
 */
function toMode(raw: string, allowed: readonly CalendarViewMode[]): CalendarViewMode {
    return (allowed as string[]).includes(raw) ? (raw as CalendarViewMode) : 'month';
}

/**
 * How the month page is laid out, by how wide the view actually is — a phone
 * is narrow, and so is this view docked in a desktop sidebar.
 *
 * - `side`: the month fills the height, the day's sheet stands beside it.
 * - `stack`: the month at its own height, the sheet under it.
 * - `dots`: seven columns of numbers and dots, the sheet under them. Seven
 *   columns of chips are forty pixels wide here, which is the first letter of
 *   every task; three columns, which this used to switch to, were not a week.
 */
type Layout = 'side' | 'stack' | 'dots';
const SIDE_FROM = 980;
const CHIPS_FROM = 620;

/** What the keyboard is typing into, which the calendar's keys leave alone. */
const isTyping = (el: EventTarget | null) =>
    el instanceof HTMLElement &&
    (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function layoutFor(width: number): Layout {
    if (width >= SIDE_FROM) return 'side';
    return width >= CHIPS_FROM ? 'stack' : 'dots';
}

/**
 * The Tasks Calendar.
 *
 * Tasks are read from the same store the Tasks module uses, so anything Zenith
 * already parses — the tasks folder plus, with the journal on, your daily notes
 * — shows up here without a second source of truth. What the calendar adds is
 * *placement*: the same task appears on the day it starts, the days it runs,
 * and the day it's due, because that's the question a calendar answers.
 *
 * One day is always the one being looked at. It is what the arrows move, what
 * the week and the day views open on, and in the month it is the selected cell
 * whose sheet stands beside the grid — every task on it, a line to add one, and
 * the overdue to bring forward to it.
 */
export const TasksCalendarApp: FC = () => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const locale = intlLocale(t.locale);

    const stored = useZenithStore((s) => s.tasks);
    const settings = useZenithStore((s) => s.settings);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const setTaskStatus = useZenithStore((s) => s.setTaskStatus);
    const setTasks = useZenithStore((s) => s.setTasks);
    const journalOn = useZenithStore((s) => s.loadedModuleIds).includes('journal');

    const timeViewsOn = useFeature('calendar.timeViews');
    const agendaOn = useFeature('calendar.agenda');
    const spanFeature = useFeature('calendar.spans');
    const dailyNotesOn = useFeature('calendar.dailyNotes');
    const allHoursOn = useFeature('calendar.allHours');
    const dragScheduleOn = useFeature('calendar.dragSchedule');
    const classesOn = useFeature('calendar.classes');
    const prayersOn = useFeature('calendar.prayers');
    const ritualsOn = useFeature('journal.rituals');
    const naturalOn = useFeature('tasks.naturalInput');
    const goalsOn = useFeature('tasks.goals');
    const modes = useMemo(() => calendarModes(timeViewsOn, agendaOn), [timeViewsOn, agendaOn]);

    // What the toolbar's switches are stored as, and what is drawn: a switch
    // whose feature is off counts as off, and keeps its stored value for when
    // the feature comes back.
    const saved = settings.calendarView;
    const view = {
        ...saved,
        spanDays: spanFeature && saved.spanDays,
        showDailyNotes: dailyNotesOn && saved.showDailyNotes,
        allHours: allHoursOn && saved.allHours,
    };
    const mode = toMode(saved.view, modes);
    const weekStart = settings.journalWeekStart;

    /**
     * How wide the view is, as a layout. Only the answer is state — dragging a
     * window edge fires this continuously, and a re-render per pixel of a grid
     * this size is felt.
     */
    const rootRef = useRef<HTMLDivElement>(null);
    const [layout, setLayout] = useState<Layout>(Platform.isPhone ? 'dots' : 'side');
    useEffect(() => {
        const el = rootRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver((entries) =>
            setLayout(layoutFor(entries[0].contentRect.width))
        );
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const today = getTodayString();

    // What the Tasks page lists, so the two agree: the goals' dated steps and
    // this week's habits are tasks for a day like any other; the goals
    // themselves are not.
    const goalTag = settings.tasksGoalTag;
    const tasks = useMemo(
        () => (goalsOn ? listedTasks(stored, goalTag, { today, weekStart }) : stored),
        [goalsOn, stored, goalTag, today, weekStart]
    );
    const [selected, setSelected] = useState(today);
    const askedDay = useZenithStore((s) => s.calendarDay);
    const setAskedDay = useZenithStore((s) => s.setCalendarDay);
    useEffect(() => {
        if (!askedDay) return;
        setSelected(askedDay);
        setAskedDay(null);
    }, [askedDay, setAskedDay]);
    const [focus, setFocus] = useState<EntryKind | null>(null);
    /** Tasks waiting for the day they go to, picked next on the month. */
    const [picking, setPicking] = useState<CalendarEntry[] | null>(null);
    /** Tasks picked to be done something to together, by id. */
    const [picked, setPicked] = useState<ReadonlyMap<string, CalendarEntry>>(new Map());
    /** The lens: words, `#tags` and `!priority` that narrow what is drawn. */
    const [lens, setLens] = useState('');
    const [lensOpen, setLensOpen] = useState(false);
    const query = useMemo(() => parseSearch(lens), [lens]);
    const lensOn = isFiltering(query);
    // What the lens lets through — hidden, not dimmed: a calendar of a
    // hundred tasks with one lit is still a hundred tasks to read past.
    const { held, hold, release, asPlaced } = useClosing();
    const closingIds = useMemo(() => new Set(held.keys()), [held]);
    const placed = useMemo(() => asPlaced(tasks), [asPlaced, tasks]);
    const seen = useMemo(
        () =>
            lensOn
                ? queryTasks(placed, {
                      tab: 'all',
                      priority: query.priority ?? 'all',
                      minPriority: query.minPriority,
                      tag: '',
                      tags: query.tags,
                      search: query.text,
                      sort: 'manual',
                      due: query.due,
                      today,
                  })
                : placed,
        [lensOn, placed, query, today]
    );
    const addRef = useRef<HTMLInputElement>(null);
    const sheetRef = useRef<HTMLDivElement>(null);

    /**
     * Recover a daily note's date from its path. Only wired up while the journal
     * module is active: without it there's no daily-note folder to speak of, and
     * every note in the vault would be a candidate.
     */
    const dailyNoteDate = useMemo(() => {
        if (!journalOn) return undefined;
        const match = buildDateMatcher(settings.journalDateFormat);
        return (path: string): string | null => {
            const relative = relativeNotePath(path, settings.journalFolderPath);
            return relative ? match(relative) : null;
        };
    }, [journalOn, settings.journalDateFormat, settings.journalFolderPath]);

    // The month keeps an overdue task on the day it was due — that is where it
    // can be dragged from — and lists them all in the sheet. The week and the
    // agenda have no such list, so there they stand on today.
    const pinOverdue = mode !== 'month' && mode !== 'year';
    const zoom = saved.zoom ?? 0;
    const zoomBy = (delta: number) => {
        const next = Math.max(0, Math.min(2, zoom + delta));
        if (next !== zoom) updateSettings({ calendarView: { ...saved, zoom: next } });
    };
    const calendar = useMemo(
        () =>
            buildCalendar(seen, {
                today,
                spanDays: view.spanDays,
                showDailyNotes: view.showDailyNotes,
                hideDone: view.hideDone,
                dailyNoteDate,
                pinOverdue,
            }),
        [seen, today, view.spanDays, view.showDailyNotes, view.hideDone, dailyNoteDate, pinOverdue]
    );
    const overdue = useMemo(() => overdueEntries(calendar), [calendar]);

    // The tasks with no day, as rows the sheet can give the selected day to.
    // A daily note's task is on its note's day already, while those are shown.
    const undatedList = useMemo(
        () =>
            undatedTasks(
                seen,
                view.showDailyNotes && dailyNoteDate
                    ? (task) => dailyNoteDate(task.filePath) !== null
                    : undefined
            ),
        [seen, view.showDailyNotes, dailyNoteDate]
    );
    const undated = useMemo(
        () =>
            undatedList.map((task): CalendarEntry => ({
                key: `undated:${task.id}`,
                task,
                kind: 'due',
                picked: picked.has(task.id) || undefined,
            })),
        [undatedList, picked]
    );

    // The projects' deadlines, as the calendar's milestones.
    const projectsOn = useZenithStore((s) => s.loadedModuleIds).includes('projects');
    const projects = useZenithStore((s) => s.projects);
    const milestones = useMemo(() => {
        const out = new Map<string, string[]>();
        if (!projectsOn) return out;
        for (const p of projects) {
            if (!p.targetDate || p.status === 'completed' || p.status === 'archived') continue;
            const list = out.get(p.targetDate);
            if (list) list.push(p.title);
            else out.set(p.targetDate, [p.title]);
        }
        return out;
    }, [projectsOn, projects]);

    const monthStart = `${selected.slice(0, 7)}-01`;

    // A phone: the month in dots, folded to its week on request, and the
    // week as the three days from the selected one — seven columns there are
    // forty pixels each, which holds no hour and no word.
    const narrow = layout === 'dots';
    const folded = narrow && !!saved.folded;
    // The week is a diary's spread unless asked for by the hour.
    const weekHours = !!saved.weekHours;
    const paper = mode === 'week' && !weekHours;
    // The hour grid's width: a phone has room for three days.
    const span = narrow ? 3 : (saved.span ?? 7);
    const threeDays = mode === 'week' && weekHours && span === 3;
    const workWeek = mode === 'week' && weekHours && span === 5;
    const weekSpan = threeDays ? 3 : 7;

    // Which dates the current view counts: the week, the day, or the month the
    // title names — never the neighbouring months' days its first and last
    // weeks carry.
    const days = useMemo(() => {
        if (mode === 'day') return [selected];
        if (mode === 'week')
            return threeDays
                ? Array.from({ length: 3 }, (_, i) => addDays(selected, i))
                : weekGrid(selected, weekStart).filter(
                      (date) => !workWeek || isoToDate(date).getDay() % 6 !== 0
                  );
        if (mode === 'year') {
            // Every day of the year, for the counts under the title.
            const first = `${selected.slice(0, 4)}-01-01`;
            const out: string[] = [];
            for (let d = first; d.slice(0, 4) === first.slice(0, 4); d = addDays(d, 1)) out.push(d);
            return out;
        }
        if (mode === 'list') {
            // What is ahead: from today to the end of the next month.
            const end = addMonths(`${today.slice(0, 7)}-01`, 2);
            const out: string[] = [];
            for (let d = today; d < end; d = addDays(d, 1)) out.push(d);
            return out;
        }
        return monthGrid(monthStart, weekStart).filter((date) => sameMonth(date, monthStart));
    }, [mode, selected, weekStart, monthStart, threeDays, workWeek, today]);

    // What is drawn: the calendar, the repeats still to come on the days in
    // view, and what is picked. The counts are the real calendar's.
    const ghostDays = useMemo(
        () => (mode === 'month' ? monthGrid(monthStart, weekStart) : days),
        [mode, monthStart, weekStart, days]
    );
    const pickedIds = useMemo(() => new Set(picked.keys()), [picked]);
    const shown = useMemo(
        () => withPicked(withRecurrences(calendar, seen, ghostDays, today), pickedIds),
        [calendar, seen, ghostDays, today, pickedIds]
    );

    // A class holds its hours wherever the hours of a day are drawn or counted:
    // the grid, the thread under a date, the agenda.
    const classes = useCalendarClasses(
        ghostDays,
        classesOn && mode !== 'year' && !(mode === 'week' && !weekHours)
    );

    // The prayers: lines on the hour grid, and what "after asr" in the add
    // line is read against wherever it is typed.
    const hourView = (mode === 'week' && weekHours) || mode === 'day';
    const noDays = useMemo<string[]>(() => [], []);
    const { lines: prayerLines, timesOn } = useCalendarPrayers(hourView ? days : noDays, prayersOn);

    const frameList = settings.calendarFrames;
    const frames = useMemo(
        () => (hourView && frameList?.length ? framesOn(frameList, days) : null),
        [hourView, frameList, days]
    );

    const counts = useMemo(() => countEntries(calendar, days), [calendar, days]);
    const projectByTitle = useMemo(() => new Map(projects.map((p) => [p.title, p])), [projects]);

    const dayMonth = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' });
    const title =
        mode === 'year'
            ? selected.slice(0, 4)
            : mode === 'day'
              ? dayMonth.format(isoToDate(selected))
              : mode === 'week'
                ? rangeTitle(days[0], days[days.length - 1], locale)
                : mode === 'list'
                  ? t('calendar.view.list')
                  : monthTitle(monthStart, locale);

    // The arrows move by whatever the view is a view *of*, and the day goes
    // with them: a month on, the same date of the next month.
    const step = (delta: number) =>
        setSelected((current) => {
            if (mode === 'day') return addDays(current, delta);
            if (mode === 'year') return addMonths(current, delta * 12);
            if (mode === 'week') return addDays(current, delta * weekSpan);
            if (folded) return addDays(current, delta * 7);
            return addMonths(current, delta);
        });

    const goToday = useCallback(() => setSelected(today), [today]);

    const changeMode = (next: CalendarViewMode) =>
        updateSettings({ calendarView: { ...saved, view: next } });

    const toggle = (key: CalendarToggle) =>
        updateSettings({ calendarView: { ...saved, [key]: !view[key] } });

    const reload = useCallback(() => void plugin.dataService.reloadTasks(), [plugin]);

    /** The task's sheet — or, with Ctrl or Cmd held, its line in the note. */
    const openTask = useCallback(
        (task: Task, event?: React.MouseEvent) => {
            if (event && (event.ctrlKey || event.metaKey)) {
                void openFileAtLine(app, task.filePath, task.lineNumber - 1);
                return;
            }
            openDialog(plugin, (close) =>
                createElement(TaskEditorModal, { editTask: task, onClose: close, onSaved: reload })
            );
        },
        [app, plugin, reload]
    );

    /** Pick a task to do something to with others, or put it back. */
    const togglePick = useCallback((entry: CalendarEntry) => {
        if (entry.ghost) return;
        setPicked((cur) => {
            const next = new Map(cur);
            if (next.has(entry.task.id)) next.delete(entry.task.id);
            else next.set(entry.task.id, entry);
            return next;
        });
    }, []);

    // With Shift held a click picks; once anything is picked, every click
    // does — a phone has no Shift.
    const openEntry = useCallback(
        (entry: CalendarEntry, event?: React.MouseEvent) => {
            if (!entry.ghost && (event?.shiftKey || picked.size > 0)) {
                togglePick(entry);
                return;
            }
            openTask(entry.task, event);
        },
        [openTask, picked.size, togglePick]
    );
    const openSpan = useCallback(
        (segment: SpanSegment, event?: React.MouseEvent) => openTask(segment.span.task, event),
        [openTask]
    );

    // The feature, not only the module: with daily notes switched off in the
    // calendar, a click on a date still made one.
    const openDay =
        journalOn && dailyNotesOn
            ? (date: string) => void openDailyNote(app, settings, date)
            : undefined;

    /** Optimistic status change, rolled back if the write fails. */
    const changeStatus = async (entry: CalendarEntry, status: TaskStatus) => {
        // A repeat still to come is written nowhere: there is nothing to tick.
        if (entry.ghost) return;
        const { task } = entry;
        const was = release(task.id);
        const closes = status === 'done' || status === 'cancelled';
        // Taken back in the moment it waits: to what it was, not to "to do".
        if (was && !closes) status = was.status;
        const previous = useZenithStore.getState().tasks.find((x) => x.id === task.id)?.status;
        if (previous === undefined || previous === status) return;
        // A repeating task writes its next line over its own, so there is
        // nothing of it left to wait.
        if (closes && !task.recurrence && task.status !== status) hold(task);
        setTaskStatus(task.id, status);
        try {
            const ok = await new TaskWriter(app).setStatusInFile(
                task.filePath,
                task.lineNumber,
                status,
                task.title
            );
            if (!ok) {
                release(task.id);
                setTaskStatus(task.id, previous);
                new Notice(t('calendar.error.status'));
            } else if (status === 'done' && task.recurrence) {
                // A recurring task rewrites itself on completion — re-read it so
                // the next occurrence lands on the calendar straight away.
                reload();
            }
        } catch (err) {
            console.error('Zenith: failed to update the task:', err);
            release(task.id);
            setTaskStatus(task.id, previous);
            new Notice(t('calendar.error.status'));
        }
    };

    /**
     * Rewrite some of a task's dates, drawn at once and written after.
     *
     * The store is changed first so the chip lands where it was dropped rather
     * than jumping back until the note is re-read; a write that fails puts the
     * whole list back. A notice says where it went and offers it back.
     */
    const shiftDates = async (
        moves: Array<{ task: Task; patch: TaskPatch; undo: TaskPatch }>,
        message: string
    ) => {
        if (moves.length === 0) return;
        const before = useZenithStore.getState().tasks;
        const byId = new Map(moves.map((m) => [m.task.id, m.patch]));
        setTasks(
            before.map((task) =>
                byId.has(task.id) ? { ...task, ...asTask(byId.get(task.id)!) } : task
            )
        );

        const writer = new TaskWriter(app);
        const write = async (which: 'patch' | 'undo') => {
            let ok = true;
            for (const m of moves) {
                ok =
                    (await writer.updateTaskInFile(
                        m.task.filePath,
                        m.task.lineNumber,
                        m[which],
                        m.task.title
                    )) && ok;
            }
            return ok;
        };

        try {
            if (!(await write('patch'))) {
                setTasks(before);
                new Notice(t('calendar.error.move'));
                reload();
                return;
            }
        } catch (err) {
            console.error('Zenith: failed to move the task:', err);
            setTasks(before);
            new Notice(t('calendar.error.move'));
            return;
        }
        reload();

        undoNotice(message, () => {
            void write('undo').then((ok) => {
                if (!ok) new Notice(t('tasks.undo.failed'));
                reload();
            });
        });
    };

    const shortDay = (iso: string) =>
        new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(isoToDate(iso));

    /** Several tasks to one day, as one move with one way back. */
    const moveMany = (entries: CalendarEntry[], to: string) => {
        const moves = entries.flatMap((entry) => {
            const change = moveEntryPatch(entry, to);
            return change ? [{ task: entry.task, ...change }] : [];
        });
        void shiftDates(moves, t.plural('calendar.movedMany', moves.length, { day: shortDay(to) }));
    };

    const moveEntry = (entry: CalendarEntry, to: string) => {
        const change = moveEntryPatch(entry, to);
        if (!change) return;
        void shiftDates(
            [{ task: entry.task, ...change }],
            t('calendar.moved', { day: shortDay(to) })
        );
    };

    const moveSpan = (span: CalendarSpan, days: number) => {
        const change = moveSpanPatch(span, days);
        if (!change) return;
        void shiftDates(
            [{ task: span.task, ...change }],
            t('calendar.moved', { day: shortDay(addDays(span.from, days)) })
        );
    };

    const bring = (entries: CalendarEntry[], to: string = selected) =>
        void shiftDates(
            entries.map((entry) => ({
                task: entry.task,
                patch: { dueDate: to },
                undo: { dueDate: entry.task.dueDate ?? null },
            })),
            t.plural('calendar.brought', entries.length, { day: shortDay(to) })
        );

    const drag = useMonthDrag({
        enabled: (mode === 'month' || paper) && !narrow,
        onMoveEntry: moveEntry,
        onMoveSpan: moveSpan,
    });

    /**
     * A task for the selected day, from the sheet's line. The day is this one
     * unless the words name another; "15:00" alone gives the hour and keeps the
     * day. Asked for the full sheet, the words go there instead.
     */
    const parseLine = (text: string) =>
        naturalOn && text.trim() ? quickParse(text, today, undefined, weekStart, timesOn) : null;

    /** The day, the hour and the length the words would give, as a short line. */
    const readLine = (text: string, on: string = selected): string => {
        const parsed = parseLine(text);
        if (!parsed || parsed.pieces.length === 0) return '';
        const day = parsed.dueDate && !parsed.impliedDate ? parsed.dueDate : on;
        const parts: string[] = [];
        if (day !== on)
            parts.push(
                new Intl.DateTimeFormat(locale, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                }).format(isoToDate(day))
            );
        if (parsed.dueTime)
            parts.push(
                parsed.dueEndTime ? `${parsed.dueTime}–${parsed.dueEndTime}` : parsed.dueTime
            );
        else if (parsed.durationMinutes) parts.push(`⏲ ${formatDuration(parsed.durationMinutes)}`);
        if (parsed.recurrence) parts.push('↻');
        if (parsed.priority === 'urgent') parts.push('!!');
        else if (parsed.priority === 'high') parts.push('!');
        return parts.join(' · ');
    };

    const addOnDay = async (
        { text, expand, literal }: DayAdd,
        day: string = selected,
        at?: { dueTime: string; dueEndTime?: string }
    ): Promise<boolean> => {
        const parsed = literal ? null : parseLine(text);
        const draft = draftOf(text, parsed);
        // A stretch of the grid gives the hour, unless the words name one.
        if (at && !draft.dueTime) {
            draft.dueTime = at.dueTime;
            draft.dueEndTime = at.dueEndTime;
        }
        const dueDate = parsed?.dueDate && !parsed.impliedDate ? parsed.dueDate : day;

        if (expand) {
            openDialog(plugin, (close) =>
                createElement(TaskEditorModal, {
                    initial: { ...draft, dueDate },
                    onClose: close,
                    onSaved: reload,
                })
            );
            return true;
        }
        if (!draft.title) return false;
        try {
            const target = await resolveTaskTarget(app, settings);
            await new TaskWriter(app).addTask(
                settings.tasksFolderPath,
                {
                    title: draft.title,
                    priority: draft.priority ?? 'none',
                    dueDate,
                    dueTime: draft.dueTime,
                    dueEndTime: draft.dueEndTime,
                    recurrence: draft.recurrence,
                    timerMinutes: draft.timerMinutes,
                    tags: [],
                },
                target
            );
            reload();
            return true;
        } catch (err) {
            console.error('Zenith: failed to add task:', err);
            new Notice(t('notice.taskAddFailed'));
            return false;
        }
    };

    /** The day, and its line ready for words. */
    const addTo = (date: string) => {
        setSelected(date);
        // After the sheet has re-rendered for the new day.
        window.setTimeout(() => addRef.current?.focus(), 0);
    };

    /** The full sheet, for the day being looked at — or today, if that is behind. */
    const addTask = () =>
        openDialog(plugin, (close) =>
            createElement(TaskEditorModal, {
                initial: { title: '', dueDate: selected < today ? today : selected },
                onClose: close,
                onSaved: reload,
            })
        );

    /** To today's card, where the overdue are listed. */
    const [lateOpen, setLateOpen] = useState(false);
    const showOverdue =
        mode === 'month'
            ? () => {
                  setSelected(today);
                  setLateOpen(true);
                  window.setTimeout(
                      () =>
                          sheetRef.current
                              ?.querySelector('.zenith-tcal__footline.is-late')
                              ?.scrollIntoView({ block: 'nearest' }),
                      0
                  );
              }
            : undefined;

    /**
     * A day picked on the grid. Where the sheet is under the month rather
     * than beside it, it is brought into view — picking a day is asking what
     * is on it.
     */
    const pickDay = (date: string) => {
        if (picking) {
            if (picking.length === 1) moveEntry(picking[0], date);
            else moveMany(picking, date);
            setPicking(null);
        }
        setSelected(date);
        if (layout !== 'stack') return;
        window.setTimeout(
            () =>
                sheetRef.current
                    ?.querySelector('.zenith-tcal__sheet-head')
                    ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
            0
        );
    };

    /**
     * The calendar's keys, wherever focus is in it — not only on the grid:
     * a click on the sheet or the header used to leave the arrows dead.
     *
     * Arrows walk the days (a week a press up and down, in the month); Page
     * Up/Down and [ ] the period; T today; N the line to add; M W D A the
     * views; Enter on the grid adds to the selected day.
     */
    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        // Keys of a dialog this view opened reach it through React's tree.
        if (!(e.target instanceof Node) || !rootRef.current?.contains(e.target)) return;
        if (isTyping(e.target)) return;
        if (e.key === 'Escape' && (picking || picked.size > 0 || lensOn)) {
            e.preventDefault();
            if (picking) setPicking(null);
            else if (picked.size > 0) setPicked(new Map());
            else closeLens();
            return;
        }
        if (e.key === '/') {
            e.preventDefault();
            openLens();
            return;
        }
        if ((e.key === '+' || e.key === '=' || e.key === '-') && hourView) {
            e.preventDefault();
            zoomBy(e.key === '-' ? -1 : 1);
            return;
        }
        if (e.key === '?') {
            e.preventDefault();
            new CalendarKeysModal(app, t).open();
            return;
        }
        const spans: Record<string, 3 | 5 | 7> = { Digit3: 3, Digit5: 5, Digit7: 7 };
        if (e.code === 'Digit1' && modes.includes('day')) {
            e.preventDefault();
            changeMode('day');
            return;
        }
        if (e.code in spans && modes.includes('week') && !narrow) {
            e.preventDefault();
            updateSettings({
                calendarView: { ...saved, view: 'week', weekHours: true, span: spans[e.code] },
            });
            return;
        }
        const onButton = e.target.instanceOf(HTMLButtonElement);

        const days: Record<string, number> =
            mode === 'month'
                ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
                : { ArrowLeft: -1, ArrowRight: 1 };
        const views: Record<string, CalendarViewMode> = {
            KeyY: 'year',
            KeyM: 'month',
            KeyW: 'week',
            KeyD: 'day',
            KeyA: 'list',
        };
        let handled = true;
        if (e.key in days && !onButton) {
            setSelected((d) => addDays(d, days[e.key]));
        } else if (e.key === 'PageUp' || e.code === 'BracketLeft') {
            step(-1);
        } else if (e.key === 'PageDown' || e.code === 'BracketRight') {
            step(1);
        } else if (e.code === 'KeyT' && !e.shiftKey) {
            goToday();
        } else if (e.code === 'KeyN' && !e.shiftKey && mode === 'month') {
            addTo(selected);
        } else if (e.key === 'Enter' && !onButton && mode === 'month') {
            addTo(selected);
        } else if (e.code in views && !e.shiftKey && modes.includes(views[e.code])) {
            changeMode(views[e.code]);
        } else {
            handled = false;
        }
        if (handled) e.preventDefault();
    };

    /** A task's menu: the days it is put off to, any other, no day, its note. */
    const openMenu: EntryMenuOpener = (entry, at) =>
        showEntryMenu(t, entry, at, today, weekStart, {
            onMove: (e, to) => {
                if (to) {
                    moveEntry(e, to);
                    return;
                }
                const change = unsetEntryPatch(e);
                if (change)
                    void shiftDates([{ task: e.task, ...change }], t('calendar.unscheduled'));
            },
            onPick: (e) => {
                setPicking([e]);
                if (mode !== 'month') changeMode('month');
            },
            onSelect: togglePick,
            onClearTime: (e) => {
                const change = clearTimePatch(e.task);
                if (change)
                    void shiftDates([{ task: e.task, ...change }], t('calendar.timeCleared'));
            },
            onOpenNote: (e) => void openFileAtLine(app, e.task.filePath, e.task.lineNumber - 1),
            onDone: (e, done) => void changeStatus(e, done ? 'done' : 'todo'),
        });

    const dayEntries = useMemo(() => calendar.byDate.get(selected) ?? [], [calendar, selected]);
    const shownDay = useMemo(() => shown.byDate.get(selected) ?? [], [shown, selected]);

    // ── The day's hours: windows, and the rest of today rebuilt ──
    const now = useNow();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todayList = useMemo(() => [today], [today]);
    const todayClasses = useCalendarClasses(todayList, classesOn);
    const prayersAt = useCallback(
        (date: string) => (timesOn ? Object.values(timesOn(date) ?? {}).map(Math.round) : []),
        [timesOn]
    );
    const stretches = (list?: Array<{ start: number; end: number }>): Stretch[] =>
        (list ?? []).map(({ start, end }) => ({ start, end }));
    const replan = useMemo(
        () =>
            replanTail(
                calendar.byDate.get(today) ?? [],
                nowMin,
                settings.calendarSlotMinutes,
                stretches(todayClasses?.get(today)),
                prayersAt(today)
            ),

        [calendar, today, nowMin, settings.calendarSlotMinutes, todayClasses, prayersAt]
    );
    const missedCount = replan.placed.length + replan.spilled.length;

    const rebuildDay = () => {
        const clock = (m: number) => formatMinutes(m);
        const tomorrow = addDays(today, 1);
        const was = (task: Task): TaskPatch => ({
            dueDate: task.dueDate ?? null,
            dueTime: task.dueTime ?? null,
            dueEndTime: task.dueEndTime ?? null,
        });
        const moves = [
            ...replan.placed.map(({ entry, start, end }) => ({
                task: entry.task,
                patch: {
                    dueDate: today,
                    dueTime: clock(start),
                    dueEndTime: entry.endMinutes !== undefined ? clock(end) : null,
                },
                undo: was(entry.task),
            })),
            ...replan.spilled.map(({ task }) => ({
                task,
                patch: { dueDate: tomorrow },
                undo: was(task),
            })),
        ];
        const words = [
            replan.placed.length > 0 && t.plural('calendar.replanned', replan.placed.length),
            replan.spilled.length > 0 && t.plural('calendar.spilled', replan.spilled.length),
        ]
            .filter(Boolean)
            .join(' · ');
        void shiftDates(moves, words);
    };

    // The selected day's free stretches, from now on when it is today.
    const windows = useMemo(() => {
        if (selected < today) return [];
        const from =
            selected === today ? Math.max(DAY_FROM, Math.ceil(nowMin / 15) * 15) : DAY_FROM;
        return freeWindows(
            busyOf(
                shown.byDate.get(selected) ?? [],
                settings.calendarSlotMinutes,
                stretches(classes?.get(selected)),
                prayersAt(selected)
            ),
            from
        );
    }, [selected, today, nowMin, shown, settings.calendarSlotMinutes, classes, prayersAt]);

    /** A window picked: a new task in it, or one waiting for an hour put there. */
    const fillWindow = (w: { start: number; end: number }) => {
        const seen = new Set<string>();
        const waiting = [
            ...(calendar.byDate.get(selected) ?? [])
                .filter(
                    (e) =>
                        e.startMinutes === undefined &&
                        !e.task.habit &&
                        e.task.status !== 'done' &&
                        e.task.status !== 'cancelled'
                )
                .map((e) => e.task),
            ...undatedList,
        ].filter((task) => !seen.has(task.id) && !!seen.add(task.id));
        new SlotModal(
            app,
            t,
            t('calendar.slot.placeholder', {
                time: `${formatMinutes(w.start)}–${formatMinutes(w.end)}`,
            }),
            waiting,
            (text) =>
                void addOnDay({ text, expand: false, literal: false }, selected, {
                    dueTime: formatMinutes(w.start),
                }),
            (task) => {
                const length = task.timerMinutes ?? settings.calendarSlotMinutes;
                const { patch } = slotChange(task, 'place', {
                    date: selected,
                    start: w.start,
                    end: Math.min(w.end, w.start + length),
                });
                const p: TaskPatch = { ...patch, dueDate: selected };
                const undo: TaskPatch = {};
                for (const key of Object.keys(p) as Array<keyof TaskPatch>) {
                    (undo as Record<string, unknown>)[key] =
                        (task as unknown as Record<string, unknown>)[key] ?? null;
                }
                void shiftDates(
                    [{ task, patch: p, undo }],
                    t('calendar.moved', {
                        day: `${shortDay(selected)} · ${formatMinutes(w.start)}`,
                    })
                );
            }
        ).open();
    };

    const openLens = () => {
        setLensOpen(true);
        window.setTimeout(
            () =>
                rootRef.current
                    ?.querySelector<HTMLInputElement>('.zenith-tcal__lens input')
                    ?.focus(),
            0
        );
    };
    const closeLens = () => {
        setLens('');
        setLensOpen(false);
    };

    const pickedList = [...picked.values()];
    const targets = moveTargets(today, weekStart);
    const batchMove = (to: string) => {
        moveMany(pickedList, to);
        setPicked(new Map());
    };
    const load = useMemo(
        () => ({
            minutes: dayLoad(
                dayEntries,
                settings.calendarSlotMinutes,
                classes?.get(selected) ?? []
            ),
            budget: settings.calendarDayHours ?? 0,
        }),
        [dayEntries, settings.calendarSlotMinutes, settings.calendarDayHours, classes, selected]
    );

    const slot = settings.calendarSlotMinutes;
    const minutesOf = useCallback(
        (date: string) => dayLoad(calendar.byDate.get(date) ?? [], slot, classes?.get(date) ?? []),
        [calendar, slot, classes]
    );
    const partsOf = useCallback(
        (date: string) =>
            dayParts(
                calendar.byDate.get(date) ?? [],
                classes?.get(date) ?? [],
                slot,
                date === today ? nowMin : null,
                (task) => plainTitle(task.title)
            ),
        [calendar, classes, slot, today, nowMin]
    );
    const dayOf = useCallback(
        (date: string) => ({ parts: partsOf(date), minutes: minutesOf(date) }),
        [partsOf, minutesOf]
    );

    // ── The sentence under the title ──
    const weekWords = t('calendar.lead.week', { week: isoWeek(days[days.length - 1]).week });
    const openWords = counts.remaining > 0 && t.plural('calendar.lead.open', counts.remaining);
    const said: Array<string | false> = [];
    if (mode === 'month') {
        said.push(openWords);
        if (counts.byKind.done > 0)
            said.push(
                counts.remaining === 0
                    ? t('calendar.lead.allDone')
                    : Math.abs(counts.percentDone - 50) <= 3
                      ? t('calendar.lead.half')
                      : t('calendar.lead.done', { percent: counts.percentDone })
            );
    } else if (mode === 'week') {
        const minutes = weekHours && days.includes(today) ? minutesOf(today) : 0;
        said.push(
            weekWords,
            minutes > 0 ? t('calendar.lead.busyToday', { time: hoursWords(minutes, t) }) : openWords
        );
    } else if (mode === 'day') {
        const minutes = minutesOf(selected);
        said.push(
            new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(isoToDate(selected)),
            minutes > 0
                ? t('calendar.lead.planned', { time: hoursWords(minutes, t) })
                : openWords || t('calendar.lead.free')
        );
    } else if (mode === 'list') {
        const total = days.reduce(
            (n, date) =>
                n +
                (calendar.byDate.get(date) ?? []).filter((e) => !e.ghost && !isClosed(e)).length,
            0
        );
        // The end of the next month, named as the language names a date's month.
        const until = dayMonth
            .formatToParts(isoToDate(days[days.length - 1]))
            .find((part) => part.type === 'month')?.value;
        said.push(
            total - overdue.length > 0 &&
                t.plural('calendar.lead.until', total - overdue.length, { month: until ?? '' })
        );
    }
    const yearWords = useMemo(() => {
        if (mode !== 'year') return '';
        const perMonth = new Array<number>(12).fill(0);
        for (const date of days)
            for (const e of calendar.byDate.get(date) ?? [])
                if (e.kind === 'done') perMonth[Number(date.slice(5, 7)) - 1]++;
        const done = perMonth.reduce((a, b) => a + b, 0);
        if (!done) return '';
        const name = (i: number) =>
            new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2024, i, 1));
        const words = t.plural('calendar.lead.yearDone', done);
        const months = perMonth.filter(Boolean).length;
        return months > 1
            ? `${words}. ${t('calendar.lead.yearBest', {
                  month: name(perMonth.indexOf(Math.max(...perMonth))),
              })}`
            : words;
    }, [mode, days, calendar, locale, t]);
    const sentence = mode === 'year' ? yearWords : said.filter(Boolean).join(', ');
    const words = capital(sentence, locale);
    const lateWords =
        overdue.length > 0 && mode !== 'year' && mode !== 'day' && !(mode === 'week' && weekHours)
            ? t.plural('calendar.lead.late', overdue.length)
            : '';
    // On a phone the page starts at once; only the agenda has no grid to say it.
    const lead = (!narrow || mode === 'list') && (words || lateWords) && (
        <>
            {rollFigures(words)}
            {words && lateWords && ', '}
            {lateWords &&
                (showOverdue ? (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link zenith-btn--inline zenith-tcal__late-word"
                        onClick={showOverdue}
                    >
                        {lateWords}
                    </button>
                ) : (
                    <span className="zenith-tcal__late-word">{lateWords}</span>
                ))}
        </>
    );

    /** Today's free stretches as the hour grid says them; the day's, on a phone. */
    const freeOn = mode === 'day' ? selected : today;
    const freeOf = (date: string) =>
        date < today
            ? []
            : freeWindows(
                  busyOf(
                      calendar.byDate.get(date) ?? [],
                      slot,
                      stretches(classes?.get(date)),
                      prayersAt(date)
                  ),
                  date === today ? Math.max(DAY_FROM, Math.ceil(nowMin / 15) * 15) : DAY_FROM,
                  DAY_TO
              );

    return (
        <div
            className={`zenith-tcal is-${mode} ${mode === 'month' ? `is-${layout}` : ''}${
                narrow ? ' is-narrow' : ''
            }`}
            ref={rootRef}
            tabIndex={-1}
            onKeyDown={onKeyDown}
        >
            <CalendarHead
                t={t}
                mode={mode}
                title={title}
                lead={lead}
                modes={modes}
                narrow={narrow}
                toggles={{
                    hideDone: view.hideDone,
                    ...(spanFeature && { spanDays: view.spanDays }),
                    ...(dailyNotesOn && { showDailyNotes: view.showDailyNotes }),
                    ...(allHoursOn && { allHours: view.allHours }),
                }}
                counts={counts}
                focus={focus}
                weekHours={weekHours}
                folded={folded}
                missed={missedCount}
                lensOn={lensOpen || lensOn}
                onMode={changeMode}
                onStep={mode === 'list' ? undefined : step}
                onToday={goToday}
                onAdd={addTask}
                onToggle={toggle}
                onFocus={setFocus}
                onWeekHours={() =>
                    updateSettings({ calendarView: { ...saved, weekHours: !weekHours } })
                }
                onFold={
                    narrow && mode === 'month'
                        ? () => updateSettings({ calendarView: { ...saved, folded: !folded } })
                        : undefined
                }
                onFrames={
                    timeViewsOn
                        ? () =>
                              openDialog(plugin, (close) =>
                                  createElement(FramesDialog, { onClose: close })
                              )
                        : undefined
                }
                onOpenNote={
                    openDay && (mode === 'month' || mode === 'day')
                        ? () => openDay(selected)
                        : undefined
                }
                onReplan={rebuildDay}
                onLens={() => (lensOpen || lensOn ? closeLens() : openLens())}
                onKeys={() => new CalendarKeysModal(app, t).open()}
            />

            {(lensOpen || lensOn) && (
                <div className="zenith-tcal__lens">
                    <SearchField
                        value={lens}
                        onChange={setLens}
                        size="sm"
                        autoFocus
                        className="zenith-tcal__lens-field"
                        placeholder={t('calendar.lens.placeholder')}
                        aria-label={t('calendar.lens')}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                closeLens();
                                rootRef.current?.focus();
                            }
                        }}
                    />
                    {lensOn && (
                        <span className="zenith-tcal__lens-count">
                            {t.plural('calendar.lens.count', seen.length)}
                        </span>
                    )}
                </div>
            )}

            {picking && mode === 'month' && (
                <div className="zenith-tcal__picking" role="status">
                    <span className="zenith-tcal__picking-words">
                        {picking.length === 1
                            ? t('calendar.pick.hint', { title: plainTitle(picking[0].task.title) })
                            : t.plural('calendar.pick.hintMany', picking.length)}
                    </span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link"
                        onClick={() => setPicking(null)}
                    >
                        {t('common.cancel')}
                    </button>
                </div>
            )}

            {mode === 'month' && (
                <div className={`zenith-tcal__page${picking ? ' is-picking' : ''}`}>
                    <MonthGrid
                        t={t}
                        month={monthStart}
                        today={today}
                        now={nowMin}
                        selected={selected}
                        weekStart={weekStart}
                        calendar={shown}
                        focus={focus}
                        closing={closingIds}
                        dayOf={dayOf}
                        compact={layout === 'dots'}
                        fill={layout === 'side'}
                        drag={drag}
                        onSelect={pickDay}
                        onAdd={addTo}
                        onOpenEntry={openEntry}
                        onOpenSpan={openSpan}
                        onMenu={openMenu}
                        folded={folded}
                        onSwipe={narrow ? step : undefined}
                        milestones={milestones}
                    />
                    <div className="zenith-tcal__sheet-wrap" ref={sheetRef}>
                        <DaySheet
                            ref={addRef}
                            t={t}
                            date={selected}
                            today={today}
                            entries={shownDay}
                            running={spansOn(calendar, selected)}
                            overdue={overdue}
                            focus={focus}
                            closing={closingIds}
                            onOpen={openEntry}
                            onOpenSpan={(span, e) => openTask(span.task, e)}
                            onStatus={(entry, status) => void changeStatus(entry, status)}
                            onAdd={addOnDay}
                            onBring={(entries) => bring(entries)}
                            missed={missedCount}
                            onReplan={rebuildDay}
                            parts={partsOf(selected)}
                            now={selected === today ? nowMin : null}
                            lateOpen={lateOpen}
                            onLateOpen={setLateOpen}
                            onMenu={openMenu}
                            readLine={naturalOn ? readLine : undefined}
                            undated={undated}
                            load={load}
                            windows={windows}
                            onWindow={fillWindow}
                            classes={classes?.get(selected)}
                            milestones={projects
                                .filter(
                                    (p) =>
                                        projectsOn &&
                                        p.targetDate === selected &&
                                        p.status !== 'completed' &&
                                        p.status !== 'archived'
                                )
                                .map((p) => ({
                                    title: p.title,
                                    open: () => void openFileAtLine(app, p.filePath, 0),
                                }))}
                            ritual={
                                ritualsOn && selected === today
                                    ? {
                                          kind: ritualFor(now.getHours()),
                                          open: () =>
                                              new RitualModal(
                                                  app,
                                                  plugin,
                                                  ritualFor(now.getHours())
                                              ).open(),
                                      }
                                    : undefined
                            }
                            onCarry={
                                drag
                                    ? (e, entry) =>
                                          drag.startEntry(
                                              e,
                                              entry,
                                              entry.key.startsWith('undated:') ? '' : selected
                                          )
                                    : undefined
                            }
                        />
                    </div>
                </div>
            )}

            {paper && (
                <PaperWeek
                    t={t}
                    today={today}
                    days={days}
                    calendar={shown}
                    focus={focus}
                    closing={closingIds}
                    stacked={narrow}
                    drag={drag}
                    milestones={milestones}
                    onSelect={setSelected}
                    onOpen={openEntry}
                    onOpenTask={openTask}
                    onStatus={(entry, status) => void changeStatus(entry, status)}
                    onMenu={openMenu}
                    onAdd={addOnDay}
                    readLine={naturalOn ? readLine : undefined}
                />
            )}

            {hourView && (
                <WeekGrid
                    t={t}
                    today={today}
                    days={days}
                    calendar={shown}
                    focus={focus}
                    defaultSlot={settings.calendarSlotMinutes}
                    allHours={view.allHours}
                    dragSchedule={dragScheduleOn}
                    onOpenDay={openDay}
                    onOpenEntry={openEntry}
                    onOpenSpan={openSpan}
                    classes={classes}
                    onMenu={openMenu}
                    undated={undatedList}
                    prayers={prayerLines}
                    frames={frames}
                    closing={closingIds}
                    minutesOf={minutesOf}
                    free={{ date: freeOn, windows: freeOf(freeOn) }}
                    onFree={mode === 'day' && narrow ? fillWindow : undefined}
                    top={
                        mode === 'day' ? (
                            <DayLoose
                                t={t}
                                date={selected}
                                today={today}
                                entries={shownDay}
                                running={spansOn(calendar, selected)}
                                milestones={milestones.get(selected) ?? []}
                                focus={focus}
                                closing={closingIds}
                                strip={
                                    narrow && (
                                        <DayStrip
                                            t={t}
                                            selected={selected}
                                            today={today}
                                            weekStart={weekStart}
                                            onPick={setSelected}
                                        />
                                    )
                                }
                                startShut={narrow}
                                onOpen={openEntry}
                                onOpenSpan={(span, e) => openTask(span.task, e)}
                                onStatus={(entry, status) => void changeStatus(entry, status)}
                                onMenu={openMenu}
                            />
                        ) : undefined
                    }
                    zoom={zoom}
                    onZoom={zoomBy}
                    onCreate={(slot, text, ranged) =>
                        void addOnDay({ text, expand: false, literal: false }, slot.date, {
                            dueTime: formatMinutes(slot.start),
                            dueEndTime: ranged ? formatMinutes(slot.end) : undefined,
                        })
                    }
                    onShift={(task, patch, undo, to) =>
                        void shiftDates(
                            [{ task, patch, undo }],
                            t('calendar.moved', {
                                day: `${shortDay(to.date)} · ${formatMinutes(to.start)}`,
                            })
                        )
                    }
                />
            )}

            {mode === 'year' && (
                <YearGrid
                    t={t}
                    selected={selected}
                    today={today}
                    weekStart={weekStart}
                    calendar={calendar}
                    milestones={milestones}
                    onPick={(date) => {
                        setSelected(date);
                        changeMode('month');
                    }}
                />
            )}

            {mode === 'list' && (
                <AgendaList
                    t={t}
                    narrow={narrow}
                    today={today}
                    days={days}
                    calendar={shown}
                    focus={focus}
                    closing={closingIds}
                    overdue={overdue}
                    classes={classes}
                    milestones={milestones}
                    onOpen={openEntry}
                    onStatus={(entry, status) => void changeStatus(entry, status)}
                    onMenu={openMenu}
                    onOpenProject={(name) => {
                        const project = projectByTitle.get(name);
                        if (project) void openFileAtLine(app, project.filePath, 0);
                    }}
                    onBring={(entries) => bring(entries, today)}
                />
            )}

            {picked.size > 0 && (
                <div
                    className="zenith-surface zenith-tcal__batch"
                    role="toolbar"
                    aria-label={t('calendar.batch')}
                >
                    <span className="zenith-tcal__batch-count">
                        {t.plural('calendar.batch.count', picked.size)}
                    </span>
                    {(
                        [
                            ['tasks.menu.today', targets.today],
                            ['tasks.menu.tomorrow', targets.tomorrow],
                            ['calendar.menu.weekend', targets.weekend],
                            ['calendar.menu.nextWeek', targets.nextWeek],
                        ] as const
                    ).map(([key, to]) => (
                        <button
                            key={key}
                            type="button"
                            className="zenith-btn zenith-btn--word"
                            onClick={() => batchMove(to)}
                        >
                            {t(key)}
                        </button>
                    ))}
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        onClick={() => {
                            setPicking(pickedList);
                            setPicked(new Map());
                            if (mode !== 'month') changeMode('month');
                        }}
                    >
                        {t('calendar.menu.pick')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        onClick={() => {
                            void (async () => {
                                for (const entry of pickedList) await changeStatus(entry, 'done');
                            })();
                            setPicked(new Map());
                        }}
                    >
                        {t('calendar.menu.done')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link zenith-tcal__batch-clear"
                        onClick={() => setPicked(new Map())}
                    >
                        {t('common.cancel')}
                    </button>
                </div>
            )}

            {drag?.ghost && (
                <div
                    className="zenith-tcal__carry"
                    style={{ left: drag.ghost.x + 12, top: drag.ghost.y + 10 }}
                    aria-hidden="true"
                >
                    {plainTitle(drag.ghost.label)}
                </div>
            )}
        </div>
    );
};

/** A date patch as the fields it sets on the stored task; `null` clears one. */
function asTask(patch: TaskPatch): Partial<Task> {
    const out: Partial<Task> = {};
    for (const key of ['dueDate', 'startDate', 'scheduledDate', 'dueTime', 'dueEndTime'] as const) {
        if (patch[key] !== undefined) out[key] = patch[key] ?? undefined;
    }
    return out;
}
