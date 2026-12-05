import { App, TFile } from 'obsidian';
import { VaultService, toIsoDate, toStringArray } from '../../../services/vaultService';
import type { Task } from '../../../store/taskSlice';
import type { Priority } from '../../../core/constants';
import type { Project, ProjectStatus } from '../projectsTypes';
import { computeProjectStats } from './projectStats';
import { linkNamesProject } from './projectLink';
import { placeProjects, type ProjectPlace } from './projectLayout';

export function normalizeProjectStatus(raw: unknown): ProjectStatus {
    if (typeof raw !== 'string') return 'active';
    const s = raw.trim().toLowerCase().replace(/_/g, '-');
    if (['in-progress', 'inprogress', 'progress', 'doing', 'working'].includes(s))
        return 'in-progress';
    if (['done', 'completed', 'finished'].includes(s)) return 'completed';
    if (['paused', 'hold', 'on-hold', 'waiting'].includes(s)) return 'paused';
    if (['archived', 'archive', 'closed'].includes(s)) return 'archived';
    return 'active';
}

export function normalizeProjectPriority(raw: unknown): Priority {
    if (typeof raw !== 'string') return 'none';
    const p = raw.trim().toLowerCase();
    if (['urgent', 'highest', 'p1'].includes(p)) return 'urgent';
    if (['high', 'p2'].includes(p)) return 'high';
    if (['low', 'lowest', 'p4'].includes(p)) return 'low';
    if (['medium', 'normal', 'p3'].includes(p)) return 'medium';
    return 'none';
}

/**
 * The tasks that belong to a project.
 *
 * Four rules, and the difference between them is the whole design. Three are
 * statements the task itself makes — it lives in the project's note or
 * anywhere in the project's folder, it names the project in its text, or it
 * links to the note from its detail block — and the fourth is a statement the
 * PROJECT makes, in `taskTags`, about which tags mean it.
 *
 * What is gone is the rule that was nobody's statement: any shared tag counted,
 * minus a blacklist of `project`/`todo`/`task` written into this function to
 * stop `#project` from swallowing the vault. A rule that needs a blacklist of
 * its own worst cases is a rule that is guessing, and it guessed both ways —
 * correctly filing a task tagged `#logistics` under a house move, and just as
 * confidently filing one tagged `#sport` under a marathon that had finished.
 *
 * Takes the project rather than four loose arguments. It used to accept three
 * different argument shapes through overloads — including the project first
 * and the project second — which is two orders of the same call, told apart at
 * runtime by sniffing for a `filePath` property.
 */
export function filterTasksForProject(project: Project, allTasks: Task[]): Task[] {
    const titleLower = project.title.toLowerCase();
    const basename = project.filePath.replace(/\.md$/i, '').split('/').pop()?.toLowerCase() ?? '';
    const claimed = new Set(
        project.taskTags.map((t) => t.replace(/^#/, '').trim().toLowerCase()).filter(Boolean)
    );

    const seenIds = new Set<string>();
    const matched: Task[] = [];
    const inFolder = project.folderPath ? `${project.folderPath}/` : null;

    for (const task of allTasks) {
        if (seenIds.has(task.id)) continue;

        // 1. Written inside the project's own note — or, for a project that
        //    is a folder, in any note of that folder: the folder is the
        //    project, and a task in its meeting notes is the project's task.
        if (task.filePath === project.filePath || (inFolder && task.filePath.startsWith(inFolder))) {
            seenIds.add(task.id);
            matched.push(task);
            continue;
        }

        // 2. Names the project in its text, by title or by file name.
        const textLower = task.title.toLowerCase();
        const hasWiki =
            (titleLower &&
                (textLower.includes(`[[${titleLower}]]`) ||
                    textLower.includes(`[[${titleLower}|`))) ||
            (basename &&
                (textLower.includes(`[[${basename}]]`) || textLower.includes(`[[${basename}|`)));

        if (hasWiki) {
            seenIds.add(task.id);
            matched.push(task);
            continue;
        }

        // 3. Links to the note from its detail block. The same predicate the
        //    task editor uses to work out which project is already chosen —
        //    see `linkNamesProject`, which is where the three spellings of a
        //    link to a note are decided once.
        const hasAttachment = task.attachments?.some(
            (att) => att.kind === 'note' && linkNamesProject(att.target, project)
        );

        if (hasAttachment) {
            seenIds.add(task.id);
            matched.push(task);
            continue;
        }

        // 4. Carries a tag the project has claimed.
        if (
            claimed.size > 0 &&
            task.tags.some((tt) => claimed.has(tt.replace(/^#/, '').toLowerCase()))
        ) {
            seenIds.add(task.id);
            matched.push(task);
        }
    }

    return matched;
}

export class ProjectParser {
    private vaultService: VaultService;

    constructor(app: App) {
        this.vaultService = new VaultService(app);
    }

    /**
     * Every project under the projects folder.
     *
     * Which notes are projects is decided from the whole folder at once
     * (`placeProjects`): a note is one by itself, or as the main note of a
     * folder of its own name — and then the other notes of that folder are
     * its material, not projects. That cannot be told from one file, which is
     * why there is no reading of a single project any more.
     */
    async parseProjects(folderPath: string, allTasks: Task[]): Promise<Project[]> {
        // Asked for its notes first: that is the call that reports a folder
        // set in settings and missing from the vault.
        const notes = new Map(
            this.vaultService.getMarkdownFiles(folderPath).map((file) => [file.path, file])
        );
        const places = placeProjects(this.vaultService.getFilePaths(folderPath), folderPath).flatMap(
            (place) => {
                const file = notes.get(place.notePath);
                return file ? [{ file, place }] : [];
            }
        );
        const projects: Project[] = [];
        const BATCH = 32;
        for (let i = 0; i < places.length; i += BATCH) {
            const chunk = await Promise.all(
                places
                    .slice(i, i + BATCH)
                    .map(({ file, place }) =>
                        // One unreadable note is one project missing, not all of them.
                        this.parseFile(file, allTasks, place).catch((err) => {
                            console.error(`Zenith: could not read the project "${file.path}"`, err);
                            return null;
                        })
                    )
            );
            for (const project of chunk) if (project) projects.push(project);
        }
        return projects;
    }

    private async parseFile(file: TFile, allTasks: Task[], place: ProjectPlace): Promise<Project> {
        const fm = await this.vaultService.getFrontmatter(file);
        return projectFromFrontmatter(
            fm,
            { path: file.path, name: file.name, basename: file.basename, mtime: file.stat?.mtime ?? 0 },
            allTasks,
            place
        );
    }
}

/**
 * A project from its note's properties, as Obsidian parsed them.
 *
 * The one way a project is read. There used to be a second, with a YAML
 * reader of its own that knew only flat `key: value` lines and lists — it was
 * what the tests exercised, while notes went through this one, so the tests
 * could pass while the plugin read a note differently.
 */
export function projectFromFrontmatter(
    fm: Record<string, unknown>,
    file: { path: string; name: string; basename: string; mtime: number },
    allTasks: Task[],
    /** Where it stands among the files — its folder, if it has one, and what is in it. */
    place?: Pick<ProjectPlace, 'folderPath' | 'notes' | 'files'>
): Project {
    const title = (typeof fm.title === 'string' && fm.title.trim()) || file.basename;
    const status = normalizeProjectStatus(fm.status);
    const priority = normalizeProjectPriority(fm.priority);
    const startDate = toIsoDate(fm.startDate ?? fm.start);
    const targetDate = toIsoDate(fm.targetDate ?? fm.target ?? fm.dueDate ?? fm.due);
    const tags = toStringArray(fm.tags);
    const taskTags = toStringArray(fm.taskTags);
    const description = typeof fm.description === 'string' ? fm.description.trim() : undefined;
    const color = typeof fm.color === 'string' ? fm.color.trim() : undefined;
    const icon = typeof fm.icon === 'string' ? fm.icon.trim() : undefined;

    const project: Project = {
        id: file.path,
        filePath: file.path,
        fileName: file.name,
        folderPath: place?.folderPath,
        notes: place?.notes ?? 0,
        files: place?.files ?? 0,
        title,
        status,
        priority,
        startDate,
        targetDate,
        tags,
        taskTags,
        description,
        color,
        icon,
        mtime: file.mtime,
        tasks: [],
        stats: computeProjectStats([], targetDate),
    };

    project.tasks = filterTasksForProject(project, allTasks);
    project.stats = computeProjectStats(project.tasks, targetDate);
    return project;
}
