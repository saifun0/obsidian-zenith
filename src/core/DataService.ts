import { TAbstractFile, TFile, debounce } from 'obsidian';
import { useZenithStore } from '../store';
import { TaskParser } from '../modules/tasks/services/taskParser';
import { ContentParser } from '../modules/content/services/contentParser';
import { JournalParser } from '../modules/journal/services/journalParser';
import { ProjectParser } from '../modules/projects/services/projectParser';
import { buildDateMatcher } from '../modules/journal/services/journalDates';
import type { ZenithSettings } from '../store/settingsSlice';
import type { Task } from '../store/taskSlice';
import type { ContentItem } from '../store/contentSlice';
import type { JournalEntry } from '../store/journalSlice';
import type ZenithPlugin from '../main';

type Debounced = ReturnType<typeof debounce>;

/** The collections kept in the store, each with its own reloads and dirty paths. */
type Collection = 'tasks' | 'content' | 'journal' | 'projects';

function isMarkdownPath(path: string): boolean {
    return path.toLowerCase().endsWith('.md');
}

/**
 * Whether anything that's switched on cares about daily notes.
 *
 * The journal is the obvious one; the prayer tracker keeps its record in the
 * same notes' frontmatter, so with only it enabled an edit still has to reach
 * the store. Gating on the journal alone meant a prayer marked from the
 * dashboard sat invisible until something forced a full re-parse.
 */
function watchesDailyNotes(settings: ZenithSettings): boolean {
    const { activeModuleIds } = settings;
    return activeModuleIds.includes('journal') || activeModuleIds.includes('prayer');
}

/**
 * DataService — the single source of truth that keeps the Zustand store in sync
 * with the vault.
 *
 * Previously each view parsed the folders on mount / on a Refresh click, so
 * edits made to the `.md` files outside the plugin were invisible until a
 * manual refresh, and a Task's cached `lineNumber` could drift — meaning a
 * toggle wrote to the wrong line. This service instead watches the vault
 * (`modify`/`create`/`delete`/`rename`) for the configured task & content
 * folders and re-parses whenever something relevant changes. All components
 * then simply read the store; the Refresh buttons become an explicit
 * force-reload.
 *
 * Vault events are handled **incrementally**: a change re-reads only the file
 * that changed and swaps that file's items in the store. Re-reading the whole
 * folder each time is fine for a handful of notes and quietly quadratic as a
 * vault grows — every "+1" on a progress bar would re-parse the entire library.
 * The full parse is kept for the initial load, the Refresh buttons, and folder
 * path changes.
 */
export class DataService {
    private readonly taskParser: TaskParser;
    private readonly contentParser: ContentParser;
    private readonly journalParser: JournalParser;
    private readonly projectParser: ProjectParser;

    /** Paths touched since the last flush, per collection. */
    private readonly dirtyTasks = new Set<string>();
    private readonly dirtyContent = new Set<string>();
    private readonly dirtyJournal = new Set<string>();
    private readonly dirtyProjects = new Set<string>();
    private readonly flushDebounced: Debounced;

    /**
     * Which full reload of each collection is the latest.
     *
     * A reload is a few hundred awaits long, and a folder setting typed one
     * letter at a time starts one per letter. They finish in whatever order
     * the disk allows, and without this the last to FINISH won rather than the
     * last asked for — "Tasks" typed, then a letter deleted, could leave the
     * list showing what "Tasks" held under a setting that now says "Task".
     */
    private readonly generation = { tasks: 0, content: 0, journal: 0, projects: 0 };

    /**
     * Full reloads of each collection still running.
     *
     * While one is, a one-file flush of the same collection waits: its result
     * would be overwritten by the reload's — which may have read that file
     * before the edit — so the path stays dirty and is flushed once the reload
     * is done. Clearing the dirty set when a reload FINISHED used to throw
     * such an edit away.
     */
    private readonly busy = { tasks: 0, content: 0, journal: 0, projects: 0 };

    /** Flushes run one after another, never interleaved. */
    private flushChain: Promise<void> = Promise.resolve();

    /** Set once the plugin unloads; a late layout-ready callback then does nothing. */
    private stopped = false;

    constructor(private readonly plugin: ZenithPlugin) {
        this.taskParser = new TaskParser(plugin.app);
        this.contentParser = new ContentParser(plugin.app);
        this.journalParser = new JournalParser(plugin.app);
        this.projectParser = new ProjectParser(plugin.app);
        // Short window: this only coalesces the burst of events a single save
        // produces, not the user's typing — the work behind it is now one file.
        this.flushDebounced = debounce(() => void this.flushDirty(), 150, false);
    }

    /**
     * Register vault listeners and do the initial parse — both once the
     * workspace is ready, never during Obsidian's own startup.
     *
     * A plugin's `onload` runs while Obsidian is still building its file
     * tree: `getAbstractFileByPath` answers null for folders that are sitting
     * right there, and `vault.on('create')` fires once for EVERY file already
     * in the vault. Listening that early used to re-read each note one by one
     * — with a store update and a redraw of every open view per note — on top
     * of the full parse that follows anyway. That burst was most of what made
     * Zenith slow to start.
     *
     * Nothing is lost by waiting: the full parse reads what is there when it
     * starts, and the listeners are attached before it does. `onLayoutReady`
     * fires at once when the layout is already up — a module switched on by
     * hand, or the plugin re-enabled mid-session.
     */
    start(): void {
        this.plugin.app.workspace.onLayoutReady(() => {
            if (this.stopped) return;
            this.listen();
            void this.reloadAll();
        });
    }

    /** Stop reacting. Listeners themselves go with the plugin (`registerEvent`). */
    stop(): void {
        this.stopped = true;
        this.flushDebounced.cancel();
    }

    private listen(): void {
        const { vault, metadataCache } = this.plugin.app;

        // registerEvent ties the listener to the plugin lifecycle (auto-removed
        // on plugin unload), so we never leak vault subscriptions.
        this.plugin.registerEvent(vault.on('create', (f) => this.onChange(f)));
        this.plugin.registerEvent(vault.on('delete', (f) => this.onChange(f)));
        this.plugin.registerEvent(
            vault.on('rename', (f, oldPath) => this.onChange(f, oldPath))
        );

        // Content changes are taken from the metadata cache's own event, NOT
        // from `vault.on('modify')`.
        //
        // `modify` fires as soon as the bytes land, before Obsidian re-indexes
        // the file — so a parse triggered by it reads the new text against the
        // old `listItems` cache. That mismatch is not theoretical: it is what
        // made a just-added task fail to appear, and a just-deleted one leave a
        // blank row behind (its cached line no longer existed in the file).
        // `changed` fires after the re-index, so text and cache agree.
        this.plugin.registerEvent(metadataCache.on('changed', (f) => this.onChange(f)));
    }

    /** Force a full reload of every collection (used by Refresh buttons). */
    async reloadAll(): Promise<void> {
        await Promise.all([this.reloadTasks(), this.reloadContent(), this.reloadJournal()]);
        await this.reloadProjects();
    }

    /**
     * Run one full reload of a collection: the bookkeeping every collection
     * shares. `parse` reads; `apply` puts the result in the store, and is only
     * called when this run is still the latest.
     */
    private async fullReload<T>(
        kind: Collection,
        setLoading: (loading: boolean) => void,
        parse: () => Promise<T>,
        apply: (result: T) => void,
        label: string
    ): Promise<void> {
        const run = ++this.generation[kind];
        // What was dirty before this read began is read by it.
        this.dirtySet(kind).clear();
        this.busy[kind]++;
        setLoading(true);
        try {
            const result = await parse();
            if (run === this.generation[kind]) apply(result);
        } catch (err) {
            console.error(`Zenith: Failed to parse ${label}:`, err);
        } finally {
            this.busy[kind]--;
            if (run === this.generation[kind]) setLoading(false);
            // Edits that arrived while this was reading.
            if (this.busy[kind] === 0 && this.dirtySet(kind).size > 0) this.flushDebounced();
        }
    }

    async reloadTasks(): Promise<void> {
        await this.fullReload(
            'tasks',
            (on) => useZenithStore.getState().setTasksLoading(on),
            () => this.taskParser.parseFolders(this.taskFolders()),
            (tasks) => useZenithStore.getState().setTasks(tasks),
            'tasks'
        );
    }

    async reloadProjects(): Promise<void> {
        const store = useZenithStore.getState();
        const { projectsFolderPath, activeModuleIds } = store.settings;
        if (!activeModuleIds.includes('projects') || !projectsFolderPath?.trim()) {
            // Also outdates a reload still running from before the switch.
            this.generation.projects++;
            this.dirtyProjects.clear();
            store.setProjects([]);
            store.setProjectsLoading(false);
            return;
        }
        await this.fullReload(
            'projects',
            (on) => useZenithStore.getState().setProjectsLoading(on),
            () =>
                this.projectParser.parseProjects(projectsFolderPath, useZenithStore.getState().tasks),
            (projects) => useZenithStore.getState().setProjects(projects),
            'projects'
        );
    }

    /**
     * The projects, read again without the loading flag: for a change in the
     * vault.
     *
     * It still takes a generation, so a full reload it overtakes does not
     * overwrite it — and it is what clears the loading flag in that case: the
     * reload it outdated no longer may, and the spinner used to stay up for
     * good.
     */
    private async refreshProjects(): Promise<void> {
        const { projectsFolderPath, activeModuleIds } = useZenithStore.getState().settings;
        if (!activeModuleIds.includes('projects') || !projectsFolderPath?.trim()) return;
        const run = ++this.generation.projects;
        try {
            const projects = await this.projectParser.parseProjects(
                projectsFolderPath,
                useZenithStore.getState().tasks
            );
            if (run === this.generation.projects) useZenithStore.getState().setProjects(projects);
        } catch (err) {
            console.error('Zenith: Failed to parse projects:', err);
        } finally {
            if (run === this.generation.projects) {
                useZenithStore.getState().setProjectsLoading(false);
            }
        }
    }

    async reloadJournal(): Promise<void> {
        const store = useZenithStore.getState();
        const { settings } = store;
        const { journalFolderPath, journalDateFormat } = settings;
        if (!watchesDailyNotes(settings) || !journalFolderPath.trim()) {
            this.generation.journal++;
            store.setJournalEntries([]);
            store.setJournalLoading(false);
            this.dirtyJournal.clear();
            return;
        }
        await this.fullReload(
            'journal',
            (on) => useZenithStore.getState().setJournalLoading(on),
            () => this.journalParser.parseJournal(journalFolderPath, journalDateFormat),
            (entries) => useZenithStore.getState().setJournalEntries(entries),
            'the journal'
        );
    }

    /**
     * Folders scanned for tasks: the tasks folder, plus the journal folder while
     * the journal module is active.
     *
     * Daily notes are where captured tasks land, so leaving them out would make
     * a task disappear from the Tasks view the moment it was created. The
     * journal folder is included whenever the module is on — not only when
     * capture is — because notes written before the setting changed (or by hand)
     * hold tasks just the same.
     */
    private taskFolders(): string[] {
        return taskSourceFolders(useZenithStore.getState().settings);
    }

    async reloadContent(): Promise<void> {
        const store = useZenithStore.getState();
        const { contentFolderPath, activeModuleIds } = store.settings;
        if (!activeModuleIds.includes('content') || !contentFolderPath.trim()) {
            this.generation.content++;
            store.setContentItems([]);
            useZenithStore.setState({ brokenNotes: [] });
            store.setContentLoading(false);
            this.dirtyContent.clear();
            return;
        }
        await this.fullReload(
            'content',
            (on) => useZenithStore.getState().setContentLoading(on),
            () => this.contentParser.parseContent(contentFolderPath),
            (items) =>
                useZenithStore.setState({
                    contentItems: items,
                    brokenNotes: this.contentParser.brokenNotes(),
                }),
            'content'
        );
    }

    private dirtySet(kind: Collection): Set<string> {
        switch (kind) {
            case 'tasks':
                return this.dirtyTasks;
            case 'content':
                return this.dirtyContent;
            case 'journal':
                return this.dirtyJournal;
            case 'projects':
                return this.dirtyProjects;
        }
    }

    /**
     * A vault event fired. Record which watched files it touched and schedule a
     * flush; a rename counts as touching both paths.
     */
    private onChange(file: TAbstractFile, oldPath?: string): void {
        if (this.stopped) return;
        // Only Markdown files carry tasks/content; ignore other assets. On
        // delete the TFile may no longer resolve, so it is judged by its name;
        // a rename is a note if either end of it is one — a picture renamed
        // is not, and used to be read as though it were text.
        const isMd =
            file instanceof TFile
                ? file.extension === 'md' || (!!oldPath && isMarkdownPath(oldPath))
                : !!oldPath || isMarkdownPath(file.path);
        const settings = useZenithStore.getState().settings;
        const { contentFolderPath, journalFolderPath, projectsFolderPath, activeModuleIds } = settings;
        const projectsWatched = activeModuleIds.includes('projects') && !!projectsFolderPath?.trim();
        const contentWatched = activeModuleIds.includes('content') && !!contentFolderPath.trim();
        if (!isMd) {
            // Not a note, so no task and no item — but a picture or an
            // attachment in a project's folder is one of the files its card
            // counts.
            const paths = [file.path, oldPath].filter((p): p is string => !!p);
            if (projectsWatched && paths.some((p) => this.isInFolder(p, projectsFolderPath))) {
                this.dirtyProjects.add(file.path);
                this.flushDebounced();
            }
            return;
        }

        const taskFolders = this.taskFolders();
        const dailyNotesWatched = watchesDailyNotes(settings) && !!journalFolderPath.trim();
        const paths = [file.path, oldPath].filter((p): p is string => !!p);

        let scheduled = false;
        for (const path of paths) {
            if (taskFolders.some((folder) => this.isInFolder(path, folder))) {
                this.dirtyTasks.add(path);
                scheduled = true;
            }
            if (contentWatched && this.isInFolder(path, contentFolderPath)) {
                this.dirtyContent.add(path);
                scheduled = true;
            }
            if (projectsWatched && this.isInFolder(path, projectsFolderPath)) {
                this.dirtyProjects.add(path);
                scheduled = true;
            }
            // A daily note is both a journal entry and a possible task source,
            // so a single edit can mark it dirty for both collections.
            if (dailyNotesWatched && this.isInFolder(path, journalFolderPath)) {
                this.dirtyJournal.add(path);
                scheduled = true;
            }
        }
        if (scheduled) this.flushDebounced();
    }

    /** Flush, after any flush already running. */
    private flushDirty(): Promise<void> {
        this.flushChain = this.flushChain.then(
            () => this.flushOnce(),
            () => this.flushOnce()
        );
        return this.flushChain;
    }

    /** The paths dirty in a collection, taken — unless a full reload of it is running. */
    private take(kind: Collection): string[] {
        if (this.busy[kind] > 0) return [];
        const set = this.dirtySet(kind);
        const paths = [...set];
        set.clear();
        return paths;
    }

    /** The note at `path`, if there still is one. */
    private markdownAt(path: string): TFile | null {
        const file = this.plugin.app.vault.getAbstractFileByPath(path);
        return file instanceof TFile && file.extension === 'md' ? file : null;
    }

    /**
     * Re-read every file marked dirty and swap its items into the store.
     *
     * A path that no longer resolves to a Markdown file was deleted or renamed
     * away, so its items are simply dropped. Each collection is changed in the
     * store ONCE per flush, however many files went into it — a sync bringing
     * in a hundred notes is one redraw, not a hundred. Note this never touches
     * the `…Loading` flags: those drive skeleton placeholders, and flashing
     * them for a one-file edit is what used to make open modals blink.
     */
    private async flushOnce(): Promise<void> {
        if (this.stopped) return;
        const taskPaths = this.take('tasks');
        const contentPaths = this.take('content');
        const journalPaths = this.take('journal');
        const projectsBusy = this.busy.projects > 0;
        const projectPaths = this.take('projects');

        if (taskPaths.length > 0) {
            const fresh: Task[] = [];
            for (const path of taskPaths) {
                try {
                    const file = this.markdownAt(path);
                    if (file) fresh.push(...(await this.taskParser.parseFile(file)));
                } catch (err) {
                    console.error(`Zenith: Failed to parse tasks in "${path}":`, err);
                }
            }
            const gone = new Set(taskPaths);
            useZenithStore.setState((s) => ({
                tasks: [...s.tasks.filter((t) => !gone.has(t.filePath)), ...fresh],
            }));
        }

        if (contentPaths.length > 0) {
            const fresh: ContentItem[] = [];
            for (const path of contentPaths) {
                try {
                    const file = this.markdownAt(path);
                    if (!file) this.contentParser.forget(path);
                    const item = file ? await this.contentParser.parseFile(file) : null;
                    if (item) fresh.push(item);
                } catch (err) {
                    console.error(`Zenith: Failed to parse content in "${path}":`, err);
                }
            }
            const gone = new Set(contentPaths);
            useZenithStore.setState((s) => ({
                contentItems: [...s.contentItems.filter((i) => !gone.has(i.filePath)), ...fresh],
                brokenNotes: this.contentParser.brokenNotes(),
            }));
        }

        // The projects are read again whole, not file by file: whether a note
        // is a project, or the material of one, depends on what stands around
        // it (`placeProjects`), and a project's tasks on every task there is.
        // Quietly — see above about the loading flags. A full reload of them
        // running now read the tasks before this flush changed them, so it is
        // marked to be refreshed once it is done.
        if (taskPaths.length > 0 || projectPaths.length > 0) {
            if (projectsBusy) {
                for (const path of taskPaths) this.dirtyProjects.add(path);
            } else {
                await this.refreshProjects();
            }
        }

        if (journalPaths.length > 0) {
            const { journalFolderPath, journalDateFormat } = useZenithStore.getState().settings;
            // Compiled once per flush rather than once per file — it's a regex
            // built from the filename pattern, and the pattern can't change
            // mid-flush.
            const matcher = buildDateMatcher(journalDateFormat);
            const fresh: JournalEntry[] = [];
            for (const path of journalPaths) {
                try {
                    const file = this.markdownAt(path);
                    const entry = file
                        ? await this.journalParser.parseFile(file, journalFolderPath, matcher)
                        : null;
                    if (entry) fresh.push(entry);
                } catch (err) {
                    console.error(`Zenith: Failed to parse the daily note "${path}":`, err);
                }
            }
            const gone = new Set(journalPaths);
            useZenithStore.setState((s) => ({
                journalEntries: [
                    ...s.journalEntries.filter((e) => !gone.has(e.filePath)),
                    ...fresh,
                ],
            }));
        }
    }

    /** Whether a vault path lives inside (or is) a configured folder. */
    private isInFolder(path: string, folder: string): boolean {
        const f = folder.replace(/^\/+|\/+$/g, '');
        if (!f) return true; // vault root configured → everything matches
        return path === f || path.startsWith(`${f}/`);
    }
}

/**
 * Every folder tasks are read from, for the full parse and the watcher alike.
 *
 * An empty path is no folder. The full parse always skipped one, but the
 * watcher took an empty tasks folder for the whole vault — so with the setting
 * cleared, tasks from any note that happened to be edited appeared in the
 * list, and vanished again at the next full reload.
 */
export function taskSourceFolders(
    settings: Pick<
        ZenithSettings,
        'tasksFolderPath' | 'journalFolderPath' | 'projectsFolderPath' | 'activeModuleIds'
    >
): string[] {
    const { tasksFolderPath, journalFolderPath, projectsFolderPath, activeModuleIds } = settings;
    const folders: string[] = [];
    if (tasksFolderPath.trim()) folders.push(tasksFolderPath);
    if (activeModuleIds.includes('journal') && journalFolderPath.trim()) {
        folders.push(journalFolderPath);
    }
    if (activeModuleIds.includes('projects') && projectsFolderPath?.trim()) {
        folders.push(projectsFolderPath);
    }
    return folders;
}
