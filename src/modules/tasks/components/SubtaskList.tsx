import React, { useEffect, useRef, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { GripVertical, Paperclip } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import type { SubTask } from '../../../store/taskSlice';
import type { TaskStatus } from '../../../core/constants';
import { useFeature } from '../../../core/useFeature';
import { useLongPress } from '../../../core/useLongPress';
import { openFileAtLine } from '../../../core/openInVault';
import { confirmDelete } from '../../../core/ConfirmModal';
import { TaskWriter } from '../services/taskWriter';
import { countSubtasks } from '../services/taskStats';
import { durationText } from '../services/taskFormat';
import { subtaskWhen } from '../services/taskMargin';
import { getTodayString } from '../../../core/dateUtils';
import { TaskStatusControl } from './taskStatusUi';
import { TaskTimerButton } from './TaskTimerButton';
import { TaskAttachments } from './TaskAttachments';
import { TaskLinkPickerModal } from './TaskLinkPickerModal';
import { showLineMenu } from './taskMenu';
import type { SortableApi, SortableRow } from './useSortableRows';
import { TaskTitle } from './TaskTitle';
import { useZenithStore } from '../../../store';
import { linkTaskToLine } from '../services/taskLink';
import { isClosed, sinkOrder } from '../services/stepOrder';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { useSteps } from './useSteps';
import { plainTitle } from '../services/titleLinks';

import { ICON } from '../../../components/shared/iconSize';
interface SubtaskTreeProps {
    filePath: string;
    /** Line number of the parent (task or subtask) these subtasks belong to. */
    parentLine: number;
    subtasks: SubTask[];
    depth?: number;
    /**
     * Drag registry shared by every level of one task's tree, so a subtask can
     * be dragged out of one branch and into another. Owned by `TaskItem`.
     */
    sortable: SortableApi;
    /**
     * Bumped by the task's "add subtask" action to open the root field. A
     * counter rather than a boolean: pressing it again after cancelling has to
     * reopen it, and a boolean that is already `true` says nothing.
     */
    openAdd?: number;
    /** The list is in manual order, so the rows carry a handle to drag by. */
    reorderable?: boolean;
    /** Open one of them: the task's own window, with this subtask unfolded in it. */
    onEdit: (sub: SubTask) => void;
}

/** Every subtask in render order — the order a drag reads rows in. */
export function flattenSubtasks(subtasks: SubTask[], filePath: string): SortableRow[] {
    const rows: SortableRow[] = [];
    const walk = (list: SubTask[]) => {
        for (const sub of list) {
            rows.push({
                key: `${filePath}:${sub.lineNumber}`,
                filePath,
                lineNumber: sub.lineNumber,
            });
            walk(sub.subtasks);
        }
    };
    walk(subtasks);
    return rows;
}

/** A note's first line — what a subtask's row can hold of it. */
const firstLine = (text: string) =>
    text
        .split('\n')
        .find((l) => l.trim())
        ?.trim() ?? '';

/**
 * SubtaskTree — a task's subtasks, as thin lines hanging off its checkbox.
 *
 * What is closed goes under what is open, at each level (`useSteps`), after a
 * moment in its place with a way back.
 *
 * A tap opens the task's window at that subtask; a right-click or a long press opens the rest — a subtask of its own, the
 * timer, the note it lives in, deleting it. Nothing is laid out as buttons: a
 * tree of five subtasks with four buttons each was the busiest part of the
 * whole view on a phone.
 *
 * Every level of one task's tree shares a single drag registry (owned by
 * `TaskItem`), so a subtask can be dragged out of its branch into another.
 */
export const SubtaskTree: FC<SubtaskTreeProps> = ({
    filePath,
    parentLine,
    subtasks,
    depth = 0,
    sortable,
    openAdd = 0,
    reorderable = false,
    onEdit,
}) => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const attachmentsOn = useFeature('tasks.attachments');
    // The parent line we're currently adding a child under (a subtask's line, or
    // `parentLine` for the root add row). null = not adding.
    const [addUnder, setAddUnder] = useState<number | null>(null);
    const [addText, setAddText] = useState('');
    // The subtask currently picking another task to link to.
    const [linking, setLinking] = useState<SubTask | null>(null);
    /* The row under the pointer, by its line. The stylesheet lights the elbow
       of the group whose own row is pointed at — not a nested one — and used to
       find that group with `:has(> .zenith-subtask:hover)`; the list tells it
       instead (`is-row-hover`). */
    const [hoverLine, setHoverLine] = useState<number | null>(null);
    const hoverOf = (line: number) => ({
        onMouseEnter: () => setHoverLine(line),
        onMouseLeave: () => setHoverLine((prev) => (prev === line ? null : prev)),
    });
    const listRef = useRef<HTMLUListElement>(null);
    const steps = useSteps(filePath, subtasks);
    const ordered = sinkOrder(subtasks, steps.sunk);
    useRowMotion(
        listRef,
        ordered.map((s) => `${steps.idOf(s)}${steps.sunk(s) ? '-' : ''}`).join(' ')
    );
    // The field for a new subtask at the root, which the last group stands above.
    const addingAtRoot = depth === 0 && addUnder === parentLine;

    // Only the root level answers the task's action; a nested tree has its own
    // per-row add and would otherwise open a second field at the same time.
    useEffect(() => {
        if (openAdd > 0 && depth === 0) {
            setAddUnder(parentLine);
            setAddText('');
        }
    }, [openAdd, depth, parentLine]);

    const reload = () => plugin.dataService.reloadTasks();
    const writer = () => new TaskWriter(app);

    const remove = async (sub: SubTask) => {
        // The same question a task is asked with: a subtask takes its own
        // subtasks with it too.
        const under = countSubtasks(sub.subtasks).total;
        if (under > 0) {
            const question = t.plural('tasks.delete.withSubtasks', under, { name: sub.title });
            if (!(await confirmDelete(app, question))) return;
        }
        try {
            if (await writer().deleteTaskInFile(filePath, sub.lineNumber, sub.title))
                await reload();
        } catch (err) {
            console.error('Zenith: failed to delete subtask:', err);
            new Notice(t('tasks.error.delete'));
        }
    };

    const submitAdd = async () => {
        const under = addUnder;
        const text = addText.trim();
        setAddUnder(null);
        setAddText('');
        if (under == null || !text) return;
        try {
            if (await writer().addSubtaskInFile(filePath, under, text)) await reload();
        } catch (err) {
            console.error('Zenith: failed to add subtask:', err);
            new Notice(t('tasks.error.save'));
        }
    };

    const addInput = (
        <input
            className="zenith-input zenith-input--sm zenith-subtask__input"
            value={addText}
            autoFocus
            placeholder={t('tasks.subtask.placeholder')}
            onChange={(e) => setAddText(e.target.value)}
            onBlur={() => void submitAdd()}
            onKeyDown={(e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    void submitAdd();
                } else if (e.key === 'Escape') {
                    setAddUnder(null);
                    setAddText('');
                }
            }}
        />
    );

    return (
        <ul ref={listRef} className={`zenith-subtasks${subtasks.length > 0 ? ' has-rows' : ''}`}>
            {ordered.map((sub, i) => (
                <li
                    key={steps.idOf(sub)}
                    data-row={steps.idOf(sub)}
                    data-part={steps.sunk(sub) ? 'done' : 'open'}
                    className={[
                        'zenith-subtask-group',
                        addingAtRoot && i === subtasks.length - 1 ? 'is-before-add' : '',
                        hoverLine === sub.lineNumber ? 'is-row-hover' : '',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                >
                    <SubtaskRow
                        sub={steps.shown(sub)}
                        held={steps.held(sub)}
                        onUndo={() => steps.undo(sub)}
                        hover={hoverOf(sub.lineNumber)}
                        filePath={filePath}
                        sortable={sortable}
                        reorderable={reorderable}
                        onStatus={(s) => steps.setStatus(sub, s)}
                        onEdit={() => onEdit(sub)}
                        onAddChild={() => {
                            setAddUnder(sub.lineNumber);
                            setAddText('');
                        }}
                        onLinkTask={
                            attachmentsOn && sub.status !== 'done' && sub.status !== 'cancelled'
                                ? () => setLinking(sub)
                                : undefined
                        }
                        onOpen={() => void openFileAtLine(app, filePath, sub.lineNumber - 1)}
                        onDelete={() => void remove(sub)}
                    />

                    {attachmentsOn &&
                        sub.status !== 'done' &&
                        sub.status !== 'cancelled' &&
                        sub.attachments &&
                        sub.attachments.length > 0 && (
                            <div className="zenith-subtask__attachments">
                                <TaskAttachments attachments={sub.attachments} />
                            </div>
                        )}

                    {addUnder === sub.lineNumber && (
                        <div
                            className="zenith-subtask zenith-subtask--nested-add"
                            {...hoverOf(sub.lineNumber)}
                        >
                            {addInput}
                        </div>
                    )}

                    {sub.subtasks.length > 0 && (
                        <SubtaskTree
                            filePath={filePath}
                            parentLine={sub.lineNumber}
                            subtasks={sub.subtasks}
                            depth={depth + 1}
                            sortable={sortable}
                            reorderable={reorderable}
                            onEdit={onEdit}
                        />
                    )}
                </li>
            ))}

            {/* The field "add subtask" opens at the root, and nothing else:
                adding is one of the task's actions. */}
            {addingAtRoot && (
                <li className="zenith-subtask zenith-subtask--add is-open">{addInput}</li>
            )}
            {linking && (
                <TaskLinkPickerModal
                    title={t('tasks.linkPicker.titleFor', { name: plainTitle(linking.title) })}
                    excludeKey={`${filePath}:${linking.lineNumber}`}
                    existingAttachments={linking.attachments}
                    onClose={() => setLinking(null)}
                    onPick={(picked) => {
                        const owner = linking;
                        setLinking(null);
                        void linkTaskToLine(
                            app,
                            useZenithStore.getState().tasks,
                            { filePath, lineNumber: owner.lineNumber, title: owner.title },
                            picked
                        ).then((ok) => {
                            if (ok) void reload();
                        });
                    }}
                />
            )}
        </ul>
    );
};

interface SubtaskRowProps {
    sub: SubTask;
    /** Closed a moment ago and still in its place, with a way back beside it. */
    held: boolean;
    onUndo: () => void;
    filePath: string;
    sortable: SortableApi;
    reorderable: boolean;
    onStatus: (status: TaskStatus) => void;
    onEdit: () => void;
    onAddChild: () => void;
    onLinkTask?: () => void;
    onOpen: () => void;
    onDelete: () => void;
    /** Tells the list the pointer is over this row, or has left it. */
    hover?: { onMouseEnter: () => void; onMouseLeave: () => void };
}

/** One subtask's line: its checkbox, its title and what it is quietly carrying. */
const SubtaskRow: FC<SubtaskRowProps> = ({
    sub,
    held,
    onUndo,
    filePath,
    sortable,
    reorderable,
    onStatus,
    onEdit,
    onAddChild,
    onLinkTask,
    onOpen,
    onDelete,
    hover,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const timerOn = useFeature('tasks.timer');
    const dragOn = useFeature('tasks.dragDrop');
    const { dragKey, dropTarget, handleProps, registerRow } = sortable;

    const dim = isClosed(sub.status);
    const key = `${filePath}:${sub.lineNumber}`;
    const dropEdge =
        dropTarget?.kind === 'row' && dropTarget.key === key ? dropTarget.position : null;
    const note = sub.description ? firstLine(sub.description) : '';
    const when = subtaskWhen(sub, getTodayString(), t);

    const menu = (at: { x: number; y: number } | MouseEvent) =>
        showLineMenu(
            app,
            t,
            { ...sub, filePath },
            {
                onAddSubtask: onAddChild,
                onLinkTask,
                timer: timerOn && !dim,
                onEdit,
                onOpen,
                onDelete,
            },
            at
        );
    const press = useLongPress(
        (x, y) => menu({ x, y }),
        (e) => {
            e.preventDefault();
            e.stopPropagation();
            menu(e.nativeEvent);
        }
    );

    return (
        <div
            ref={registerRow(key)}
            className={[
                'zenith-subtask',
                dim ? 'is-done' : '',
                held ? 'is-held' : '',
                dragKey === key ? 'is-dragging' : '',
                dropEdge ? `is-drop-${dropEdge}` : '',
            ]
                .filter(Boolean)
                .join(' ')}
            onContextMenu={press.onContextMenu}
            onMouseEnter={hover?.onMouseEnter}
            onMouseLeave={hover?.onMouseLeave}
        >
            <TaskStatusControl status={sub.status} onChange={onStatus} size={ICON.sm} />
            <span
                className="zenith-subtask__title"
                role="button"
                tabIndex={0}
                onClick={() => {
                    if (!press.swallowClick()) onEdit();
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') onEdit();
                }}
                onPointerDown={press.onPointerDown}
                onPointerMove={press.onPointerMove}
                onPointerUp={press.onPointerUp}
                onPointerCancel={press.onPointerCancel}
            >
                <span className="zenith-subtask__text">
                    <TaskTitle title={sub.title} sourcePath={filePath} />
                </span>
                {note && <span className="zenith-subtask__note">{note}</span>}
            </span>
            {held && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--link zenith-btn--inline zenith-step__undo"
                    aria-label={t('tasks.undo.label', { name: sub.title })}
                    onClick={onUndo}
                >
                    {t('tasks.undo')}
                </button>
            )}
            {/* Its day or hour, time spent, and a paperclip — quiet, and only when set. */}
            {when.text && (
                <span className={`zenith-subtask__time is-${when.tone}`}>{when.text}</span>
            )}
            {timerOn && sub.spentMinutes !== undefined && (
                <span className="zenith-subtask__time is-spent">
                    {durationText(sub.spentMinutes, t)}
                </span>
            )}
            {sub.attachments && sub.attachments.length > 0 && (
                <span className="zenith-subtask__time" title={t('tasks.editor.attachments')}>
                    <Paperclip size={ICON.xs} />
                    {sub.attachments.length}
                </span>
            )}
            {timerOn && !dim && (
                <TaskTimerButton
                    filePath={filePath}
                    lineNumber={sub.lineNumber}
                    title={sub.title}
                    timerMinutes={sub.timerMinutes}
                    size={ICON.xs}
                />
            )}
            {dragOn && reorderable && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-subtask__action zenith-drag-handle"
                    aria-label={t('tasks.reorder', { name: sub.title })}
                    title={t('tasks.reorderHint')}
                    {...handleProps(key)}
                >
                    <GripVertical size={ICON.xs} />
                </button>
            )}
        </div>
    );
};
