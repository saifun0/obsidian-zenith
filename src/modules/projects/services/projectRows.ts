import type { Task } from '../../../store/taskSlice';
import type { Project, ProjectStatus } from '../projectsTypes';
import { placeOf, type TimelineBar, type TimelineRange } from './projectTimeline';

/**
 * The projects page as it is read: which rows stand under which heading, in
 * which order, and what each says next. Pure; the drawing is `ProjectRows`.
 */

/** The nearest deadline first; one with no date is not urgent, it is undated. */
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

/** Where a project stands. */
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
 * What is over is ordered by when it was last touched; empty groups are left out.
 */
export function groupProjects(
    projects: Project[]
): Array<{ id: ProjectGroupId; projects: Project[] }> {
    return GROUPS.map((group) => {
        const mine = projects.filter((p) => group.statuses.includes(p.status));
        return {
            id: group.id,
            projects: FOLDED_GROUPS.has(group.id)
                ? [...mine].sort(
                      (a, b) => (b.mtime ?? 0) - (a.mtime ?? 0) || a.title.localeCompare(b.title)
                  )
                : sortProjects(mine),
        };
    }).filter((group) => group.projects.length > 0);
}

/**
 * The same projects by what they are about: the first tag of each, the
 * fullest first, those with none at the end under `''`.
 */
export function groupByTag(projects: Project[]): Array<{ tag: string; projects: Project[] }> {
    const by = new Map<string, Project[]>();
    for (const project of projects) {
        const tag = project.tags[0]?.replace(/^#/, '') ?? '';
        by.set(tag, [...(by.get(tag) ?? []), project]);
    }
    return [...by.entries()]
        .sort(
            ([a, x], [b, y]) =>
                Number(a === '') - Number(b === '') || y.length - x.length || a.localeCompare(b)
        )
        .map(([tag, list]) => ({ tag, projects: sortProjects(list) }));
}

/**
 * The task to do next: the one already started, or else the first not done,
 * in the order the note lists them.
 */
export function nextStep(tasks: readonly Task[]): Task | undefined {
    return (
        tasks.find((task) => task.status === 'in-progress') ??
        tasks.find((task) => task.status === 'todo')
    );
}

/** The days the project's tasks are due on, as places along its own bar, 0–1. */
export function stepMarks(
    tasks: readonly Task[],
    bar: TimelineBar,
    range: TimelineRange,
    limit = 12
): number[] {
    const width = bar.end - bar.start;
    if (width <= 0) return [];
    const marks: number[] = [];
    for (const day of [...new Set(tasks.map((task) => task.dueDate ?? ''))].sort()) {
        if (!day) continue;
        const at = (placeOf(range, day) - bar.start) / width;
        // Clear of the ends, and of the mark before it.
        if (at < 0.03 || at > 0.97) continue;
        if (marks.length > 0 && at - marks[marks.length - 1] < 0.03) continue;
        marks.push(at);
        if (marks.length === limit) break;
    }
    return marks;
}
