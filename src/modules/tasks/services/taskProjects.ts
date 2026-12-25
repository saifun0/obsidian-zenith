import type { Project } from '../../projects/projectsTypes';
import { splitProjectLink } from '../../projects/services/projectLink';
import type { Task } from '../../../store/taskSlice';

/** Open tasks from which a list is long: its groups are cut, its projects offered. */
export const LONG_LIST = 40;
/** Rows a group of a long list shows before "N more". */
export const GROUP_ROWS = 9;
/** Fewer rows than this are not worth hiding behind a button. */
const WORTH_HIDING = 3;

/** How many rows of a group to show; all of them, unless the list is long. */
export function rowsShown(count: number, long: boolean, opened: boolean): number {
    return !long || opened || count < GROUP_ROWS + WORTH_HIDING ? count : GROUP_ROWS;
}

export interface ProjectCount {
    project: Project;
    tasks: number;
}

/** The project each task names, by the task's id. */
export function projectOfTasks(
    tasks: readonly Task[],
    projects: Project[]
): ReadonlyMap<string, Project> {
    const of = new Map<string, Project>();
    if (projects.length === 0) return of;
    for (const task of tasks) {
        if (!task.attachments?.length) continue;
        const { project } = splitProjectLink(task.attachments, projects);
        if (project) of.set(task.id, project);
    }
    return of;
}

/** The projects with open tasks, the fullest first. */
export function projectCounts(
    tasks: readonly Task[],
    of: ReadonlyMap<string, Project>
): ProjectCount[] {
    const counts = new Map<Project, number>();
    for (const task of tasks) {
        if (task.status === 'done' || task.status === 'cancelled') continue;
        const project = of.get(task.id);
        if (project) counts.set(project, (counts.get(project) ?? 0) + 1);
    }
    return [...counts]
        .map(([project, count]) => ({ project, tasks: count }))
        .sort((a, b) => b.tasks - a.tasks || a.project.title.localeCompare(b.project.title));
}
