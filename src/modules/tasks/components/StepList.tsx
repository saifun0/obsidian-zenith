import React, {
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
    type FC,
    type Ref,
} from 'react';
import { Check, ChevronRight, GripVertical, Paperclip } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { useLongPress } from '../../../core/useLongPress';
import { openFileAtLine } from '../../../core/openInVault';
import { confirmDelete } from '../../../core/ConfirmModal';
import { getTodayString } from '../../../core/dateUtils';
import type { SubTask } from '../../../store/taskSlice';
import { countSubtasks } from '../services/taskStats';
import { durationText } from '../services/taskFormat';
import { marginText, subtaskWhen } from '../services/taskMargin';
import { flatSteps, isClosed, isReady, readSteps, sinkOrder } from '../services/stepOrder';
import { linkTaskToLine } from '../services/taskLink';
import { plainTitle } from '../services/titleLinks';
import type { DropPosition } from '../services/taskMove';
import { TaskStatusControl } from './taskStatusUi';
import { TaskTimerButton } from './TaskTimerButton';
import { TaskLinkPickerModal } from './TaskLinkPickerModal';
import { TaskTitle } from './TaskTitle';
import { StepEditor } from './StepEditor';
import { showLineMenu } from './taskMenu';
import { useSortableRows, type SortableRow } from './useSortableRows';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { useSteps } from './useSteps';

import { ICON } from '../../../components/shared/iconSize';

/** More dashes than this are too thin to tell apart: the rule is one line then. */
const DASHES_MAX = 24;

/** How far along the subtasks are: a dash for each, inked as they are closed. */
export const StepProgress: FC<{ done: number; total: number }> = ({ done, total }) => {
    const t = useTranslation();
    if (total === 0) return null;
    const dashes = total <= DASHES_MAX;
    return (
        <div
            className="zenith-steps__progress"
            role="progressbar"
            aria-label={t('tasks.subtasks.progress', { done, total })}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
        >
            {dashes ? (
                Array.from({ length: total }, (_, i) => (
                    <i key={i} className={i < done ? 'is-on' : ''} />
                ))
            ) : (
                <i className="is-line">
                    <span style={{ width: `${(done / total) * 100}%` }} />
                </i>
            )}
        </div>
    );
};

/** What the window around the list can ask of it. */
export interface StepListHandle {
    /** Settles when everything ticked and edited has been written. */
    idle: () => Promise<void>;
}

interface StepListProps {
    filePath: string;
    /** The line these subtasks are under. */
    parentLine: number;
    subtasks: SubTask[];
    /** The line of a subtask to open from the start. */
    openLine?: number;
    /** Closes the task itself: offered once everything under it is done. */
    onCloseTask?: () => void;
    handle?: Ref<StepListHandle>;
}

/** One row as it is drawn. */
interface Row {
    id: string;
    sub: SubTask;
    depth: number;
    part: 'open' | 'done';
    /** Its open neighbours at its own level, for moving it by the keyboard. */
    before?: SubTask;
    after?: SubTask;
}

/**
 * A task's subtasks, in the window of the task.
 *
 * What is open stands first, in the note's order, with the line for the next
 * one under it; what is closed goes to the very bottom, under a heading that
 * folds. A subtask of a subtask goes down within its own, and a closed one
 * takes what is under it along as one row. A tap on a name opens the subtask
 * where it stands (`StepEditor`).
 *
 * Everything here is written to the note as it is done.
 */
export const StepList: FC<StepListProps> = ({
    filePath,
    parentLine,
    subtasks,
    openLine,
    onCloseTask,
    handle,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const dragOn = useFeature('tasks.dragDrop');
    const attachmentsOn = useFeature('tasks.attachments');
    const steps = useSteps(filePath, subtasks);
    const listRef = useRef<HTMLUListElement>(null);

    const [selected, setSelected] = useState<string | null>(() => {
        const sub = flatSteps(subtasks).find((s) => s.lineNumber === openLine);
        return sub ? steps.idOf(sub) : null;
    });
    const [addUnder, setAddUnder] = useState<string | null>(null);
    const [folded, setFolded] = useState(false);
    const [linking, setLinking] = useState<string | null>(null);

    useImperativeHandle(handle, () => ({ idle: steps.idle }));

    // ── What stands where ────────────────────────────

    const rows: Row[] = [];
    /** Where a line for a new subtask under another stands: after this row. */
    let addAfter: string | null = null;
    const put = (list: SubTask[], depth: number, part: Row['part'], under?: string) => {
        const open = list.filter((s) => !steps.sunk(s));
        // After the open ones, which is where what is written on it will be.
        const mark = () => {
            if (under !== undefined && under === addUnder) addAfter = rows[rows.length - 1].id;
        };
        if (open.length === 0) mark();
        for (const sub of sinkOrder(list, steps.sunk)) {
            const id = steps.idOf(sub);
            const at = open.indexOf(sub);
            rows.push({
                id,
                sub: steps.shown(sub),
                depth,
                part: steps.sunk(sub) ? 'done' : part,
                before: at > 0 ? open[at - 1] : undefined,
                after: at >= 0 ? open[at + 1] : undefined,
            });
            // A closed one is a single row, until it is opened to be looked at.
            if (!steps.sunk(sub) || selected === id) put(sub.subtasks, depth + 1, part, id);
            if (at >= 0 && at === open.length - 1) mark();
        }
    };
    put(
        subtasks.filter((s) => !steps.sunk(s)),
        0,
        'open'
    );
    const openRows = rows.splice(0);
    const closed = subtasks
        .filter((s) => steps.sunk(s))
        // The one closed last first: here by the order of the clicks, before that by the day.
        .sort(
            (a, b) =>
                steps.turn(b) - steps.turn(a) || (b.doneDate ?? '').localeCompare(a.doneDate ?? '')
        );
    for (const sub of closed) put([sub], 0, 'done');
    const doneRows = rows;
    const addDepth = ([...openRows, ...doneRows].find((r) => r.id === addUnder)?.depth ?? 0) + 1;
    const shownDone = folded ? [] : doneRows;

    const all = useMemo(() => flatSteps(subtasks), [subtasks]);
    const total = all.length;
    const done = all.filter((s) => isClosed(steps.shown(s).status)).length;
    // The ones inside count too: a subtask can be closed over open ones, and
    // "all done" beside "6 of 8" would not be true.
    const allDone = total > 0 && closed.length === subtasks.length && done === total;

    useRowMotion(
        listRef,
        [
            ...[...openRows, ...shownDone].map((r) => `${r.id}${r.part === 'done' ? '-' : ''}`),
            `|${selected}|${addUnder}|${folded}|${closed.length}|${allDone}`,
        ].join(' '),
        { folded: folded ? new Map(doneRows.map((r) => [r.id, 'fold'])) : undefined }
    );

    // ── What can be done ─────────────────────────────

    const add = (under: string | null, text: string, natural: boolean) => {
        const { journalWeekStart } = useZenithStore.getState().settings;
        const written = readSteps(text, natural ? getTodayString() : undefined, journalWeekStart);
        if (written.length === 0) return;
        void steps.write(async (writer) => {
            const line = under === null ? parentLine : steps.find(under)?.lineNumber;
            if (line === undefined) return false;
            for (const { title, fields } of written) {
                if (!(await writer.addSubtaskInFile(filePath, line, title, fields))) return false;
            }
            return true;
        }, 'tasks.error.save');
    };

    const remove = async (row: Row) => {
        const under = countSubtasks(row.sub.subtasks).total;
        if (under > 0) {
            const question = t.plural('tasks.delete.withSubtasks', under, { name: row.sub.title });
            if (!(await confirmDelete(app, question))) return;
        }
        setSelected((cur) => (cur === row.id ? null : cur));
        void steps.write(async (writer) => {
            const now = steps.find(row.id);
            return !!now && (await writer.deleteTaskInFile(filePath, now.lineNumber, now.title));
        }, 'tasks.error.delete');
    };

    const move = (source: string, target: string, position: DropPosition) =>
        void steps.write(async (writer) => {
            const from = steps.find(source);
            const to = steps.find(target);
            return (
                !!from &&
                !!to &&
                (await writer.moveTask(
                    filePath,
                    from.lineNumber,
                    filePath,
                    to.lineNumber,
                    position
                ))
            );
        }, 'tasks.error.moveSubtask');

    const sortable = useSortableRows({
        rows: openRows
            .filter((r) => r.part === 'open')
            .map((r) => ({ key: r.id, filePath, lineNumber: r.sub.lineNumber })),
        onMove: (from: SortableRow, to: SortableRow, position) => move(from.key, to.key, position),
        disabled: !dragOn,
    });

    /** One place up or down among its own level, past whatever is under the others. */
    const nudge = (row: Row, up: boolean) => {
        const next = up ? row.before : row.after;
        if (next) move(row.id, steps.idOf(next), up ? 'before' : 'after');
    };

    const renderRow = (row: Row) => (
        <React.Fragment key={row.id}>
            <StepRow
                row={row}
                filePath={filePath}
                held={steps.held(row.sub)}
                selected={selected === row.id}
                dragging={sortable.dragKey === row.id}
                dropEdge={
                    sortable.dropTarget?.kind === 'row' && sortable.dropTarget.key === row.id
                        ? sortable.dropTarget.position
                        : null
                }
                rowRef={sortable.registerRow(row.id)}
                handleProps={
                    dragOn && row.part === 'open' ? sortable.handleProps(row.id) : undefined
                }
                onNudge={dragOn && row.part === 'open' ? (up) => nudge(row, up) : undefined}
                onSelect={() => setSelected((cur) => (cur === row.id ? null : row.id))}
                onStatus={(status) => {
                    // Closed from its own editor: there is no more to say about it.
                    if (isClosed(status) && selected === row.id) setSelected(null);
                    steps.setStatus(row.sub, status);
                }}
                onUndo={() => steps.undo(row.sub)}
                onSave={(patch, details) =>
                    void steps.write(async (writer) => {
                        const now = steps.find(row.id);
                        // Deleted from under its own editor: there is nothing to save.
                        if (!now) return true;
                        return writer.updateTaskInFile(
                            filePath,
                            now.lineNumber,
                            patch,
                            now.title,
                            details(now)
                        );
                    })
                }
                onAddChild={() => setAddUnder(row.id)}
                onLinkTask={
                    attachmentsOn && !isClosed(row.sub.status)
                        ? () => setLinking(row.id)
                        : undefined
                }
                onOpen={() => void openFileAtLine(app, filePath, row.sub.lineNumber - 1)}
                onDelete={() => void remove(row)}
            />
            {addAfter === row.id && addUnder !== null && (
                <StepLine
                    key={addUnder}
                    name={`add-${addUnder}`}
                    depth={addDepth}
                    autoFocus
                    onAdd={(text, natural) => add(addUnder, text, natural)}
                    onLeave={() => setAddUnder(null)}
                />
            )}
        </React.Fragment>
    );

    const linked = linking ? steps.find(linking) : undefined;

    return (
        <>
            <StepProgress done={done} total={total} />
            {/* Takes the focus when a window opens on the list, so that the
                field below does not: on a phone that would raise the keyboard
                over a list someone came to tick. */}
            <ul className="zenith-steps" ref={listRef} tabIndex={-1} data-autofocus>
                {allDone && onCloseTask && (
                    <li className="zenith-steps__all" data-row="all">
                        <span>{t('tasks.subtasks.allDone')}</span>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline zenith-btn--sm"
                            onClick={onCloseTask}
                        >
                            <Check size={ICON.sm} />
                            {t('tasks.subtasks.closeTask')}
                        </button>
                    </li>
                )}
                {openRows.map(renderRow)}
                <StepLine
                    name="add"
                    depth={0}
                    onAdd={(text, natural) => add(null, text, natural)}
                />
                {closed.length > 0 && (
                    <li className="zenith-steps__fold" data-row="fold">
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--sm zenith-btn--flush zenith-steps__foldbtn"
                            aria-expanded={!folded}
                            onClick={() => setFolded((v) => !v)}
                        >
                            <ChevronRight size={ICON.sm} />
                            {t('tasks.subtasks.done')}
                            <span className="zenith-steps__count">{closed.length}</span>
                        </button>
                    </li>
                )}
                {shownDone.map(renderRow)}
            </ul>
            {linking && linked && (
                <TaskLinkPickerModal
                    title={t('tasks.linkPicker.titleFor', { name: plainTitle(linked.title) })}
                    excludeKey={`${filePath}:${linked.lineNumber}`}
                    existingAttachments={linked.attachments}
                    onClose={() => setLinking(null)}
                    onPick={(picked) => {
                        const id = linking;
                        setLinking(null);
                        void steps.write(async () => {
                            const now = steps.find(id);
                            return (
                                !!now &&
                                linkTaskToLine(
                                    app,
                                    useZenithStore.getState().tasks,
                                    { filePath, lineNumber: now.lineNumber, title: now.title },
                                    picked
                                )
                            );
                        });
                    }}
                />
            )}
        </>
    );
};

interface StepRowProps {
    row: Row;
    filePath: string;
    held: boolean;
    selected: boolean;
    dragging: boolean;
    dropEdge: DropPosition | null;
    rowRef: (el: HTMLElement | null) => void;
    handleProps?: ReturnType<ReturnType<typeof useSortableRows>['handleProps']>;
    onNudge?: (up: boolean) => void;
    onSelect: () => void;
    onStatus: (status: SubTask['status']) => void;
    onUndo: () => void;
    onSave: React.ComponentProps<typeof StepEditor>['onSave'];
    onAddChild: () => void;
    onLinkTask?: () => void;
    onOpen: () => void;
    onDelete: () => void;
}

/** Each line of a wrapped name draws a strike of its own — see `TaskItem`. */
const INK_PER_LINE: React.CSSProperties = {
    WebkitBoxDecorationBreak: 'clone',
    boxDecorationBreak: 'clone',
};

/** A note's first line — what a row can hold of it. */
const firstLine = (text: string) =>
    text
        .split('\n')
        .find((l) => l.trim())
        ?.trim() ?? '';

const StepRow: FC<StepRowProps> = ({
    row,
    filePath,
    held,
    selected,
    dragging,
    dropEdge,
    rowRef,
    handleProps,
    onNudge,
    onSelect,
    onStatus,
    onUndo,
    onSave,
    onAddChild,
    onLinkTask,
    onOpen,
    onDelete,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const timerOn = useFeature('tasks.timer');
    const { sub, depth, part } = row;
    const closed = isClosed(sub.status);
    const ready = isReady(sub);
    const under = countSubtasks(sub.subtasks);
    const note = !closed && sub.description ? firstLine(sub.description) : '';
    const today = getTodayString();
    const when = closed ? marginText(sub, today, t, false) : subtaskWhen(sub, today, t);

    const menu = (at: { x: number; y: number } | MouseEvent) =>
        showLineMenu(
            app,
            t,
            { ...sub, filePath },
            {
                onAddSubtask: onAddChild,
                onLinkTask,
                timer: timerOn && !closed,
                onEdit: onSelect,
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

    // Closed again from inside, the focus would fall out of the window.
    const nameRef = useRef<HTMLSpanElement>(null);
    const wasSelected = useRef(selected);
    useEffect(() => {
        const host = nameRef.current?.ownerDocument;
        if (wasSelected.current && !selected && host?.activeElement === host?.body) {
            nameRef.current?.focus({ preventScroll: true });
        }
        wasSelected.current = selected;
    }, [selected]);

    const box = (
        <TaskStatusControl status={sub.status} ready={ready} size={ICON.md} onChange={onStatus} />
    );
    const nudge = (e: React.KeyboardEvent) => {
        if (!onNudge || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        e.stopPropagation();
        onNudge(e.key === 'ArrowUp');
    };

    // What it is made of, or when it is: one thing at the end of the row, and
    // while it has just been closed, the way back instead of either.
    const tally =
        under.total === 0
            ? ''
            : part === 'done' && closed
              ? t('tasks.subtasks.inside', { count: under.total })
              : ready
                ? t('tasks.subtasks.ready')
                : t('tasks.subtasks.tally', { done: under.done, total: under.total });

    return (
        <li
            ref={rowRef}
            data-row={row.id}
            data-part={part}
            className={[
                'zenith-step',
                closed ? 'is-closed' : '',
                held ? 'is-held' : '',
                selected ? 'is-selected' : '',
                dragging ? 'is-dragging' : '',
                dropEdge ? `is-drop-${dropEdge}` : '',
            ]
                .filter(Boolean)
                .join(' ')}
            style={{ ['--step-depth' as string]: depth }}
            onKeyDown={(e) => {
                if (e.altKey) nudge(e);
            }}
        >
            {handleProps && !selected && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-drag-handle zenith-step__grip"
                    aria-label={t('tasks.reorder', { name: sub.title })}
                    title={t('tasks.reorderHint')}
                    {...handleProps}
                    onKeyDown={nudge}
                >
                    <GripVertical size={ICON.xs} />
                </button>
            )}
            {selected ? (
                <StepEditor
                    sub={sub}
                    lineKey={`${filePath}:${sub.lineNumber}`}
                    lead={box}
                    onSave={onSave}
                    onClose={onSelect}
                    onAddChild={onAddChild}
                    onDelete={onDelete}
                />
            ) : (
                <div className="zenith-step__line" onContextMenu={press.onContextMenu}>
                    {box}
                    <span
                        ref={nameRef}
                        className="zenith-step__name"
                        role="button"
                        tabIndex={0}
                        aria-expanded={false}
                        onClick={() => {
                            if (!press.swallowClick()) onSelect();
                        }}
                        onKeyDown={(e) => {
                            if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
                            e.preventDefault();
                            onSelect();
                        }}
                        onPointerDown={press.onPointerDown}
                        onPointerMove={press.onPointerMove}
                        onPointerUp={press.onPointerUp}
                        onPointerCancel={press.onPointerCancel}
                    >
                        <span className="zenith-step__words">
                            {/* Inline, so each line of a long name is struck through. */}
                            <span className="zenith-step__ink" style={INK_PER_LINE}>
                                <TaskTitle title={sub.title} sourcePath={filePath} />
                            </span>
                        </span>
                        {note && <span className="zenith-step__note">{note}</span>}
                    </span>
                    {held ? (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--link zenith-btn--inline zenith-step__undo"
                            aria-label={t('tasks.undo.label', { name: sub.title })}
                            onClick={onUndo}
                        >
                            {t('tasks.undo')}
                        </button>
                    ) : (
                        <>
                            {/* First, so that coming up it moves nothing at the edge. */}
                            {timerOn && !closed && (
                                <TaskTimerButton
                                    filePath={filePath}
                                    lineNumber={sub.lineNumber}
                                    title={sub.title}
                                    timerMinutes={sub.timerMinutes}
                                    size={ICON.xs}
                                />
                            )}
                            {!closed && timerOn && sub.spentMinutes !== undefined && (
                                <span className="zenith-step__end">
                                    {durationText(sub.spentMinutes, t)}
                                </span>
                            )}
                            {!closed && !!sub.attachments?.length && (
                                <span
                                    className="zenith-step__end"
                                    title={t('tasks.editor.attachments')}
                                >
                                    <Paperclip size={ICON.xs} />
                                    {sub.attachments.length}
                                </span>
                            )}
                            {tally && (
                                <span className={`zenith-step__end ${ready ? 'is-ready' : ''}`}>
                                    {tally}
                                </span>
                            )}
                            {when.text && (
                                <span className={`zenith-step__when is-${when.tone}`}>
                                    {when.text}
                                </span>
                            )}
                        </>
                    )}
                </div>
            )}
        </li>
    );
};

/**
 * The line the next subtask is written on. Enter writes it and leaves the line
 * ready; a pasted list becomes a subtask for each of its lines. A day or an
 * hour in the words is shown at the end of the line as it will be written, and
 * a tap there takes the reading back.
 */
const StepLine: FC<{
    name: string;
    depth: number;
    autoFocus?: boolean;
    onAdd: (text: string, natural: boolean) => void;
    /** Left empty: a line opened under a subtask goes away again. */
    onLeave?: () => void;
}> = ({ name, depth, autoFocus, onAdd, onLeave }) => {
    const t = useTranslation();
    const natural = useFeature('tasks.naturalInput');
    const weekStart = useZenithStore((s) => s.settings.journalWeekStart);
    const [text, setText] = useState('');
    const [literal, setLiteral] = useState(false);
    const today = getTodayString();
    const reads = natural && !literal;
    const fields = reads && text ? readSteps(text, today, weekStart)[0]?.fields : undefined;
    const when = fields
        ? subtaskWhen(
              {
                  status: 'todo',
                  dueDate: fields.dueDate ?? undefined,
                  dueTime: fields.dueTime ?? undefined,
              },
              today,
              t
          ).text
        : '';

    const reset = () => {
        setText('');
        setLiteral(false);
    };
    const submit = () => {
        if (text.trim()) onAdd(text, reads);
        reset();
    };

    return (
        <li
            className="zenith-step zenith-step--add"
            data-row={name}
            style={{ ['--step-depth' as string]: depth }}
        >
            <div className="zenith-step__line">
                <span className="zenith-step__ring" aria-hidden="true" />
                <input
                    className="zenith-step__input"
                    value={text}
                    autoFocus={autoFocus}
                    placeholder={t('tasks.subtasks.write')}
                    aria-label={t('tasks.subtasks.write')}
                    autoComplete="off"
                    enterKeyHint="done"
                    onChange={(e) => {
                        setText(e.target.value);
                        if (!e.target.value) setLiteral(false);
                    }}
                    onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text');
                        if (!/\S[^\S\n]*\r?\n\s*\S/.test(pasted)) return;
                        e.preventDefault();
                        // What was typed before the list goes in with its first line.
                        onAdd(text + pasted, reads);
                        reset();
                    }}
                    onBlur={() => {
                        submit();
                        onLeave?.();
                    }}
                    onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                            e.preventDefault();
                            submit();
                        } else if (e.key === 'Escape' && (text || onLeave)) {
                            // The first Escape empties the line; the next closes the window.
                            e.preventDefault();
                            e.stopPropagation();
                            reset();
                            if (!text) onLeave?.();
                        }
                    }}
                />
                {when && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link zenith-btn--inline zenith-step__read"
                        title={t('tasks.quick.literal')}
                        // Not at the cost of the field: leaving it writes the line.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setLiteral(true)}
                    >
                        {when}
                    </button>
                )}
            </div>
        </li>
    );
};
