import React, { useCallback, useMemo, useState, type FC } from 'react';
import { ChartGantt, ChevronDown, Plus } from 'lucide-react';
import { ICON } from '../../../components/shared/iconSize';
import { Notice, TFile } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { PromptModal } from '../../../core/PromptModal';
import type { Project, ProjectStatus } from '../projectsTypes';
import { filterTasksForProject } from '../services/projectParser';
import { ProjectWriter } from '../services/projectWriter';
import { moveProjectIntoFolder, revealFolder } from '../services/projectFolders';
import { openProjectSheet } from '../openProjectSheet';
import { ProjectCard } from './ProjectCard';
import { ProjectTimeline } from './ProjectTimeline';
import { TaskWriter } from '../../tasks/services/taskWriter';
import { useFeature } from '../../../core/useFeature';
import { PageHead } from '../../../components/shared';
import { SearchField } from '../../../components/ui/fields';
import type { Task } from '../../../store/taskSlice';
import type { TaskStatus } from '../../../core/constants';
import { PageEmpty } from '../../../components/shared/PageEmpty';

/**
 * Sort projects the way the dashboard widget already sorts them.
 *
 * The grid used to render them in whatever order the parser produced, which is
 * the folder's alphabetical order — while the widget six inches away put the
 * nearest deadline first and explained in a comment why an undated project is
 * not urgent but undated. Two orders for one set of data in one plugin is not
 * a preference, it is a bug that nobody had written down.
 */
export function sortProjects(projects: Project[]): Project[] {
    return [...projects].sort((a, b) => {
        const x = a.stats.daysRemaining;
        const y = b.stats.daysRemaining;
        if (x !== undefined && y !== undefined && x !== y) return x - y;
        if (x !== undefined && y === undefined) return -1;
        if (x === undefined && y !== undefined) return 1;
        return a.title.localeCompare(b.title);
    });
}

/** The groups the page is read in, top to bottom. */
export type ProjectGroupId = 'doing' | 'paused' | 'completed' | 'archived';

const GROUPS: ReadonlyArray<{ id: ProjectGroupId; statuses: readonly ProjectStatus[] }> = [
    { id: 'doing', statuses: ['active', 'in-progress'] },
    { id: 'paused', statuses: ['paused'] },
    { id: 'completed', statuses: ['completed'] },
    { id: 'archived', statuses: ['archived'] },
];

/** Groups that start folded: what is over is there to be found, not read. */
export const FOLDED_GROUPS: ReadonlySet<ProjectGroupId> = new Set(['completed', 'archived']);

/**
 * The projects by where they stand: under way, paused, finished, archived.
 *
 * The page was one grid sorted by deadline with six status tabs over it, and
 * the deadline sort knew nothing of status — on "All", a marathon run in
 * September sat first because its date was the earliest. Grouping says the
 * status once, as a heading, and lets the deadline order only what is still
 * being done; what is over is ordered by when it was last touched, the most
 * recent first. Empty groups are left out.
 */
export function groupProjects(
    projects: Project[]
): Array<{ id: ProjectGroupId; projects: Project[] }> {
    return GROUPS.map((group) => {
        const mine = projects.filter((p) => group.statuses.includes(p.status));
        const over = FOLDED_GROUPS.has(group.id);
        return {
            id: group.id,
            projects: over
                ? [...mine].sort(
                      (a, b) => (b.mtime ?? 0) - (a.mtime ?? 0) || a.title.localeCompare(b.title)
                  )
                : sortProjects(mine),
        };
    }).filter((group) => group.projects.length > 0);
}

export const ProjectsApp: FC = () => {
    const t = useTranslation();
    const { app, plugin } = useApp();

    const projects = useZenithStore((s) => s.projects);
    const tasks = useZenithStore((s) => s.tasks);
    const linksOn = useFeature('projects.taskLinks');
    const searchQuery = useZenithStore((s) => s.projectSearchQuery);
    const setSearchQuery = useZenithStore((s) => s.setProjectSearchQuery);
    const setTaskStatus = useZenithStore((s) => s.setTaskStatus);

    const [expanded, setExpanded] = useState<Record<string, boolean>>({});

    const searching = searchQuery.trim().length > 0;
    const groups = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const matching = projects.filter(
            (p) =>
                !q ||
                p.title.toLowerCase().includes(q) ||
                (p.description ?? '').toLowerCase().includes(q) ||
                p.tags.some((tag) => tag.toLowerCase().includes(q))
        );
        return groupProjects(matching);
    }, [projects, searchQuery]);

    // The same projects on a line of months, in place of the cards.
    const [timeline, setTimeline] = useState(false);

    // Which groups are open, where the reader has said; the rest as they start.
    const [opened, setOpened] = useState<Partial<Record<ProjectGroupId, boolean>>>({});
    // A search opens everything: a match folded away is a match not found.
    const isOpen = (id: ProjectGroupId) => searching || (opened[id] ?? !FOLDED_GROUPS.has(id));

    const summary = useMemo(() => {
        const active = projects.filter(
            (p) => p.status === 'active' || p.status === 'in-progress'
        ).length;
        const totalTasks = projects.reduce((n, p) => n + p.stats.totalTasks, 0);
        const doneTasks = projects.reduce((n, p) => n + p.stats.completedTasks, 0);
        return { total: projects.length, active, totalTasks, doneTasks };
    }, [projects]);

    const openNote = useCallback(
        (project: Project) => {
            void app.workspace.openLinkText(project.filePath, '', false);
        },
        [app]
    );

    /** The project's folder in the file tree; its note, where there is no tree to show it in. */
    const reveal = useCallback(
        (project: Project) => {
            if (!project.folderPath || !revealFolder(app, project.folderPath)) openNote(project);
        },
        [app, openNote]
    );

    const openForm = useCallback(
        (project?: Project) => openProjectSheet(plugin, project),
        [plugin]
    );

    const changeProjectStatus = useCallback(
        async (project: Project, status: ProjectStatus) => {
            const file = app.vault.getAbstractFileByPath(project.filePath);
            if (!(file instanceof TFile)) return;
            try {
                await new ProjectWriter(app).setStatus(file, status);
            } catch (err) {
                console.error('Zenith: failed to change the project status:', err);
                new Notice(t('projects.notice.saveFailed'));
            }
        },
        [app, t]
    );

    /**
     * A task, written into the project's own note.
     *
     * Straight into the note rather than into the inbox with a link back,
     * because the note is the least ambiguous of the ways a task can belong to
     * a project — no wikilink to keep pointing at the right file, nothing to
     * break when the project is renamed. `addTask` aims at the template's
     * tasks heading and falls back to the end of the file, which is where a
     * project whose heading was renamed or translated will collect them.
     */
    const addTask = useCallback(
        async (project: Project) => {
            const title = await new PromptModal(app, {
                title: t('projects.card.addTask.title'),
                placeholder: t('projects.card.addTask.placeholder'),
                confirmText: t('projects.card.addTask'),
                cancelText: t('projects.form.cancel'),
            }).ask();
            if (!title?.trim()) return;

            try {
                await new TaskWriter(app).addTask(
                    '',
                    { title: title.trim(), priority: 'none', tags: [] },
                    { filePath: project.filePath, heading: t('projects.template.tasks') }
                );
                new Notice(t('projects.notice.taskAdded'));
            } catch (err) {
                console.error('Zenith: failed to add the task:', err);
                new Notice(t('projects.notice.taskFailed'));
            }
        },
        [app, t]
    );

    /**
     * A checkbox here used to flip between done and not-done, so the two
     * statuses in the middle — in progress, cancelled — could be seen on a
     * project card but only set somewhere else. It is the tasks module's own
     * control now, with the tasks module's own menu, and all four are one
     * click away wherever a task is drawn.
     */
    const changeTaskStatus = useCallback(
        async (task: Task, next: TaskStatus) => {
            if (next === task.status) return;
            const prev = task.status;
            setTaskStatus(task.id, next);
            if (!task.filePath) return;
            try {
                const ok = await new TaskWriter(app).setStatusInFile(
                    task.filePath,
                    task.lineNumber,
                    next,
                    task.title
                );
                if (!ok) {
                    setTaskStatus(task.id, prev);
                    new Notice(t('projects.notice.taskFailed'));
                }
            } catch (err) {
                console.error('Zenith: failed to update task:', err);
                setTaskStatus(task.id, prev);
            }
        },
        [app, setTaskStatus, t]
    );

    return (
        // The shell exists only to be measured: a container query cannot size
        // the element that declares the container, so the padding that has to
        // shrink on a phone lives one level in.
        <div className="zenith-projects-shell">
            <div className="zenith-projects">
                {/* The four figures were four bordered boxes across the top of the
                view — ninety pixels to say "6 projects" above a grid of six
                projects. They are the line under the title now, in the one
                head every view is built from. */}
                <PageHead
                    title={t('projects.title')}
                    tally={
                        summary.total === 0
                            ? []
                            : [
                                  t('projects.summary.total', { count: summary.total }),
                                  t('projects.summary.active', { count: summary.active }),
                                  linksOn &&
                                      t('projects.summary.tasks', {
                                          done: summary.doneTasks,
                                          total: summary.totalTasks,
                                      }),
                              ]
                    }
                    tools={[
                        {
                            id: 'timeline',
                            icon: ChartGantt,
                            glyph: 'gantt-chart',
                            label: t('projects.timeline.toggle'),
                            pressed: timeline,
                            onClick: () => setTimeline((on) => !on),
                        },
                        {
                            id: 'new',
                            icon: Plus,
                            glyph: 'plus',
                            label: t('projects.new'),
                            onClick: () => openForm(),
                        },
                    ]}
                />

                <div className="zenith-projects__controls">
                    <SearchField
                        className="zenith-projects__search-box"
                        value={searchQuery}
                        onChange={setSearchQuery}
                        placeholder={t('projects.search')}
                    />
                </div>

                {timeline && groups.length > 0 ? (
                    <ProjectTimeline
                        projects={groups.flatMap((group) => group.projects)}
                        onOpenNote={openNote}
                        onEdit={(project) => openForm(project)}
                    />
                ) : groups.length === 0 ? (
                    <PageEmpty
                        lead={t(summary.total ? 'projects.empty.title' : 'projects.empty.fresh')}
                        hint={summary.total ? undefined : t('projects.empty.freshHint')}
                    />
                ) : (
                    groups.map((group) => {
                        const open = isOpen(group.id);
                        const folds = FOLDED_GROUPS.has(group.id) && !searching;
                        return (
                            <section
                                key={group.id}
                                className={`zenith-projects__group${open ? '' : ' is-folded'}`}
                            >
                                <h2 className="zenith-projects__group-title">
                                    {folds ? (
                                        <button
                                            type="button"
                                            className="zenith-projects__fold"
                                            aria-expanded={open}
                                            onClick={() =>
                                                setOpened((prev) => ({
                                                    ...prev,
                                                    [group.id]: !open,
                                                }))
                                            }
                                        >
                                            {t(`projects.group.${group.id}`)}
                                            <span className="zenith-projects__group-count">
                                                {group.projects.length}
                                            </span>
                                            <ChevronDown
                                                size={ICON.sm}
                                                className="zenith-projects__fold-mark"
                                            />
                                        </button>
                                    ) : (
                                        <>
                                            {t(`projects.group.${group.id}`)}
                                            <span className="zenith-projects__group-count">
                                                {group.projects.length}
                                            </span>
                                        </>
                                    )}
                                </h2>
                                {open && (
                                    <div className="zenith-projects__grid">
                                        {group.projects.map((project) => (
                                            <ProjectCard
                                                key={project.id}
                                                project={project}
                                                tasks={filterTasksForProject(project, tasks)}
                                                showTasks={linksOn}
                                                expanded={expanded[project.id] ?? false}
                                                onToggleTasks={() =>
                                                    setExpanded((prev) => ({
                                                        ...prev,
                                                        [project.id]: !(prev[project.id] ?? false),
                                                    }))
                                                }
                                                onOpenNote={() => openNote(project)}
                                                onEdit={() => openForm(project)}
                                                onStatus={(s) =>
                                                    void changeProjectStatus(project, s)
                                                }
                                                onAddTask={() => void addTask(project)}
                                                onReveal={() => reveal(project)}
                                                onMoveToFolder={() =>
                                                    void moveProjectIntoFolder(plugin, project)
                                                }
                                                onTaskStatus={(task, next) =>
                                                    void changeTaskStatus(task, next)
                                                }
                                            />
                                        ))}
                                    </div>
                                )}
                            </section>
                        );
                    })
                )}
            </div>
        </div>
    );
};
