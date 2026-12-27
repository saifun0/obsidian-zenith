import React, { useMemo, useRef, useState, type FC } from 'react';
import { TaskFailed } from './TaskFailed';
import { ChevronRight } from 'lucide-react';
import { Notice } from 'obsidian';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { getTodayString } from '../../../core/dateUtils';
import { openDialog } from '../../../core/openDialog';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling } from '../../../components/shared/Rolling';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { isClosingOf, useClosingTasks, type Closing } from '../services/closingTasks';
import { marginText } from '../services/taskMargin';
import { lineUp, type Lined } from '../services/taskLines';
import { plainTitle } from '../services/titleLinks';
import { TaskStatusControl } from './taskStatusUi';
import { quotaShown } from '../services/taskHours';
import { QuotaTally } from './QuotaTally';
import { TaskTitle } from './TaskTitle';
import { TaskEditorModal } from './TaskEditorModal';
import { undoClosing, useTaskActions } from './useTaskActions';

interface TaskLinesProps {
    tasks: readonly Task[];
    /** The day the list is of: under it the margin says only the hour. */
    day: string;
    /** How many open ones stand before "3 more". */
    limit?: number;
    /** Said when there are none at all. */
    empty?: string;
    /** The tasks stand as they were given, not by the clock. */
    asGiven?: boolean;
    /** What "3 more" does, where the rest is in another place. Without it the rest unfolds here. */
    onMore?: () => void;
    /** Each line ends in what it belongs to: its first tag, or the hours it asks for. */
    tagged?: boolean;
}

/**
 * The tasks of one day, wherever a day is shown beside something else — the
 * journal, a project, the end of the day.
 *
 * The rows are the ones the calendar and the Tasks page have: the hour in the
 * margin, the ink circle, the words. One that is closed waits where it was
 * with "undo" beside it, then goes down under "Done".
 */
export const TaskLines: FC<TaskLinesProps> = ({
    tasks,
    day,
    limit,
    empty,
    asGiven,
    tagged,
    onMore,
}) => {
    const t = useTranslation();
    const closings = useClosingTasks((s) => s.items);
    const [all, setAll] = useState(false);
    const [doneOpen, setDoneOpen] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);

    const { open, done } = useMemo(() => {
        const held = Object.values(closings).filter((c) => c.phase === 'held');
        return lineUp(tasks, (task) => held.some((c) => isClosingOf(c, task)), asGiven);
    }, [tasks, closings, asGiven]);
    const closingOf = (task: Task) =>
        Object.values(closings).find((c) => c.phase === 'held' && isClosingOf(c, task));

    const shown = all || !limit || open.length <= limit + 1 ? open : open.slice(0, limit);
    const more = open.length - shown.length;

    useRowMotion(
        listRef,
        [...shown.map((r) => r.name), '/', ...(doneOpen ? done.map((r) => r.name) : [])].join(' '),
        {
            folded: useMemo(
                () => new Map(doneOpen ? [] : done.map((r) => [r.name, 'done'] as const)),
                [done, doneOpen]
            ),
        }
    );

    const row = ({ task, name }: Lined, part: 'open' | 'done') => (
        <TaskLine
            key={name}
            task={task}
            name={name}
            part={part}
            day={day}
            tagged={tagged}
            closing={part === 'open' ? closingOf(task) : undefined}
        />
    );

    if (open.length + done.length === 0) {
        return empty ? <p className="zenith-tlines__empty">{empty}</p> : null;
    }
    return (
        <div className="zenith-tlines" ref={listRef}>
            <ul>{shown.map((r) => row(r, 'open'))}</ul>
            {more > 0 && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-tlines__more"
                    data-row="more"
                    onClick={onMore ?? (() => setAll(true))}
                >
                    {t('tasks.lines.more', { count: more })}
                </button>
            )}
            {done.length > 0 && (
                <>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word zenith-tlines__fold"
                        aria-expanded={doneOpen}
                        data-row="done"
                        onClick={() => setDoneOpen(!doneOpen)}
                    >
                        <ChevronRight size={ICON.sm} />
                        {t('tasks.lines.done')} <Rolling value={done.length} />
                    </button>
                    {doneOpen && <ul>{done.map((r) => row(r, 'done'))}</ul>}
                </>
            )}
        </div>
    );
};

const TaskLine: FC<{
    task: Task;
    name: string;
    part: 'open' | 'done';
    day: string;
    tagged?: boolean;
    closing?: Closing;
}> = ({ task, name, part, day, tagged, closing }) => {
    const t = useTranslation();
    const { plugin } = useApp();
    const { changeStatus, reload } = useTaskActions(task);
    const closed = part === 'done' || !!closing;
    // The list says the day, and "Done" says it is done: what is left to say
    // is the hour, or the day a late one was due.
    const today = getTodayString();
    const elsewhere = !closed && !!task.dueDate && task.dueDate !== day;
    const late = elsewhere && (task.dueDate as string) < today;
    const when = elsewhere
        ? marginText({ ...task, dueTime: undefined }, today, t, false).text
        : (task.dueTime ?? '');
    const goalTag = useZenithStore((s) => s.settings.tasksGoalTag);
    const hours = quotaShown(task.target, useFeature('tasks.timer'));
    const tag = tagged
        ? task.tags.find((x) => x !== goalTag && !x.startsWith(`${goalTag}/`))
        : undefined;

    return (
        <li
            className={[
                'zenith-tline',
                closed ? 'is-closed' : '',
                !closed && (task.priority === 'high' || task.priority === 'urgent')
                    ? 'is-heavy'
                    : '',
            ]
                .filter(Boolean)
                .join(' ')}
            data-row={name}
            data-part={part}
        >
            <span className={`zenith-tline__when ${late ? 'is-late' : ''}`}>{when}</span>
            <span className="zenith-tline__mark">
                <TaskStatusControl
                    status={closing ? closing.snapshot.status : task.status}
                    onChange={(status) => {
                        if (closing) {
                            // Until the note is written there is nothing to put back.
                            if (!closing.undo) return;
                            void undoClosing(closing.key, reload, () => {
                                new Notice(t('tasks.undo.failed'));
                            });
                        } else void changeStatus(status);
                    }}
                />
            </span>
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tline__name"
                title={plainTitle(task.title)}
                onClick={() =>
                    openDialog(plugin, (close) => (
                        <TaskEditorModal editTask={task} onClose={close} onSaved={reload} />
                    ))
                }
            >
                <span className="zenith-tline__words">
                    <TaskTitle title={task.title} sourcePath={task.filePath} />
                </span>
            </button>
            <TaskFailed
                task={task}
                onAgain={(status) => void changeStatus(status)}
                onReload={() => void reload()}
            />
            {tagged && !closed && hours ? (
                <QuotaTally item={task} />
            ) : (
                tag && !closing && <span className="zenith-tline__tag">#{tag}</span>
            )}
            {closing?.undo && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--link zenith-tline__undo"
                    aria-label={t('tasks.undo.label', { name: plainTitle(task.title) })}
                    onClick={() =>
                        void undoClosing(closing.key, reload, () => {
                            new Notice(t('tasks.undo.failed'));
                        })
                    }
                >
                    {t('tasks.undo')}
                </button>
            )}
        </li>
    );
};
