import React, { useEffect, type FC } from 'react';
import { ChevronRight } from 'lucide-react';
import { TaskItem } from './TaskItem';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { runOverdueToToday, runSpreadOverdue } from '../services/spreadRun';
import { useZenithStore } from '../../../store';
import { closedGroups, detailKey, toggleGroup } from '../services/taskViewState';
import type { SortableApi } from './useSortableRows';
import type { TaskListGroup } from './TaskList';

import { Rolling } from '../../../components/shared/Rolling';
import { ICON } from '../../../components/shared/iconSize';
/** The fold of what was closed today, as the list remembers it. */
export const CLOSED_TODAY = 'doneToday';

interface TaskGroupProps {
    group: TaskListGroup;
    /** Show the rows behind "N more". */
    onShowAll: () => void;
    sortable: SortableApi;
    /** False when the current sort derives the order, so dragging is off. */
    reorderable: boolean;
    /** Subtasks keep the file's order under any sort, so this outlives it. */
    subtasksReorderable: boolean;
    /** The rows sit under a smart group, which already says the day. */
    grouped: boolean;
    /** This group would accept the row currently being dragged. */
    droppable: boolean;
    /** The pointer is over this group's empty space / header. */
    zoneActive: boolean;
}

/**
 * TaskGroup — one page of the diary, and a drop zone.
 *
 * Its heading is the group's name in the planner's hand with the count beside
 * it, and it folds the group away; the list remembers which groups were folded
 * on this device, and what is finished starts folded. Today keeps what was
 * closed today at its foot, behind a fold of its own.
 * It holds no drag state of its own: `TaskList` owns a single registry so a
 * row can be dragged from one group into another. The whole group registers
 * as a zone, which is what lets a drop land on a heading — a folded group's
 * included — and lets an *empty* group be a destination at all.
 */
export const TaskGroup: FC<TaskGroupProps> = ({
    group,
    onShowAll,
    sortable,
    reorderable,
    subtasksReorderable,
    grouped,
    droppable,
    zoneActive,
}) => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const spreadOn = useFeature('tasks.spreadOverdue');
    const closed = useZenithStore((s) => closedGroups(s.settings.taskView).includes(group.id));
    const { dragKey, dropTarget, handleProps, registerRow, registerZone } = sortable;
    const today = group.closed ?? [];
    const todayClosed = useZenithStore((s) =>
        closedGroups(s.settings.taskView).includes(CLOSED_TODAY)
    );
    const empty = group.items.length === 0;

    // A task that has been asked for is shown: if it is in this group and the
    // group is folded away, the group opens.
    const asked = useZenithStore((s) => s.taskFocus);
    const amongClosed = !!asked && today.some((it) => detailKey(it.task) === asked);
    const holdsAsked =
        amongClosed || (!!asked && group.items.some((it) => detailKey(it.task) === asked));
    useEffect(() => {
        if (holdsAsked && closed) toggleGroup(group.id);
        if (amongClosed && todayClosed) toggleGroup(CLOSED_TODAY);
    }, [holdsAsked, amongClosed, closed, todayClosed, group.id]);

    if (empty && !droppable && today.length === 0) return null;
    // A group without a title is the flat list; it has nothing to fold by.
    const folded = !!group.title && closed && !(empty && droppable);
    const rows = group.items.slice(0, group.shown);
    const more = group.items.length - rows.length;
    const count = group.items.filter((it) => !it.closing).length;

    return (
        <section
            ref={registerZone(group.id)}
            className={`zenith-tgroup is-${group.bucket ?? 'file'} ${zoneActive ? 'is-drop-zone' : ''}`}
        >
            {group.title && (
                <button
                    type="button"
                    data-row={`head:${group.id}`}
                    className={`zenith-tgroup__head ${folded ? 'is-folded' : ''}`}
                    aria-expanded={!folded}
                    onClick={() => toggleGroup(group.id)}
                >
                    <span className="zenith-tgroup__title">{group.title}</span>
                    <span className="zenith-tgroup__count">
                        <Rolling value={count || (folded && today.length) || ''} />
                    </span>
                    {folded && (
                        <span className="zenith-tgroup__fold" aria-hidden="true">
                            {t('tasks.group.show')}
                        </span>
                    )}
                </button>
            )}
            {group.bucket === 'overdue' && !folded && count > 0 && (
                <div className="zenith-tgroup__ways">
                    {spreadOn && count > 1 && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--link zenith-tgroup__spread"
                            title={t('tasks.spread.hint')}
                            onClick={() => void runSpreadOverdue(app, plugin)}
                        >
                            {t('tasks.spread')}
                        </button>
                    )}
                    {/* These ones: what a search has left out of the list stays where it is. */}
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link"
                        onClick={() =>
                            void runOverdueToToday(
                                app,
                                plugin,
                                group.items.filter((it) => !it.closing).map((it) => it.task)
                            )
                        }
                    >
                        {t('tasks.overdue.toToday')}
                    </button>
                </div>
            )}

            {empty && droppable ? (
                <div className="zenith-tgroup__placeholder">
                    {group.hint ?? t('tasks.drop.here')}
                </div>
            ) : empty ? (
                !folded && <p className="zenith-tgroup__clear">{t('tasks.lead.clear')}</p>
            ) : (
                !folded && (
                    <div className="zenith-tgroup__rows">
                        {rows.map(({ key, task, closing }) => (
                            <TaskItem
                                key={key}
                                name={key}
                                task={task}
                                closing={closing}
                                grouped={grouped}
                                rowRef={closing ? undefined : registerRow(task.id)}
                                dragHandleProps={closing ? undefined : handleProps(task.id)}
                                dragging={dragKey === task.id}
                                dropEdge={
                                    !closing &&
                                    dropTarget?.kind === 'row' &&
                                    dropTarget.key === task.id
                                        ? dropTarget.position
                                        : null
                                }
                                reorderable={reorderable && !closing}
                                subtasksReorderable={subtasksReorderable && !closing}
                            />
                        ))}
                        {more > 0 && (
                            <button
                                type="button"
                                data-row={`more:${group.id}`}
                                className="zenith-btn zenith-btn--ghost zenith-btn--sm zenith-btn--flush zenith-tgroup__more"
                                onClick={onShowAll}
                            >
                                {t('tasks.group.more', { count: String(more) })}
                            </button>
                        )}
                    </div>
                )
            )}

            {today.length > 0 && !folded && (
                <div className="zenith-tgroup__closed">
                    <button
                        type="button"
                        data-row={`fold:${group.id}`}
                        className="zenith-btn zenith-btn--ghost zenith-btn--sm zenith-btn--flush zenith-tgroup__closedfold"
                        aria-expanded={!todayClosed}
                        onClick={() => toggleGroup(CLOSED_TODAY)}
                    >
                        <ChevronRight size={ICON.sm} />
                        {t('tasks.subtasks.done')}
                        <span className="zenith-steps__count">
                            <Rolling value={today.length} />
                        </span>
                    </button>
                    {!todayClosed &&
                        today.map(({ key, task }) => (
                            <TaskItem key={key} name={key} task={task} grouped={grouped} dayless />
                        ))}
                </div>
            )}
        </section>
    );
};
