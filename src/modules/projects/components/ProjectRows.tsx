import React, { useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { openDialog } from '../../../core/openDialog';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling } from '../../../components/shared/Rolling';
import { TaskEditorModal } from '../../tasks/components/TaskEditorModal';
import { TaskStatusControl } from '../../tasks/components/taskStatusUi';
import { TaskTitle } from '../../tasks/components/TaskTitle';
import { undoClosing, useTaskActions } from '../../tasks/components/useTaskActions';
import { isClosingOf, useClosingTasks, type Closing } from '../../tasks/services/closingTasks';
import { plainTitle } from '../../tasks/services/titleLinks';
import type { Project } from '../projectsTypes';
import { filterTasksForProject } from '../services/projectParser';
import { nextStep, stepMarks } from '../services/projectRows';
import { computeProjectStats, dueLabel, startLabel } from '../services/projectStats';
import {
    placeOf,
    timelineBar,
    timelineMonths,
    type TimelineRange,
} from '../services/projectTimeline';

const pct = (share: number) => `${(share * 100).toFixed(2)}%`;

/** Past this share of the line a deadline's words no longer fit after the bar. */
const WORDS_FIT = 0.8;

export interface RowActions {
    onOpen: (project: Project) => void;
    onMenu: (project: Project, e: React.MouseEvent) => void;
    onFinish: (project: Project) => void;
}

/** The months over the rows, and the word over today's line. */
export const RowMonths: FC<{ range: TimelineRange }> = ({ range }) => {
    const t = useTranslation();
    const months = useMemo(() => timelineMonths(range), [range]);
    // Every month while they fit; every second or third on a longer line.
    const step = Math.ceil(months.length / 12);
    const locale = intlLocale(t.locale);
    return (
        <span className="zenith-prows__months" aria-hidden="true">
            {months
                .filter((_, i) => i % step === 0)
                .map((m) => (
                    <span
                        key={m.iso}
                        className="zenith-prows__month"
                        style={{ insetInlineStart: pct(m.at) }}
                    >
                        {new Date(`${m.iso}T00:00:00`)
                            .toLocaleDateString(locale, { month: 'short' })
                            .replace(/\.$/, '')}
                    </span>
                ))}
        </span>
    );
};

/** Today, down through every row. */
export const RowNow: FC<{ range: TimelineRange }> = ({ range }) => {
    const t = useTranslation();
    const at = { insetInlineStart: pct(placeOf(range, getTodayString())) };
    return (
        <div className="zenith-prows__now" aria-hidden="true">
            <div className="zenith-prows__nowscale">
                <span className="zenith-prows__nowline" style={at} />
                <span className="zenith-prows__nowword" style={at}>
                    {t('projects.timeline.today')}
                </span>
            </div>
        </div>
    );
};

/**
 * One project: what it is, how far along, the step that comes next — and where
 * it lies on the line of months all the rows share.
 *
 * The step can be ticked where it stands; struck through, it waits a moment
 * with "undo" beside it, and the one after it takes its place.
 */
export const ProjectRow: FC<
    RowActions & {
        project: Project;
        range: TimelineRange;
        dense: boolean;
        /** Off when projects are not linked to tasks: there is nothing to measure. */
        showTasks: boolean;
    }
> = ({ project: note, range, dense, showTasks, onOpen, onMenu, onFinish }) => {
    const t = useTranslation();
    const allTasks = useZenithStore((s) => s.tasks);
    const closings = useClosingTasks((s) => s.items);
    const tasks = useMemo(() => filterTasksForProject(note, allTasks), [note, allTasks]);
    // Counted here, so that a step ticked in the row moves its bar at once.
    const project = useMemo(
        () => ({ ...note, stats: computeProjectStats(tasks, note.targetDate) }),
        [note, tasks]
    );

    const closingTask = useMemo(() => {
        for (const closing of Object.values(closings)) {
            if (closing.phase !== 'held') continue;
            const task = tasks.find((x) => isClosingOf(closing, x));
            if (task) return { closing, task };
        }
        return undefined;
    }, [closings, tasks]);
    const step = closingTask?.task ?? nextStep(tasks);
    // The first step a row is drawn with is simply there; the next ones arrive.
    const first = useRef(step?.title);

    const over = project.status === 'completed' || project.status === 'archived';
    const { completedTasks, totalTasks, progressPercent } = project.stats;
    const starts = startLabel(project, t);
    const due = starts ? { text: starts, tone: '' } : dueLabel(project, t);
    const color = project.color
        ? ({ '--project-color': project.color } as CSSProperties)
        : undefined;

    return (
        <article
            className={`zenith-prow is-${project.status}`}
            style={color}
            data-row={project.id}
            onContextMenu={(e) => {
                e.preventDefault();
                onMenu(project, e);
            }}
        >
            <div className="zenith-prow__what">
                <span className="zenith-prow__icon">
                    <DynamicIcon name={project.icon ?? 'folder-kanban'} size={ICON.lg} />
                </span>
                <div className="zenith-prow__body">
                    <div className="zenith-prow__top">
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-prow__name"
                            title={project.title}
                            onClick={() => onOpen(project)}
                        >
                            <span>{project.title}</span>
                        </button>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-prow__more"
                            aria-label={t('projects.menu.label')}
                            title={t('projects.menu.label')}
                            onClick={(e) => onMenu(project, e)}
                        >
                            <MoreHorizontal size={ICON.md} />
                        </button>
                        {due && <span className={`zenith-prow__when ${due.tone}`}>{due.text}</span>}
                        {showTasks && totalTasks > 0 && (
                            <span className="zenith-prow__count">
                                <Count done={completedTasks} total={totalTasks} />
                            </span>
                        )}
                    </div>
                    {!dense && project.description && (
                        <p className="zenith-prow__about">{project.description}</p>
                    )}
                    {/* On a narrow page the line of months is not there: how far
                        along it is stands under the name. */}
                    {showTasks && !dense && totalTasks > 0 && (
                        <div className="zenith-prow__along">
                            <span className="zenith-prow__bar">
                                <i style={{ width: `${progressPercent}%` }} />
                            </span>
                            <Count done={completedTasks} total={totalTasks} />
                        </div>
                    )}
                    {showTasks && !dense && !over && (
                        <div className="zenith-prow__next">
                            {step ? (
                                <NextStep
                                    key={`${step.filePath}|${step.title}`}
                                    task={step}
                                    closing={closingTask?.closing}
                                    arrives={first.current !== step.title}
                                />
                            ) : tasks.length > 0 ? (
                                <span className="zenith-prow__done">
                                    {t('projects.card.allDone')}
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--link zenith-btn--inline"
                                        onClick={() => onFinish(project)}
                                    >
                                        {t('projects.row.finish')}
                                    </button>
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--word zenith-prow__first"
                                    onClick={() => onOpen(project)}
                                >
                                    {t('projects.row.first')}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
            <Scale project={project} tasks={tasks} range={range} due={due} onOpen={onOpen} />
        </article>
    );
};

const Count: FC<{ done: number; total: number }> = ({ done, total }) => {
    const t = useTranslation();
    // The figure that changes rolls; the words round it stand still.
    const [before, after] = t('projects.row.count', { done: '\u0000', total }).split('\u0000');
    return (
        <span className="zenith-prow__figures">
            {before}
            <Rolling value={done} />
            {after}
        </span>
    );
};

/** The project on the line of months: a bar from its start to its deadline, as far filled as it is done. */
const Scale: FC<{
    project: Project;
    tasks: readonly Task[];
    range: TimelineRange;
    due: { text: string; tone: string } | null;
    onOpen: (project: Project) => void;
}> = ({ project, tasks, range, due, onOpen }) => {
    const t = useTranslation();
    const today = getTodayString();
    if (!project.startDate && !project.targetDate) {
        return (
            <div className="zenith-prow__scale">
                <span
                    className="zenith-prow__due is-undated"
                    style={{ insetInlineStart: pct(placeOf(range, today)) }}
                >
                    {t('projects.row.undated')}
                </span>
            </div>
        );
    }
    const bar = timelineBar(project, range, today);
    const marks = stepMarks(tasks, bar, range);
    const tail = bar.late ? bar.late.end : bar.end;
    const locale = intlLocale(t.locale);
    const day = (iso: string) =>
        new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
    const span = [
        project.startDate && t('projects.sheet.from', { date: day(project.startDate) }),
        project.targetDate && t('projects.sheet.until', { date: day(project.targetDate) }),
    ]
        .filter(Boolean)
        .join(' ');
    return (
        <div className="zenith-prow__scale">
            <div className="zenith-prow__line">
                <button
                    type="button"
                    className={`zenith-btn zenith-btn--ghost zenith-prow__span ${bar.pointOnly ? 'is-point' : ''} ${bar.openEnd ? 'is-open' : ''}`}
                    style={{
                        insetInlineStart: pct(bar.start),
                        width: bar.pointOnly ? undefined : pct(bar.end - bar.start),
                    }}
                    title={span}
                    aria-label={`${project.title}: ${span}`}
                    onClick={() => onOpen(project)}
                >
                    <span className="zenith-prow__bar">
                        {!bar.pointOnly && (
                            <i style={{ width: `${project.stats.progressPercent}%` }} />
                        )}
                        {marks.map((at) => (
                            <b key={at} style={{ insetInlineStart: pct(at) }} />
                        ))}
                    </span>
                </button>
                {bar.late && (
                    <span
                        className="zenith-prow__late"
                        style={{
                            insetInlineStart: pct(bar.late.start),
                            width: pct(bar.late.end - bar.late.start),
                        }}
                    />
                )}
            </div>
            {due && (
                <span
                    className={`zenith-prow__due ${due.tone} ${tail > WORDS_FIT ? 'is-above' : ''}`}
                    style={tail > WORDS_FIT ? undefined : { insetInlineStart: pct(tail) }}
                >
                    {due.text}
                </span>
            )}
        </div>
    );
};

const NextStep: FC<{ task: Task; closing?: Closing; arrives: boolean }> = ({
    task,
    closing,
    arrives,
}) => {
    const t = useTranslation();
    const { plugin } = useApp();
    const { changeStatus, reload } = useTaskActions(task);
    // Drawn a frame before it is struck, so the line is seen to be drawn.
    const [struck, setStruck] = useState(false);
    useEffect(() => setStruck(!!closing), [closing]);
    const undo = (moment: Closing) =>
        void undoClosing(moment.key, reload, () => new Notice(t('tasks.undo.failed')));
    return (
        <div
            className={`zenith-pstep ${struck ? 'is-closed' : ''} ${arrives ? 'is-arriving' : ''}`}
        >
            <TaskStatusControl
                status={closing ? closing.snapshot.status : task.status}
                onChange={(status) => {
                    if (!closing) void changeStatus(status);
                    else if (closing.undo) undo(closing);
                }}
            />
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-pstep__name"
                title={plainTitle(task.title)}
                onClick={() =>
                    openDialog(plugin, (close) => (
                        <TaskEditorModal editTask={task} onClose={close} onSaved={reload} />
                    ))
                }
            >
                <span className="zenith-pstep__words">
                    <TaskTitle title={task.title} sourcePath={task.filePath} />
                </span>
            </button>
            {closing?.undo && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--link zenith-tline__undo"
                    aria-label={t('tasks.undo.label', { name: plainTitle(task.title) })}
                    onClick={() => undo(closing)}
                >
                    {t('tasks.undo')}
                </button>
            )}
        </div>
    );
};
