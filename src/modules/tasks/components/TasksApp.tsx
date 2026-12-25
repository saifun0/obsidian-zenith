import React, { useState, useEffect, useCallback, useMemo, useRef, type FC } from 'react';
import type { Task } from '../../../store/taskSlice';
import { useElementWidth } from '../../dashboard/grid/useElementWidth';
import { bucketOf } from '../services/taskBuckets';
import { closedGroups, detailKey } from '../services/taskViewState';
import { LONG_LIST, projectCounts, projectOfTasks } from '../services/taskProjects';
import { PickBar } from './PickBar';
import { ProjectChips, SideProjects } from './ProjectFilter';
import { TaskBeside } from './TaskBeside';
import { TaskPageContext, type TaskPage } from './taskPage';
import { Menu, Platform } from 'obsidian';
import { MoreHorizontal, RotateCw, Search } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { reorderScope } from '../services/reorderScope';
import { intlLocale, useTranslation, type Locale, type Translator } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { TASK_TABS } from '../../../core/constants';
import { getTodayString } from '../../../core/dateUtils';
import { queryTasks } from '../services/taskFilter';
import { isFiltering, parseSearch } from '../services/taskSearch';
import { SearchField } from '../../../components/ui/fields';
import { TaskList } from './TaskList';
import { TaskStats } from './TaskStats';
import { TaskEditorModal, type TaskEditorHandle } from './TaskEditorModal';
import { TaskQuickLine, type TaskDraft } from './TaskQuickLine';
import { RepeatHintLine } from './RepeatHintLine';
import { GoalTree } from './GoalTree';
import { buildGoals, goalsWeek, listedTasks, openGoals } from '../services/goalTree';
import { formatHours } from '../services/taskHours';
import { daySummary, type DaySummary } from '../services/taskOverview';
import { lateTasks } from '../services/spreadOverdue';
import { runSpreadOverdue } from '../services/spreadRun';
import { TimerCard } from './TimerCard';
import { TasksSide } from './TasksSide';
import { showMenuAt } from '../../../core/menuAt';
import { fillMenu, type ViewActionGroup } from '../../../core/viewMenu';
import { useViewActions } from '../../../context/useViewActions';

import { ICON } from '../../../components/shared/iconSize';
import { Rolling, rollFigures } from '../../../components/shared/Rolling';
import { PageEmpty } from '../../../components/shared/PageEmpty';
// ── View state ───────────────────────────────────────

export interface TaskFilterState {
    /** `manual` = file order; the only mode where drag-to-reorder sticks. */
    sort: 'manual' | 'dueDate' | 'priority' | 'created';
    /** Grouping: the diary's smart groups, by source file, or flat. */
    group: 'smart' | 'file' | 'none';
}

const DEFAULT_FILTERS: TaskFilterState = { sort: 'manual', group: 'smart' };

const SORTS: TaskFilterState['sort'][] = ['manual', 'dueDate', 'priority', 'created'];
const GROUPS: TaskFilterState['group'][] = ['smart', 'file', 'none'];

/**
 * The groupings that are switched on. "None" is always there: it is the
 * absence of a feature, not one.
 */
export function groupModes(smart: boolean, file: boolean): TaskFilterState['group'][] {
    return [...(smart ? ['smart' as const] : []), ...(file ? ['file' as const] : []), 'none'];
}

/** Narrow the untrusted strings that come back from `data.json`. */
function restoreFilters(saved: { sort: string; group: string }): TaskFilterState {
    return {
        sort: SORTS.includes(saved.sort as TaskFilterState['sort'])
            ? (saved.sort as TaskFilterState['sort'])
            : DEFAULT_FILTERS.sort,
        group: GROUPS.includes(saved.group as TaskFilterState['group'])
            ? (saved.group as TaskFilterState['group'])
            : DEFAULT_FILTERS.group,
    };
}

/** A list of tasks, or — `goals` — the goals' tree, which the tabs turn to as well. */
type Tab = (typeof TASK_TABS)[number]['id'] | 'goals';

/** "Thursday, 2 October" in the interface's language, capitalised as a heading is. */
function dayHeading(locale: Locale): string {
    const tag = intlLocale(locale);
    const text = new Date().toLocaleDateString(tag, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });
    return text.charAt(0).toLocaleUpperCase(tag) + text.slice(1);
}

/** The hour it is, as tasks write theirs: "09:05". */
const clockNow = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** "9 tasks for today, 2 more overdue. The next is at 9:30". */
function leadLine({ today, late, done, next }: DaySummary, t: Translator): string {
    let lead =
        today > 0
            ? t.plural('tasks.lead.today', today)
            : t(done > 0 ? 'tasks.lead.clear' : 'tasks.lead.none');
    if (late > 0)
        lead = t('tasks.lead.and', { day: lead, late: t.plural('tasks.lead.late', late) });
    return next ? t('tasks.lead.next', { day: lead, time: next }) : lead;
}

/** What the keyboard is typing into, which the list's own keys must leave alone. */
const isTyping = (el: EventTarget | null) =>
    el instanceof HTMLElement &&
    (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** A pane this wide has room for the open task beside the list. */
const BESIDE_FROM = 860;

/** A task picked, by its line and its words: the line alone may be another's by the next look. */
const pickKey = (task: Task) => `${task.id} ${task.title}`;

// ── Component ────────────────────────────────────────

/**
 * The tasks view, as a page of a planner.
 *
 * At the top, the day, and under it what it holds, in a sentence: "9 tasks
 * for today, 2 more overdue. The next is at 9:30". Then the tabs — words, each
 * with its count, the one shown underlined — and a line to write the next task
 * on, and the tasks themselves. Search and everything else wait behind two
 * quiet marks on the right. A pane with room to spare has a column beside the
 * list: the task being timed, the goals, the week (`TasksSide`).
 */
export const TasksApp: FC = () => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const tasks = useZenithStore((s) => s.tasks);
    const tasksLoading = useZenithStore((s) => s.tasksLoading);
    const calendarOn = useZenithStore((s) => s.loadedModuleIds).includes('tasks-calendar');
    const reorderMode = useZenithStore((s) => s.taskReorderMode);
    const setReorderMode = useZenithStore((s) => s.setTaskReorderMode);
    const statsOn = useFeature('tasks.stats');
    const dragOn = useFeature('tasks.dragDrop');
    const smartOn = useFeature('tasks.smartGroups');
    const fileOn = useFeature('tasks.fileGroups');
    const repeatsOn = useFeature('tasks.repeatHints');
    const spreadOn = useFeature('tasks.spreadOverdue');
    const groups = useMemo(() => groupModes(smartOn, fileOn), [smartOn, fileOn]);

    // Restored from settings; read once via getState because this component
    // writes that slice and would otherwise re-render on its own save.
    const saved = useRef(useZenithStore.getState().settings.taskView).current;
    const updateSettings = useZenithStore((s) => s.updateSettings);

    const [tab, setTab] = useState<Tab>(() =>
        TASK_TABS.some((x) => x.id === saved.tab) || saved.tab === 'goals'
            ? (saved.tab as Tab)
            : 'all'
    );
    const goalsOn = useFeature('tasks.goals');
    const goalTag = useZenithStore((s) => s.settings.tasksGoalTag);
    const weekStart = useZenithStore((s) => s.settings.journalWeekStart);
    const goalCount = useMemo(
        () => (goalsOn ? openGoals(tasks, goalTag) : 0),
        [goalsOn, tasks, goalTag]
    );
    // The goals live in their tree; the list, its count and its tags are of the
    // rest — and of the goals' steps that have a day.
    const listed = useMemo(
        () =>
            goalsOn ? listedTasks(tasks, goalTag, { today: getTodayString(), weekStart }) : tasks,
        [goalsOn, tasks, goalTag, weekStart]
    );
    // The tree, when it is asked for and there is a tree to show.
    const showGoals = goalsOn && tab === 'goals';
    const [filters, setFilters] = useState<TaskFilterState>(() => restoreFilters(saved));
    const byHand = reorderScope({
        dragOn,
        manualSort: filters.sort === 'manual',
        mobile: Platform.isMobile,
        reorderMode,
    });

    useEffect(() => {
        // Spread over what is there: the list keeps its open tasks and folded
        // groups in the same slice, and they are not this effect's to reset.
        const view = useZenithStore.getState().settings.taskView;
        updateSettings({ taskView: { ...view, tab, ...filters } });
    }, [tab, filters, updateSettings]);

    const [search, setSearch] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchFocus, setSearchFocus] = useState(false);
    const [showStats, setShowStats] = useState(false);
    const [draft, setDraft] = useState<TaskDraft | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const quickRef = useRef<HTMLInputElement>(null);
    const searchBoxRef = useRef<HTMLDivElement>(null);

    // Leaving the view leaves reordering too: it is a mode, not a setting.
    useEffect(() => () => setReorderMode(false), [setReorderMode]);

    /**
     * A task that was asked for from elsewhere (`askForTask`): whatever would
     * hide it is undone — the tab goes back to everything, the search and the
     * statistics close — and the list scrolls to it. Its row may not be drawn
     * yet when the view has only just opened, so it is looked for a few times.
     */
    const asked = useZenithStore((s) => s.taskFocus);
    const setTaskFocus = useZenithStore((s) => s.setTaskFocus);
    useEffect(() => {
        if (!asked) return;
        setShowStats(false);
        setTab('all');
        setSearch('');
        setSearchOpen(false);

        let tries = 0;
        let timer = 0;
        const look = () => {
            const head = Array.from(
                rootRef.current?.querySelectorAll<HTMLElement>('[data-task-head]') ?? []
            ).find((el) => el.dataset.taskKey === asked);
            if (head) {
                head.scrollIntoView({ block: 'center' });
                head.focus({ preventScroll: true });
            }
            if (head || ++tries >= 8) setTaskFocus(null);
            else timer = window.setTimeout(look, 150);
        };
        timer = window.setTimeout(look, 60);
        return () => window.clearTimeout(timer);
    }, [asked, setTaskFocus]);

    // The goals' tree, asked for by its command.
    const goalsAsked = useZenithStore((s) => s.goalsAsked);
    const setGoalsAsked = useZenithStore((s) => s.setGoalsAsked);
    useEffect(() => {
        if (!goalsAsked) return;
        setShowStats(false);
        setSearchOpen(false);
        setTab('goals');
        setGoalsAsked(false);
    }, [goalsAsked, setGoalsAsked]);

    const query = useMemo(() => parseSearch(search), [search]);
    const filtering = isFiltering(query);

    // ── The list ─────────────────────────────────────

    const shown = useMemo(() => {
        const list = queryTasks(listed, {
            tab: tab === 'goals' ? 'all' : tab,
            priority: query.priority ?? 'all',
            minPriority: query.minPriority,
            tag: '',
            tags: query.tags,
            search: query.text,
            sort: filters.sort,
            due: query.due,
            today: getTodayString(),
        });
        // What is finished reads as a log: the latest first.
        if (tab === 'done') {
            list.sort((a, b) => (b.doneDate ?? '').localeCompare(a.doneDate ?? ''));
        }
        return list;
    }, [listed, tab, query, filters.sort]);

    const groupMode: TaskFilterState['group'] =
        tab === 'done' || !groups.includes(filters.group) ? 'none' : filters.group;

    // ── The line under the day ───────────────────────

    // The minute, so that "the next is at 9:30" is not said at ten.
    const [now, setNow] = useState(clockNow);
    useEffect(() => {
        const id = window.setInterval(() => setNow(clockNow()), 30_000);
        return () => window.clearInterval(id);
    }, []);
    const lead = useMemo(
        () => leadLine(daySummary(listed, getTodayString(), now), t),
        [listed, now, t]
    );
    const late = useMemo(() => lateTasks(listed, getTodayString()).length, [listed]);
    /** The goals' page says how many there are, and how their week goes. */
    const timerOn = useFeature('tasks.timer');
    const goalsLead = useMemo(() => {
        if (!showGoals || goalCount === 0) return '';
        const goals = buildGoals(tasks, goalTag);
        const now = { today: getTodayString(), weekStart };
        const week = [false, true].flatMap((count) => {
            const { done, target } = goalsWeek(goals, count, now);
            if (!target || (!count && !timerOn)) return [];
            const say = (n: number) =>
                count ? n.toLocaleString(t.locale) : formatHours(n, t.locale);
            const params = { done: say(done), target: say(target) };
            return [t(`tasks.goals.weekOf.${count ? 'times' : 'hours'}`, params)];
        });
        const lead = t.plural('tasks.goals.lead', goalCount);
        return week.length
            ? t('tasks.goals.leadWeek', { goals: lead, week: week.join(', ') })
            : lead;
    }, [showGoals, goalCount, tasks, goalTag, weekStart, timerOn, t]);

    const tabs: Array<{ id: Tab; text: string; count?: number }> = useMemo(
        () => [
            { id: 'all', text: t('tasks.tab.all') },
            {
                id: 'in-progress',
                text: t('status.inProgress'),
                count: listed.filter((task) => task.status === 'in-progress').length,
            },
            {
                id: 'done',
                text: t('status.done'),
                count: listed.filter((task) => task.status === 'done').length,
            },
            // The goals are another page of the same planner, turned to the same
            // way. Said only once there is one — the tree is reached from a
            // task's menu ("make it a goal") before that.
            ...(goalCount > 0 || showGoals
                ? [{ id: 'goals' as Tab, text: t('tasks.tab.goals'), count: goalCount }]
                : []),
        ],
        [listed, goalCount, showGoals, t]
    );

    // ── All existing tags, by use ────────────────────

    const topTags = useMemo(() => {
        const counted = new Map<string, number>();
        for (const task of listed)
            for (const tag of task.tags) counted.set(tag, (counted.get(tag) ?? 0) + 1);
        return [...counted.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
    }, [listed]);

    const suggestions = useMemo(() => {
        const has = (token: string) =>
            search.toLocaleLowerCase().split(/\s+/).includes(token.toLocaleLowerCase());
        return [
            ...topTags.slice(0, 5).map((tag) => `#${tag}`),
            `!${t('priority.high').toLocaleLowerCase()}`,
            t('tasks.search.kw.overdue'),
            t('tasks.search.kw.nodate'),
        ].filter((token) => !has(token));
    }, [topTags, search, t]);

    const addToken = (token: string) => {
        setSearch((prev) => `${prev.trim() ? `${prev.trim()} ` : ''}${token} `);
        searchBoxRef.current?.querySelector('input')?.focus();
    };

    const openSearch = () => {
        setShowStats(false);
        // The search is the list's: from the goals it goes back to it.
        setTab((cur) => (cur === 'goals' ? 'all' : cur));
        setSearchOpen(true);
        window.setTimeout(() => searchBoxRef.current?.querySelector('input')?.focus(), 0);
    };

    const closeSearch = () => {
        setSearch('');
        setSearchOpen(false);
    };

    // ── A long list ──────────────────────────────────

    const openCount = useMemo(
        () => listed.filter((x) => x.status !== 'done' && x.status !== 'cancelled').length,
        [listed]
    );
    const long = openCount >= LONG_LIST;
    const projectLinksOn = useFeature('projects.taskLinks');
    const allProjects = useZenithStore((s) => s.projects);
    const projectOf = useMemo(
        () => projectOfTasks(long && projectLinksOn ? listed : [], allProjects),
        [long, projectLinksOn, listed, allProjects]
    );
    const byProject = useMemo(() => projectCounts(listed, projectOf), [listed, projectOf]);
    const [projectPath, setProjectPath] = useState('');
    // One that is gone, or has nothing left to do, is not kept to.
    const project = byProject.find((x) => x.project.filePath === projectPath)?.project;
    const rows = useMemo(
        () => (project ? shown.filter((x) => projectOf.get(x.id) === project) : shown),
        [shown, project, projectOf]
    );

    // ── Several at once ──────────────────────────────

    /** Those picked, by note and words; `null` when a tap opens a task. */
    const [picked, setPicked] = useState<ReadonlyMap<string, Task> | null>(null);
    const canPick = tab !== 'done' && !showGoals && !(statsOn && showStats) && openCount > 0;
    const picking = canPick && picked !== null;
    const stopPicking = () => setPicked(null);
    useEffect(() => {
        if (!canPick) setPicked(null);
    }, [canPick]);

    const closed = useZenithStore((s) => closedGroups(s.settings.taskView));
    /** What is there to be picked: open, and not folded away with its group. */
    const pickable = useMemo(
        () =>
            rows.filter(
                (x) =>
                    x.status !== 'done' &&
                    x.status !== 'cancelled' &&
                    !(
                        groupMode !== 'none' &&
                        closed.includes(
                            groupMode === 'file' ? x.filePath : bucketOf(x, getTodayString())
                        )
                    )
            ),
        [rows, groupMode, closed]
    );

    // ── The task beside the list, on a tablet ────────

    const splitRef = useRef<HTMLDivElement>(null);
    const wide = useElementWidth(splitRef) >= BESIDE_FROM && Platform.isTablet;
    const [beside, setBeside] = useState<{ task: Task; step?: number; at: number } | null>(null);
    const besideRef = useRef<TaskEditorHandle>(null);
    const besideShown = wide && !picking ? beside : null;

    const page = useMemo<TaskPage>(
        () => ({
            picking: picking
                ? {
                      has: (task) => picked?.has(pickKey(task)) ?? false,
                      toggle: (task) =>
                          setPicked((was) => {
                              const next = new Map(was);
                              if (!next.delete(pickKey(task))) next.set(pickKey(task), task);
                              return next;
                          }),
                  }
                : undefined,
            beside: wide
                ? {
                      key: besideShown && detailKey(besideShown.task),
                      open: (task, step) =>
                          void (async () => {
                              if (besideRef.current && !(await besideRef.current.leave())) return;
                              setBeside({ task, step, at: Date.now() });
                          })(),
                  }
                : undefined,
        }),
        [picking, picked, wide, besideShown]
    );

    // ── The menu behind ⋯ ────────────────────────────

    const reload = useCallback(() => plugin.dataService.reloadTasks(), [plugin]);

    const viewGroups: ViewActionGroup[] = [
        {
            id: 'pick',
            actions: canPick
                ? [
                      {
                          id: 'pick',
                          title: t('tasks.pick'),
                          icon: 'list-checks',
                          checked: picking,
                          run: () => setPicked(picking ? null : new Map()),
                      },
                  ]
                : [],
        },
        {
            id: 'page',
            actions: [
                ...(statsOn
                    ? [
                          {
                              id: 'stats',
                              title: t('common.statistics'),
                              icon: 'bar-chart-3',
                              checked: showStats,
                              run: () => setShowStats((v) => !v),
                          },
                      ]
                    : []),
                ...(calendarOn
                    ? [
                          {
                              id: 'calendar',
                              title: t('tasks.openCalendar'),
                              icon: 'calendar-days',
                              run: () =>
                                  void plugin.moduleManager.get('tasks-calendar')?.activateView(),
                          },
                      ]
                    : []),
            ],
        },
        {
            id: 'overdue',
            actions:
                spreadOn && late > 1
                    ? [
                          {
                              id: 'spread',
                              title: t('tasks.spread'),
                              icon: 'calendar-range',
                              run: () => void runSpreadOverdue(app, plugin),
                          },
                      ]
                    : [],
        },
        {
            id: 'sort',
            label: t('tasks.view.sort'),
            actions: SORTS.map((sort) => ({
                id: sort,
                title: t(`tasks.sort.${sort}`),
                checked: filters.sort === sort,
                run: () => setFilters((f) => ({ ...f, sort })),
            })),
        },
        {
            id: 'group',
            label: t('tasks.view.group'),
            actions:
                groups.length > 1
                    ? groups.map((group) => ({
                          id: group,
                          title: t(`tasks.group.${group}`),
                          checked: filters.group === group,
                          run: () => setFilters((f) => ({ ...f, group })),
                      }))
                    : [],
        },
        {
            // On a touch screen the handles stay hidden until asked for: there
            // a row swipes, and a handle on every row read as clutter. Offered
            // under a sort as well — it then brings out the subtasks' handles
            // only, the tasks' own order being the sort's (see `reorderScope`).
            id: 'reorder',
            actions:
                dragOn && Platform.isMobile
                    ? [
                          {
                              id: 'reorder',
                              title: t(
                                  reorderMode ? 'tasks.view.reorderDone' : 'tasks.view.reorder'
                              ),
                              icon: 'grip-vertical',
                              run: () => setReorderMode(!reorderMode),
                          },
                      ]
                    : [],
        },
        {
            id: 'refresh',
            actions: [
                {
                    id: 'refresh',
                    title: t('common.refresh'),
                    icon: 'rotate-cw',
                    disabled: tasksLoading,
                    run: () => void reload(),
                },
            ],
        },
    ];

    const openMenu = (e: React.MouseEvent) => {
        const menu = new Menu();
        fillMenu(menu, viewGroups);
        showMenuAt(menu, e);
    };

    // On a phone all of it is in Obsidian's own "…", the search first.
    const inMenu = useViewActions([
        {
            id: 'search',
            actions: [
                {
                    id: 'search',
                    title: t('tasks.searchOpen'),
                    icon: 'search',
                    checked: searchOpen,
                    run: () => (searchOpen ? closeSearch() : openSearch()),
                },
            ],
        },
        ...viewGroups,
    ]);

    // ── The keyboard, while focus is in this view ────

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        // React hands this view the keys of a dialog it opened too — the editor
        // is portalled out of the view but not out of its component tree.
        if (!(e.target instanceof Node) || !rootRef.current?.contains(e.target)) return;
        if (isTyping(e.target)) return;
        const heads = Array.from(
            rootRef.current?.querySelectorAll<HTMLElement>('[data-task-head]') ?? []
        ).filter((el) => el.tabIndex >= 0);
        const at = heads.indexOf(document.activeElement as HTMLElement);

        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (heads.length === 0) return;
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            const next =
                at === -1
                    ? step > 0
                        ? 0
                        : heads.length - 1
                    : Math.max(0, Math.min(heads.length - 1, at + step));
            heads[next].focus();
            heads[next].scrollIntoView({ block: 'nearest' });
        } else if (e.code === 'KeyN' && !e.shiftKey) {
            e.preventDefault();
            setShowStats(false);
            window.setTimeout(() => quickRef.current?.focus(), 0);
        } else if (e.code === 'Slash' || e.key === '/') {
            e.preventDefault();
            openSearch();
        } else if (e.key === 'Escape' && picking) {
            e.preventDefault();
            stopPicking();
        } else if (e.key === 'Escape' && searchOpen) {
            e.preventDefault();
            closeSearch();
        }
    };

    // ── Render ───────────────────────────────────────

    const statsShown = statsOn && showStats;
    const goalsShown = showGoals && !statsShown;

    const empty =
        listed.length === 0 ? (
            <PageEmpty
                className="zenith-tempty"
                lead={t('tasks.empty.fresh')}
                hint={t('tasks.empty.freshHint')}
            />
        ) : (
            <PageEmpty
                className="zenith-tempty"
                lead={
                    tab === 'done' && !filtering ? t('tasks.empty.doneNone') : t('tasks.empty.none')
                }
                hint={filtering ? t('tasks.empty.noneHint') : undefined}
            />
        );

    // Said on the page only where there is something to pick through; in "…" always.
    const pickButton = (picking || (long && canPick)) && (
        <button
            type="button"
            className="zenith-btn zenith-btn--word zenith-tasks-head__pick"
            aria-pressed={picking}
            onClick={() => setPicked(picking ? null : new Map())}
        >
            {t(picking ? 'common.cancel' : 'tasks.pick')}
        </button>
    );

    return (
        <TaskPageContext.Provider value={page}>
            <div className="zenith-tsplit" ref={splitRef}>
                <div className="zenith-tasks" ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown}>
                    {/* The page inside the scroller: the scroller is the container the
                layout asks how wide it is, and a container cannot restyle itself. */}
                    <div
                        className={`zenith-tasks__page ${statsShown ? 'is-stats' : goalsShown ? 'is-goals' : ''}`}
                    >
                        <header className="zenith-tasks-head">
                            <div className="zenith-tasks-head__top">
                                <h2 className="zenith-tasks-head__day">
                                    {goalsShown ? t('tasks.tab.goals') : dayHeading(t.locale)}
                                </h2>
                                {inMenu ? (
                                    pickButton
                                ) : (
                                    <div className="zenith-tasks-head__actions">
                                        <button
                                            type="button"
                                            className={`zenith-phead__btn ${searchOpen ? 'is-on' : ''}`}
                                            aria-label={t('tasks.searchOpen')}
                                            title={`${t('tasks.searchOpen')} (/)`}
                                            aria-pressed={searchOpen}
                                            onClick={() =>
                                                searchOpen ? closeSearch() : openSearch()
                                            }
                                        >
                                            <Search size={ICON.md} />
                                        </button>
                                        {pickButton}
                                        <button
                                            type="button"
                                            className="zenith-phead__btn"
                                            aria-label={t('tasks.view.menu')}
                                            title={t('tasks.view.menu')}
                                            onClick={openMenu}
                                        >
                                            <MoreHorizontal size={ICON.lg} />
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* A blank page is not told it has three kinds of nothing. */}
                            {(goalsShown ? goalsLead : listed.length > 0) && (
                                <p className="zenith-tasks-head__lead">
                                    {rollFigures(goalsShown ? goalsLead : lead)}
                                </p>
                            )}

                            <nav className="zenith-wordtabs" aria-label={t('tasks.title')}>
                                {(tasks.length ? tabs : []).map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        className={`zenith-wordtabs__tab ${tab === item.id && !statsShown ? 'is-on' : ''}`}
                                        aria-pressed={tab === item.id && !statsShown}
                                        onClick={() => {
                                            setShowStats(false);
                                            setTab(item.id);
                                        }}
                                    >
                                        {item.text}
                                        {!!item.count && (
                                            <Rolling
                                                className="zenith-wordtabs__count"
                                                value={item.count}
                                            />
                                        )}
                                    </button>
                                ))}
                                {tasksLoading && (
                                    <RotateCw
                                        size={ICON.xs}
                                        className="zenith-spin zenith-wordtabs__busy"
                                    />
                                )}
                            </nav>

                            {searchOpen && !statsShown && (
                                <div
                                    className="zenith-tasks-search"
                                    ref={searchBoxRef}
                                    onFocus={() => setSearchFocus(true)}
                                    onBlur={(e) => {
                                        if (!e.currentTarget.contains(e.relatedTarget))
                                            setSearchFocus(false);
                                    }}
                                >
                                    <SearchField
                                        value={search}
                                        onChange={setSearch}
                                        placeholder={t('tasks.searchHint')}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Escape') {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                closeSearch();
                                                rootRef.current?.focus();
                                            }
                                        }}
                                        aria-label={t('tasks.searchOpen')}
                                    />
                                    <div
                                        className={`zenith-tasks-search__chips ${searchFocus || !search ? 'is-shown' : ''}`}
                                    >
                                        {suggestions.map((token) => (
                                            <button
                                                key={token}
                                                type="button"
                                                className="zenith-tasks-search__chip"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => addToken(token)}
                                            >
                                                {token}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </header>

                        <div className="zenith-tasks__main">
                            {statsShown ? (
                                <TaskStats tasks={tasks} />
                            ) : showGoals ? (
                                <>
                                    <TimerCard line />
                                    <GoalTree tasks={tasks} goalTag={goalTag} />
                                </>
                            ) : (
                                <>
                                    {byProject.length > 1 && (
                                        <ProjectChips
                                            counts={byProject}
                                            all={openCount}
                                            chosen={project}
                                            onChoose={setProjectPath}
                                        />
                                    )}
                                    {tab !== 'done' && !picking && (
                                        <TaskQuickLine ref={quickRef} onExpand={setDraft} />
                                    )}
                                    <TimerCard line />
                                    {repeatsOn && tab === 'all' && !filtering && (
                                        <RepeatHintLine tasks={tasks} />
                                    )}
                                    {reorderMode && (
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--link zenith-btn--inline zenith-tasks-reorder"
                                            onClick={() => setReorderMode(false)}
                                        >
                                            {t('tasks.view.reorderDone')}
                                        </button>
                                    )}
                                    {tasksLoading && tasks.length === 0 ? (
                                        <div
                                            className="zenith-tasks-loading"
                                            role="status"
                                            aria-label={t('tasks.loading')}
                                        >
                                            {[62, 48, 71, 40].map((w) => (
                                                <span
                                                    key={w}
                                                    className="zenith-skeleton zenith-tasks-loading__row"
                                                    style={{ width: `${w}%` }}
                                                />
                                            ))}
                                        </div>
                                    ) : (
                                        <TaskList
                                            tasks={rows}
                                            page={`${tab} ${project?.filePath ?? ''}`}
                                            long={long}
                                            groupMode={groupMode}
                                            sort={filters.sort}
                                            reorderable={byHand.tasks && !picking}
                                            subtasksReorderable={byHand.subtasks && !picking}
                                            empty={empty}
                                        />
                                    )}
                                    {picking && picked && (
                                        <PickBar
                                            picked={[...picked.values()]}
                                            onAll={
                                                pickable.length > picked.size
                                                    ? () =>
                                                          setPicked(
                                                              new Map(
                                                                  pickable.map((x) => [
                                                                      pickKey(x),
                                                                      x,
                                                                  ])
                                                              )
                                                          )
                                                    : undefined
                                            }
                                            onNone={() => setPicked(new Map())}
                                            onDone={stopPicking}
                                        />
                                    )}
                                </>
                            )}
                        </div>

                        {tasks.length > 0 && !statsShown && !goalsShown && (
                            <TasksSide
                                tasks={tasks}
                                listed={listed}
                                projects={
                                    byProject.length > 1 && (
                                        <SideProjects
                                            counts={byProject}
                                            all={openCount}
                                            chosen={project}
                                            onChoose={setProjectPath}
                                        />
                                    )
                                }
                                onGoals={() => setTab('goals')}
                            />
                        )}

                        {draft && (
                            <TaskEditorModal
                                initial={draft}
                                onClose={() => setDraft(null)}
                                onSaved={reload}
                            />
                        )}
                    </div>
                </div>
                {besideShown && (
                    <TaskBeside
                        key={besideShown.at}
                        task={besideShown.task}
                        step={besideShown.step}
                        handle={besideRef}
                        onClose={() => setBeside(null)}
                        onFresh={(task) => setBeside({ task, at: Date.now() })}
                        reload={reload}
                    />
                )}
            </div>
        </TaskPageContext.Provider>
    );
};
