import React, {
    useCallback,
    useContext,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type FC,
} from 'react';
import { TaskPageContext } from './taskPage';
import { failureOf, useFailedWrites } from '../services/failedWrites';
import { TaskFailed } from './TaskFailed';
import { Notice } from 'obsidian';
import { Check, GripVertical, MoreHorizontal, Paperclip, Target } from 'lucide-react';
import type { Task } from '../../../store/taskSlice';
import { useZenithStore } from '../../../store';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation, type Translator } from '../../../core/i18n';
import { TaskWriter } from '../services/taskWriter';
import { useFeature } from '../../../core/useFeature';
import { isGoal } from '../services/goalTree';
import { setGoal } from '../services/goalActions';
import { useLongPress } from '../../../core/useLongPress';
import { useSwipeActions } from '../../../core/useSwipeActions';
import { getTodayString } from '../../../core/dateUtils';
import { openFileAtLine } from '../../../core/openInVault';
import { TaskStatusControl } from './taskStatusUi';
import { TaskEditorModal } from './TaskEditorModal';
import { SubtaskTree, flattenSubtasks } from './SubtaskList';
import { TaskAttachmentOpenContext, TaskAttachments } from './TaskAttachments';
import { TaskLinkPickerModal } from './TaskLinkPickerModal';
import { TaskTimerButton } from './TaskTimerButton';
import { showLineMenu } from './taskMenu';
import { undoClosing, useTaskActions } from './useTaskActions';
import { durationText } from '../services/taskFormat';
import { countSubtasks } from '../services/taskStats';
import { nextStep, taskHolding } from '../services/taskOverview';
import { splitProjectLink } from '../../projects/services/projectLink';
import { isRunningFor } from '../services/taskTimer';
import { marginText } from '../services/taskMargin';
import { quotaReached, quotaShown } from '../services/taskHours';
import { QuotaTally } from './QuotaTally';
import { detailKey, setDetailsOpen } from '../services/taskViewState';
import type { Closing } from '../services/closingTasks';
import { useBranchAnchors } from './useBranchAnchors';
import { useSortableRows, type SortableRow } from './useSortableRows';
import type { DropPosition } from '../services/taskMove';
import { linkTaskToLine, type LinkableItem } from '../services/taskLink';
import { plainTitle } from '../services/titleLinks';
import { TaskTitle } from './TaskTitle';

import { ICON } from '../../../components/shared/iconSize';
// ── Helpers ──────────────────────────────────────────

/** "Today", "In 3 days", "Oct 12" — for the places that say a date in a sentence. */
export function formatDueDate(dueDate: string, t: Translator): string {
    const date = new Date(dueDate + 'T00:00:00');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);

    if (diffDays === 0) return t('date.today');
    if (diffDays === 1) return t('date.tomorrow');
    if (diffDays === -1) return t('date.yesterday');
    if (diffDays > 0 && diffDays <= 7) return t('date.inDays', { count: diffDays });
    if (diffDays < 0 && diffDays >= -7) return t('date.daysAgo', { count: Math.abs(diffDays) });
    return date.toLocaleDateString(intlLocale(t.locale), { month: 'short', day: 'numeric' });
}

/** Tags shown in the row; the rest are a count. */
const TAGS_SHOWN = 2;

/** A note's first line — what the row can hold of it. */
const firstLine = (text: string) =>
    text
        .split('\n')
        .find((l) => l.trim())
        ?.trim() ?? '';

/** More dashes than this are too thin to count at a glance. */
const DASHES_MAX = 8;

/** A dash for each subtask, inked as they are closed. */
const StepDashes: FC<{ done: number; total: number }> = ({ done, total }) => (
    <span className="zenith-tdashes" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
            <i key={i} className={i < done ? 'is-on' : ''} />
        ))}
    </span>
);

/**
 * How far the subtasks are: the count, and under it a line inked as far as
 * they have got — the line the day's progress is on the dashboard's card.
 *
 * It was a small ring that closed as they got done, beside the count. A task
 * under way has a ring with an arc for its checkbox, and a row then had two
 * of them saying different things.
 */
export const SubtaskTally: FC<{ done: number; total: number }> = ({ done, total }) => (
    <span className="zenith-tally">
        {done}/{total}
        <span className="zenith-tally__line" aria-hidden="true">
            <i style={{ width: `${total > 0 ? Math.min(1, done / total) * 100 : 0}%` }} />
        </span>
    </span>
);

interface TaskItemProps {
    task: Task;
    /** Measured by the sortable hook to work out drop targets. */
    rowRef?: (el: HTMLElement | null) => void;
    dragHandleProps?: {
        onPointerDown: (e: React.PointerEvent) => void;
        onPointerMove: (e: React.PointerEvent) => void;
        onPointerUp: (e: React.PointerEvent) => void;
        onPointerCancel: (e: React.PointerEvent) => void;
    };
    /** This row is the one being dragged. */
    dragging?: boolean;
    /** Draw the drop line above or below this row. */
    dropEdge?: 'before' | 'after' | null;
    /** Dragging is only meaningful while the list is in manual (file) order. */
    reorderable?: boolean;
    /**
     * The subtasks may be dragged. Apart from `reorderable` because a sort
     * orders tasks and never subtasks: under one this row has no handle of its
     * own and the lines beneath it keep theirs.
     */
    subtasksReorderable?: boolean;
    /** Under a smart group, which already says the day — see `marginText`. */
    grouped?: boolean;
    /** Nothing in the margin at all: closed today, under today. */
    dayless?: boolean;
    /** The moment of being closed, while it lasts. */
    closing?: Closing;
    /** What the list knows the row by, to move it when its place changes. */
    name?: string;
}

/**
 * Each line of a wrapped title draws the strike of its own: without this the
 * ink is one background laid across the lines end to end, and closing a task
 * of three lines strikes the first, then the second, then the third. Said on
 * the element because it is a property of this one span and of nothing else.
 */
const INK_PER_LINE: React.CSSProperties = {
    WebkitBoxDecorationBreak: 'clone',
    boxDecorationBreak: 'clone',
};

/**
 * One task, as a line of a planner.
 *
 * In the margin, the day — or under "Today", the hour — and a ↻ when it
 * repeats; a red "!" when it is urgent. Then the ink circle, the title, set
 * heavier as the priority rises, and under it the subtask to do next — or,
 * without one, the first line of its note in the planner's italic. To the
 * right, quietly: two tags, how far its subtasks are, a paperclip.
 *
 * The circle closes it. A tap on the title opens the editor; a right-click,
 * or a long press, everything else. On a phone it swipes: right to close,
 * left to move it to tomorrow.
 */
export const TaskItem: FC<TaskItemProps> = ({
    task,
    rowRef,
    dragHandleProps,
    dragging = false,
    dropEdge = null,
    reorderable = false,
    subtasksReorderable = reorderable,
    grouped = false,
    dayless = false,
    closing,
    name,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const [editing, setEditing] = useState(false);
    // The subtask the editor was opened from, by its line.
    const [editingStep, setEditingStep] = useState<number>();
    const [linkingTask, setLinkingTask] = useState(false);
    const [openedLinked, setOpenedLinked] = useState<LinkableItem | null>(null);
    // Bumped by "add subtask"; the tree opens its field in response.
    const [addSignal, setAddSignal] = useState(0);
    const subtasksOn = useFeature('tasks.subtasks');
    const attachmentsOn = useFeature('tasks.attachments');
    const timerOn = useFeature('tasks.timer');
    const goalsOn = useFeature('tasks.goals');
    const goalTag = useZenithStore((s) => s.settings.tasksGoalTag);
    const projectLinksOn = useFeature('projects.taskLinks');
    const projects = useZenithStore((s) => s.projects);
    const dragOn = useFeature('tasks.dragDrop');
    const reorderMode = useZenithStore((s) => s.taskReorderMode);
    const timerRunning = useZenithStore((s) =>
        isRunningFor(s.settings.activeTimer, task.filePath, task.lineNumber)
    );
    const { changeStatus, schedule, remove, reload } = useTaskActions(task);
    const failed = useFailedWrites((s) => failureOf(s.items, task) !== undefined);

    const linkedTask =
        openedLinked &&
        (openedLinked.task ??
            (openedLinked.subtask &&
                taskHolding(
                    useZenithStore.getState().tasks,
                    openedLinked.filePath,
                    openedLinked.subtask.lineNumber
                )));

    const key = detailKey(task);
    const open = useZenithStore((s) => (s.settings.taskView.open ?? []).includes(key));

    const dimmed = task.status === 'done' || task.status === 'cancelled';
    const active = !dimmed && !closing;
    const page = useContext(TaskPageContext);
    const picked = !!page.picking?.has(task);

    const swipe = useSwipeActions({
        enabled: active && !page.picking,
        onRight: () => void changeStatus('done'),
        onLeft: () => void schedule('tomorrow'),
    });

    // The row element is wanted by three things: the sortable hook (drop
    // targets), the branch measurement below, and the swipe's claim on touch.
    const rowEl = useRef<HTMLDivElement | null>(null);
    const swipeRowRef = swipe.rowRef;
    const setRow = useCallback(
        (el: HTMLDivElement | null) => {
            rowEl.current = el;
            rowRef?.(el);
            swipeRowRef(el);
        },
        [rowRef, swipeRowRef]
    );
    useBranchAnchors(rowEl);

    // One registry for the whole subtask tree, so a subtask can be dragged
    // between branches rather than only among its immediate siblings.
    const subtaskRows = useMemo(
        () => flattenSubtasks(task.subtasks, task.filePath),
        [task.subtasks, task.filePath]
    );

    const moveSubtask = async (
        source: SortableRow,
        target: SortableRow,
        position: DropPosition
    ) => {
        try {
            const ok = await new TaskWriter(app).moveTask(
                source.filePath,
                source.lineNumber,
                target.filePath,
                target.lineNumber,
                position
            );
            // `moveTask` refuses to drop a subtask inside its own subtree, which
            // would take its children with it and orphan them.
            if (!ok) new Notice(t('tasks.error.moveSubtask'));
        } catch (err) {
            console.error('Zenith: failed to move subtask:', err);
            new Notice(t('tasks.error.moveSubtask'));
        }
        await reload();
    };

    const subtaskSortable = useSortableRows({
        rows: subtaskRows,
        onMove: moveSubtask,
        disabled: !dragOn || !subtasksReorderable,
    });

    const subs = useMemo(() => countSubtasks(task.subtasks), [task.subtasks]);
    // The project is named beside the title, so it is not counted with the files.
    const split = useMemo(
        () => splitProjectLink(task.attachments ?? [], projectLinksOn ? projects : []),
        [task.attachments, projects, projectLinksOn]
    );
    const attachments = attachmentsOn ? split.rest : [];
    const hasSubs = subtasksOn && subs.total > 0;

    // A finished task keeps its title and the day it was closed; what it was
    // made of is history, one tap away in the editor.
    const showDetails = active && open;

    const handleOpen = () => {
        if (task.filePath) void openFileAtLine(app, task.filePath, task.lineNumber - 1);
    };

    const addSubtask = () => {
        if (!open) setDetailsOpen(key, true);
        setAddSignal((n) => n + 1);
    };

    const menu = (at: { x: number; y: number } | MouseEvent) =>
        showLineMenu(
            app,
            t,
            task,
            {
                onStatus: (s) => void changeStatus(s),
                onSchedule: dimmed ? undefined : (to) => void schedule(to),
                onAddSubtask: subtasksOn && !dimmed ? addSubtask : undefined,
                onLinkTask: attachmentsOn && !dimmed ? () => setLinkingTask(true) : undefined,
                onGoal:
                    goalsOn && !task.goal
                        ? {
                              isGoal: isGoal(task, goalTag),
                              toggle: () => {
                                  const on = !isGoal(task, goalTag);
                                  void setGoal(app, task, goalTag, on).then((ok) => {
                                      if (!ok) return;
                                      // It leaves the list for the goals' tree: say where it went.
                                      if (on) new Notice(t('tasks.goals.moved'));
                                      void reload();
                                  });
                              },
                          }
                        : undefined,
                timer: timerOn && !dimmed,
                onEdit: () => openTask(),
                onOpen: handleOpen,
                onDelete: () => void remove(),
            },
            at
        );

    const press = useLongPress(
        (x, y) => {
            if (!page.picking) menu({ x, y });
        },
        (e) => {
            e.preventDefault();
            menu(e.nativeEvent);
        }
    );

    const openTask = (step?: number) => {
        if (page.beside) return page.beside.open(task, step);
        setEditingStep(step);
        setEditing(true);
    };

    const openEditor = () => {
        if (closing || press.swallowClick() || swipe.swallowClick()) return;
        if (!page.picking) openTask();
        else if (active) page.picking.toggle(task);
    };

    const toggleDetails = (e: React.MouseEvent) => {
        e.stopPropagation();
        setDetailsOpen(key, !open);
    };

    const stop = (e: React.SyntheticEvent) => e.stopPropagation();

    const today = getTodayString();
    const margin = dayless ? { text: '', tone: 'closed' } : marginText(task, today, t, grouped);
    const tags = task.tags.slice(0, TAGS_SHOWN);
    const moreTags = task.tags.length - tags.length;
    // Unfolded, the subtasks say it themselves.
    const next = active && hasSubs && !open ? nextStep(task.subtasks) : undefined;
    const note = active && !next && task.description ? firstLine(task.description) : '';
    const dashes = subs.total <= DASHES_MAX;
    // A goal's step is a subtask's line: it is put in order under its goal.
    const grip = dragOn && reorderable && active && !task.goal;
    const urgent = active && task.priority === 'urgent';
    const idleTimer = active && timerOn && !timerRunning;
    // How many buttons the hover brings up — the row keeps that much clear.
    const actionCount = page.picking ? 0 : Number(idleTimer) + Number(active) + Number(grip);

    const tagsSaid = `${tags.map((tag) => `#${tag}`).join(' ')}${moreTags > 0 ? ` +${moreTags}` : ''}`;
    const subsSaid = { done: subs.done, total: subs.total };

    const undo = () =>
        void undoClosing(closing?.key ?? task.id, reload, () => new Notice(t('tasks.undo.failed')));

    return (
        <>
            <div
                ref={setRow}
                data-row={name}
                data-part={dimmed && !closing ? 'done' : 'open'}
                className={[
                    'zenith-trow',
                    dimmed ? 'is-dimmed' : '',
                    showDetails ? 'is-open' : '',
                    dragging ? 'is-dragging' : '',
                    dropEdge ? `is-drop-${dropEdge}` : '',
                    closing ? `is-closing is-${closing.phase}` : '',
                    picked ? 'is-picked' : '',
                    page.beside?.key === key ? 'is-beside' : '',
                    reorderMode && grip ? 'is-reordering' : '',
                    reorderMode && dragOn && subtasksReorderable && active
                        ? 'is-reordering-subs'
                        : '',
                    swipe.pulling ? `is-pulling-${swipe.pulling}` : '',
                    swipe.armed ? 'is-armed' : '',
                ]
                    .filter(Boolean)
                    .join(' ')}
                onContextMenu={closing || page.picking ? undefined : press.onContextMenu}
            >
                {active && (
                    <div className="zenith-trow__under" aria-hidden="true">
                        <span className="zenith-trow__under-done">{t('tasks.swipe.done')}</span>
                        <span className="zenith-trow__under-later">
                            {t('tasks.swipe.tomorrow')}
                        </span>
                    </div>
                )}

                <div className="zenith-trow__sheet" ref={swipe.sheetRef} {...swipe.handlers}>
                    <div
                        className="zenith-trow__line"
                        style={{ '--zenith-tact': actionCount } as CSSProperties}
                    >
                        <span className={`zenith-trow__margin is-${margin.tone}`}>
                            {closing ? (
                                closing.phase === 'held' &&
                                closing.undo && (
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--link zenith-btn--inline zenith-trow__undo"
                                        onClick={undo}
                                        aria-label={t('tasks.undo.label', { name: task.title })}
                                    >
                                        {t('tasks.undo')}
                                    </button>
                                )
                            ) : (
                                <>
                                    {margin.text}
                                    {task.recurrence && !dimmed && (
                                        <span
                                            className="zenith-trow__repeat"
                                            title={t('tasks.repeats', { rule: task.recurrence })}
                                        >
                                            ↻
                                        </span>
                                    )}
                                </>
                            )}
                        </span>

                        <span className="zenith-trow__mark" aria-hidden={!urgent}>
                            {urgent && <span title={t('priority.urgent')}>!</span>}
                        </span>

                        {page.picking && active ? (
                            <span className="zenith-trow__pick" onClick={openEditor}>
                                <span
                                    className={`zenith-tick ${picked ? 'is-on' : ''}`}
                                    aria-hidden="true"
                                >
                                    {picked && <Check size={ICON.xs} />}
                                </span>
                            </span>
                        ) : (
                            <TaskStatusControl
                                status={task.status}
                                ready={
                                    quotaShown(task.target, timerOn) &&
                                    !dimmed &&
                                    quotaReached(task)
                                }
                                onChange={(status) => {
                                    if (!closing && !page.picking) void changeStatus(status);
                                }}
                            />
                        )}

                        <div
                            className="zenith-trow__head"
                            role={page.picking ? 'checkbox' : 'button'}
                            aria-checked={page.picking ? picked : undefined}
                            tabIndex={closing || (page.picking && !active) ? -1 : 0}
                            data-task-head=""
                            data-task-key={key}
                            onClick={openEditor}
                            onKeyDown={(e) => {
                                if (closing) return;
                                if (page.picking) {
                                    if (e.key !== 'Enter' && e.key !== ' ') return;
                                    e.preventDefault();
                                    openEditor();
                                } else if (e.key === 'Enter') {
                                    e.preventDefault();
                                    openTask();
                                } else if (e.key === ' ') {
                                    e.preventDefault();
                                    void changeStatus(dimmed ? 'todo' : 'done');
                                }
                            }}
                            onPointerDown={press.onPointerDown}
                            onPointerMove={press.onPointerMove}
                            onPointerUp={press.onPointerUp}
                            onPointerCancel={press.onPointerCancel}
                        >
                            <span className={`zenith-trow__title is-p-${task.priority}`}>
                                {/* Inline, so the ink of a closing task follows the words line by line. */}
                                <span className="zenith-trow__ink" style={INK_PER_LINE}>
                                    <TaskTitle title={task.title} sourcePath={task.filePath} />
                                </span>
                                {active && split.project && (
                                    <span className="zenith-trow__project">
                                        {split.project.title}
                                    </span>
                                )}
                            </span>
                        </div>

                        {/* The note is the row's second line, not the title
                            cell's: it runs out to the right-hand edge, under
                            what the task carries. Inside the title's cell it
                            was cut to the title's width, short of an edge it
                            had all the room to reach. It is still part of what
                            a tap opens. */}
                        {failed && (
                            <TaskFailed
                                className="zenith-trow__note"
                                task={task}
                                onAgain={(status) => void changeStatus(status)}
                                onReload={() => void reload()}
                            />
                        )}
                        {!failed && note && (
                            <span
                                className="zenith-trow__note"
                                onClick={openEditor}
                                onPointerDown={press.onPointerDown}
                                onPointerMove={press.onPointerMove}
                                onPointerUp={press.onPointerUp}
                                onPointerCancel={press.onPointerCancel}
                            >
                                {note}
                            </span>
                        )}
                        {!failed && next && (
                            <span
                                className="zenith-trow__note is-next"
                                onClick={openEditor}
                                onPointerDown={press.onPointerDown}
                                onPointerMove={press.onPointerMove}
                                onPointerUp={press.onPointerUp}
                                onPointerCancel={press.onPointerCancel}
                            >
                                {/* On a narrow page the count is here, under the title. */}
                                <button
                                    type="button"
                                    className="zenith-trow__steps"
                                    aria-expanded={false}
                                    aria-label={t('tasks.subtasks.progress', subsSaid)}
                                    onClick={toggleDetails}
                                >
                                    {dashes ? (
                                        <StepDashes {...subsSaid} />
                                    ) : (
                                        `${subs.done}/${subs.total}`
                                    )}
                                </button>
                                {t('tasks.next', { name: plainTitle(next.title) })}
                            </span>
                        )}
                        {active && !failed && !next && !note && tags.length > 0 && (
                            <span className="zenith-trow__note is-tags" onClick={openEditor}>
                                {tagsSaid}
                            </span>
                        )}

                        <div className="zenith-trow__end">
                            <div className="zenith-trow__side" onClick={stop}>
                                {active && (
                                    <>
                                        {task.goal && (
                                            <span
                                                className="zenith-trow__goal"
                                                title={t('tasks.goals.stepOf', { name: task.goal })}
                                            >
                                                <Target size={ICON.xs} aria-hidden="true" />
                                                <span className="zenith-trow__goalname">
                                                    {task.goal}
                                                </span>
                                            </span>
                                        )}
                                        {tags.length > 0 && (
                                            <span
                                                className="zenith-trow__tags"
                                                title={task.tags.map((x) => `#${x}`).join(' ')}
                                            >
                                                {tagsSaid}
                                            </span>
                                        )}
                                        {quotaShown(task.target, timerOn) ? (
                                            <QuotaTally item={task} />
                                        ) : (
                                            timerOn &&
                                            task.spentMinutes !== undefined && (
                                                <span className="zenith-trow__spent">
                                                    {durationText(task.spentMinutes, t)}
                                                </span>
                                            )
                                        )}
                                        {hasSubs && (
                                            <button
                                                type="button"
                                                className={`zenith-trow__fold is-subs ${subs.done === subs.total ? 'is-complete' : ''} ${next ? 'has-next' : ''}`}
                                                aria-expanded={showDetails}
                                                aria-label={t('tasks.subtasks.progress', subsSaid)}
                                                title={t('tasks.subtasks.progress', subsSaid)}
                                                onClick={toggleDetails}
                                            >
                                                {dashes ? (
                                                    <>
                                                        <StepDashes {...subsSaid} />
                                                        {subs.done}/{subs.total}
                                                    </>
                                                ) : (
                                                    <SubtaskTally {...subsSaid} />
                                                )}
                                            </button>
                                        )}
                                        {attachments.length > 0 && (
                                            <button
                                                type="button"
                                                className="zenith-trow__fold"
                                                aria-expanded={showDetails}
                                                title={t('tasks.editor.attachments')}
                                                onClick={toggleDetails}
                                            >
                                                <Paperclip size={ICON.xs} />
                                                {attachments.length}
                                            </button>
                                        )}
                                    </>
                                )}
                            </div>

                            {/* What can be done to it comes up at the right edge on hover,
                                and what was there moves over for it — see tasks.css. */}
                            {actionCount > 0 && (
                                <div className="zenith-trow__actions" onClick={stop}>
                                    {idleTimer && (
                                        <TaskTimerButton
                                            filePath={task.filePath}
                                            lineNumber={task.lineNumber}
                                            title={task.title}
                                            timerMinutes={task.timerMinutes}
                                        />
                                    )}
                                    {active && (
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-trow__action zenith-trow__more"
                                            aria-label={t('tasks.menu.more')}
                                            title={t('tasks.menu.more')}
                                            onClick={(e) => menu(e.nativeEvent)}
                                        >
                                            <MoreHorizontal size={ICON.md} />
                                        </button>
                                    )}
                                    {grip && (
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-trow__action zenith-drag-handle"
                                            aria-label={t('tasks.reorder', { name: task.title })}
                                            title={t('tasks.reorderHint')}
                                            {...dragHandleProps}
                                        >
                                            <GripVertical size={ICON.sm} />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {(showDetails && attachments.length > 0) || (subtasksOn && showDetails) ? (
                        <TaskAttachmentOpenContext.Provider value={setOpenedLinked}>
                            <div className="zenith-trow__details">
                                {attachments.length > 0 && (
                                    <TaskAttachments attachments={attachments} />
                                )}
                                {subtasksOn && (
                                    <SubtaskTree
                                        filePath={task.filePath}
                                        parentLine={task.lineNumber}
                                        subtasks={task.subtasks}
                                        sortable={subtaskSortable}
                                        openAdd={addSignal}
                                        reorderable={dragOn && subtasksReorderable}
                                        onEdit={(sub) => openTask(sub.lineNumber)}
                                    />
                                )}
                            </div>
                        </TaskAttachmentOpenContext.Provider>
                    ) : null}
                </div>
            </div>

            {editing && (
                <TaskEditorModal
                    editTask={task}
                    openLine={editingStep}
                    onClose={() => {
                        setEditing(false);
                        setEditingStep(undefined);
                    }}
                    onSaved={() => reload()}
                />
            )}
            {linkingTask && (
                <TaskLinkPickerModal
                    title={t('tasks.linkPicker.titleFor', { name: plainTitle(task.title) })}
                    excludeKey={`${task.filePath}:${task.lineNumber}`}
                    existingAttachments={task.attachments}
                    onClose={() => setLinkingTask(false)}
                    onPick={(picked) => {
                        setLinkingTask(false);
                        void linkTaskToLine(
                            app,
                            useZenithStore.getState().tasks,
                            task,
                            picked
                        ).then((ok) => {
                            if (!ok) return;
                            if (!open) setDetailsOpen(key, true);
                            void reload();
                        });
                    }}
                />
            )}
            {linkedTask && (
                <TaskEditorModal
                    editTask={linkedTask}
                    // A subtask is opened where it stands, in the window of its task.
                    openLine={openedLinked?.subtask?.lineNumber}
                    onClose={() => setOpenedLinked(null)}
                    onSaved={() => reload()}
                />
            )}
        </>
    );
};
