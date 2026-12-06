import React, { type FC } from 'react';
import { ChevronDown, MoreHorizontal, Plus } from 'lucide-react';
import { useTranslation } from '../../../core/i18n';
import { Meter, Popover, usePopover } from '../../../components/shared';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { PROJECT_STATUSES, type Project, type ProjectStatus } from '../projectsTypes';
import { dueLabel, startLabel } from '../services/projectStats';
import { TaskStatusControl } from '../../tasks/components/taskStatusUi';
import type { Task } from '../../../store/taskSlice';
import type { TaskStatus } from '../../../core/constants';
import { TaskTitle } from '../../tasks/components/TaskTitle';

import { ICON } from '../../../components/shared/iconSize';
/** Priorities worth a word on the card. The other three are the ordinary case. */
const LOUD_PRIORITIES = new Set(['urgent', 'high']);

const MENU_WIDTH = 220;
const MENU_HEIGHT = 272;

export interface ProjectCardProps {
    project: Project;
    tasks: Task[];
    expanded?: boolean;
    onToggleTasks?: () => void;
    onOpenNote?: () => void;
    onEdit?: () => void;
    onStatus?: (status: ProjectStatus) => void;
    onAddTask?: () => void;
    onTaskStatus?: (task: Task, next: TaskStatus) => void;
    /** Show the project's folder in the file tree. Only for a project that has one. */
    onReveal?: () => void;
    /** Give a project that is a note by itself a folder of its own. */
    onMoveToFolder?: () => void;
    /**
     * Draw the tasks: the meter, the count and the list. Off when projects
     * are not linked to tasks at all — progress is counted in tasks, so there
     * would be nothing to measure.
     */
    showTasks?: boolean;
}

/**
 * One project.
 *
 * Lifted out of `ProjectsApp`, where it was ninety lines of JSX inside a
 * `.map()`, for two reasons that arrived together: it needed a menu of its
 * own, and the form needed to draw one as a preview (it no longer does: the
 * sheet that replaced the form is drawn as the card is).
 *
 * Four fields the note has always carried are finally on it. `icon`, `color`,
 * `description` and `startDate` were parsed, typed and stored, and rendered by
 * nothing — every project in a real vault had them filled in and the interface
 * showed none of it. The colour arrives as a custom property, so the stripe
 * and the icon tint are one decision in one place; the description is clamped
 * to a line because it is a subtitle, not prose; and the start date shows only
 * while the project has not started, which is the only time it says anything.
 */
export const ProjectCard: FC<ProjectCardProps> = ({
    project,
    tasks,
    expanded = false,
    onToggleTasks,
    onOpenNote,
    onEdit,
    onStatus,
    onAddTask,
    onTaskStatus,
    onReveal,
    onMoveToFolder,
    showTasks = true,
}) => {
    const t = useTranslation();
    // What is in the project's folder beside its main note: "3 notes · 2 files".
    const stuff = [
        project.notes > 0 && t.plural('projects.card.notes', project.notes),
        project.files > 0 && t.plural('projects.card.files', project.files),
    ].filter(Boolean);

    const next = nextStep(tasks);
    // Behind "N more": what is still open, in the note's order, then what is
    // done — a finished task is not where the eye should land first.
    const isOver = (task: Task) => task.status === 'done' || task.status === 'cancelled';
    const rest = [
        ...tasks.filter((task) => task !== next && !isOver(task)),
        ...tasks.filter(isOver),
    ];
    const due = dueLabel(project, t);
    const starts = startLabel(project, t);
    const loud = LOUD_PRIORITIES.has(project.priority);

    return (
        <article
            className="zenith-project-card"
            // Undefined rather than an empty string: an unset custom property
            // falls through to the stylesheet's own default, an empty one
            // resolves to nothing and takes the stripe with it.
            style={
                project.color
                    ? ({ '--project-color': project.color } as React.CSSProperties)
                    : undefined
            }
        >
            <div className="zenith-project-card__top">
                {project.icon && (
                    <DynamicIcon
                        name={project.icon}
                        size={ICON.md}
                        className="zenith-project-card__icon"
                    />
                )}

                <a
                    className="zenith-project-card__title"
                    href="#"
                    title={t('projects.card.openNote')}
                    onClick={(e) => {
                        e.preventDefault();
                        onOpenNote?.();
                    }}
                >
                    {project.title}
                </a>

                {due && <span className={`zenith-project-due ${due.tone}`}>{due.text}</span>}

                <ProjectMenu
                    project={project}
                    onEdit={onEdit}
                    onOpenNote={onOpenNote}
                    onStatus={onStatus}
                    onReveal={onReveal}
                    onMoveToFolder={onMoveToFolder}
                />
            </div>

            {project.description && (
                <p className="zenith-project-card__desc">{project.description}</p>
            )}

            <div className="zenith-project-card__meta">
                <span className={`zenith-project-state zenith-project-state--${project.status}`}>
                    {t(`projects.state.${project.status}`)}
                </span>
                {loud && (
                    <span
                        className={`zenith-project-prio zenith-project-prio--${project.priority}`}
                    >
                        {t(`priority.${project.priority}`)}
                    </span>
                )}
                {starts && <span className="zenith-project-card__starts">{starts}</span>}
                {project.tags.map((tag) => (
                    <span key={tag} className="zenith-project-tag">
                        #{tag}
                    </span>
                ))}
                {/* The way into the folder, said as what is in it. An empty
                    folder says nothing here; the menu still shows it. */}
                {project.folderPath && stuff.length > 0 && (
                    <button
                        type="button"
                        className="zenith-project-card__stuff"
                        title={t('projects.card.reveal')}
                        onClick={onReveal}
                    >
                        {stuff.join(' · ')}
                    </button>
                )}
            </div>

            {showTasks && (
                <div className="zenith-project-card__meter">
                    <Meter percent={project.stats.progressPercent} />
                    <span className="zenith-project-card__count">
                        {project.stats.completedTasks} / {project.stats.totalTasks}
                    </span>
                </div>
            )}

            {showTasks && (
                <div className="zenith-project-card__tasks">
                    {/* What to do next, as a task that can be ticked where it
                        stands; the rest behind "N more". The line used to be
                        "⌄ 6 tasks" — the count the meter above already gave,
                        with the one thing worth knowing a click away. */}
                    <div className="zenith-project-card__next">
                        {next && <TaskRow task={next} onTaskStatus={onTaskStatus} next />}
                        {!next && tasks.length === 0 && (
                            <span className="zenith-project-card__noTasks">
                                {t('projects.tasks.noTasks')}
                            </span>
                        )}
                        {/* With nothing left open, "every task is done" is
                            itself the way to see them. */}
                        {rest.length > 0 && (
                            <button
                                type="button"
                                className={`zenith-project-card__toggle ${expanded ? 'is-open' : ''}${
                                    next ? '' : ' is-all'
                                }`}
                                aria-expanded={expanded}
                                onClick={onToggleTasks}
                            >
                                {next
                                    ? t('projects.card.moreN', { count: rest.length })
                                    : t('projects.card.allDone')}
                                <ChevronDown size={ICON.sm} />
                            </button>
                        )}
                        {/* Beside the tasks rather than up in the header. The
                            header's one control is the title, which opens the
                            note; a second thing to press next to it turns
                            "open this project" into a choice. */}
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--fine zenith-project-card__add"
                            onClick={onAddTask}
                            title={t('projects.card.addTask')}
                            aria-label={t('projects.card.addTask')}
                        >
                            <Plus size={ICON.sm} />
                        </button>
                    </div>

                    {expanded && rest.length > 0 && (
                        <ul className="zenith-project-card__task-list">
                            {rest.map((task) => (
                                <TaskRow key={task.id} task={task} onTaskStatus={onTaskStatus} />
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </article>
    );
};

/**
 * The task to do next: the one already started, or else the first not done,
 * in the order the note lists them — which is the order the author wrote the
 * steps in.
 */
export function nextStep(tasks: readonly Task[]): Task | undefined {
    return (
        tasks.find((task) => task.status === 'in-progress') ??
        tasks.find((task) => task.status === 'todo')
    );
}

/** One task on the card, with the tasks module's own control, menu and all. */
const TaskRow: FC<{
    task: Task;
    onTaskStatus?: (task: Task, next: TaskStatus) => void;
    /** The next step, drawn in the text's colour rather than muted. */
    next?: boolean;
}> = ({ task, onTaskStatus, next = false }) => {
    const Row = next ? 'div' : 'li';
    return (
        <Row
            className={[
                'zenith-project-task-item',
                task.status === 'done' || task.status === 'cancelled' ? 'is-done' : '',
                next ? 'is-next' : '',
            ]
                .filter(Boolean)
                .join(' ')}
        >
            <TaskStatusControl
                status={task.status}
                size={ICON.md}
                onChange={(status) => onTaskStatus?.(task, status)}
            />
            <span className="zenith-project-task-text">
                <TaskTitle title={task.title} sourcePath={task.filePath} />
            </span>
        </Row>
    );
};

/**
 * Everything the card can do that is not "open me".
 *
 * A menu rather than a row of icons, because the list is already four items
 * long and half of them are words. A menu rather than a hover affordance,
 * because this view opens on a phone too and there is no hover there; a menu
 * rather than a right-click, because nothing on screen would say so.
 *
 * Deleting is not here: it is in the project's sheet, at the bottom, behind a
 * question, and to the trash the vault is set to use. A menu item one slip
 * away from "Edit" is the wrong place for it.
 */
const ProjectMenu: FC<{
    project: Project;
    onEdit?: () => void;
    onOpenNote?: () => void;
    onStatus?: (status: ProjectStatus) => void;
    onReveal?: () => void;
    onMoveToFolder?: () => void;
}> = ({ project, onEdit, onOpenNote, onStatus, onReveal, onMoveToFolder }) => {
    const t = useTranslation();
    const menu = usePopover();

    return (
        <>
            <button
                {...menu.anchorProps}
                type="button"
                className="zenith-btn zenith-btn--fine zenith-project-card__menu"
                onClick={menu.toggle}
                aria-label={t('projects.menu.label')}
                title={t('projects.menu.label')}
            >
                <MoreHorizontal size={ICON.md} />
            </button>
            <Popover
                anchor={menu.anchor}
                open={menu.open}
                onClose={menu.close}
                width={MENU_WIDTH}
                height={MENU_HEIGHT}
                align="end"
                label={t('projects.menu.label')}
            >
                <button
                    type="button"
                    role="menuitem"
                    className="zenith-pop__item"
                    onClick={() => {
                        menu.close();
                        onEdit?.();
                    }}
                >
                    {t('projects.menu.edit')}
                </button>
                <button
                    type="button"
                    role="menuitem"
                    className="zenith-pop__item"
                    onClick={() => {
                        menu.close();
                        onOpenNote?.();
                    }}
                >
                    {t('projects.menu.open')}
                </button>
                {/* One or the other: a project that is a folder can be shown
                    in the file tree, one that is a note by itself can be given
                    a folder. */}
                <button
                    type="button"
                    role="menuitem"
                    className="zenith-pop__item"
                    onClick={() => {
                        menu.close();
                        if (project.folderPath) onReveal?.();
                        else onMoveToFolder?.();
                    }}
                >
                    {t(project.folderPath ? 'projects.menu.reveal' : 'projects.menu.toFolder')}
                </button>

                {/* The status changes far more often than anything else about
                    a project — every project ends by becoming one of these —
                    and a form is too many steps for saying "done". Archiving
                    is on this list rather than beside it for the same reason
                    it does not move the file: it is a status and nothing more,
                    and moving the note would break the wikilinks that make its
                    tasks its own. */}
                <div className="zenith-pop__label">{t('projects.menu.status')}</div>
                {PROJECT_STATUSES.map((s) => (
                    <button
                        key={s}
                        type="button"
                        role="menuitem"
                        className={`zenith-pop__item${s === project.status ? ' is-active' : ''}`}
                        onClick={() => {
                            menu.close();
                            onStatus?.(s);
                        }}
                    >
                        <span className={`zenith-project-state zenith-project-state--${s}`}>
                            {t(`projects.state.${s}`)}
                        </span>
                    </button>
                ))}
            </Popover>
        </>
    );
};
