import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TFile } from 'obsidian';
import { DataService, taskSourceFolders } from '../src/core/DataService';
import { dashboardWidgets, type DashboardWidgetDefinition } from '../src/modules/dashboard/widgets';
import { navActions, type NavActionDefinition } from '../src/modules/navigator/navigation';
import { resetZenithStore, useZenithStore } from '../src/store';
import type ZenithPlugin from '../src/main';
import type { Task } from '../src/store/taskSlice';

const base = {
    tasksFolderPath: '10 Tasks',
    journalFolderPath: '15 Journal',
    projectsFolderPath: '20 Projects',
    activeModuleIds: ['tasks', 'journal', 'projects'],
};

describe('where tasks are read from', () => {
    it('is the tasks folder, plus the journal and projects folders while those run', () => {
        expect(taskSourceFolders(base)).toEqual(['10 Tasks', '15 Journal', '20 Projects']);
        expect(taskSourceFolders({ ...base, activeModuleIds: ['tasks'] })).toEqual(['10 Tasks']);
    });

    it('takes an empty path as no folder, not as the whole vault', () => {
        // The full parse skipped it while the watcher took it for everything,
        // so tasks came and went with whichever notes were edited.
        expect(taskSourceFolders({ ...base, tasksFolderPath: '  ', activeModuleIds: ['tasks'] })).toEqual([]);
    });
});

/** A parse that finishes only when the test says so. */
function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
}

const task = (title: string) => ({ id: title, title }) as unknown as Task;

describe('two full reloads at once', () => {
    beforeEach(() => resetZenithStore());

    it('ends on the one asked for last, not the one that finished last', async () => {
        const service = new DataService({ app: {} } as unknown as ZenithPlugin);
        const slow = deferred<Task[]>();
        const fast = deferred<Task[]>();
        const runs = [slow, fast];
        (service as unknown as { taskParser: unknown }).taskParser = {
            parseFolders: () => (runs.shift() as typeof slow).promise,
        };

        const first = service.reloadTasks();
        const second = service.reloadTasks();
        fast.resolve([task('current')]);
        await second;
        expect(useZenithStore.getState().tasksLoading).toBe(false);

        slow.resolve([task('stale')]);
        await first;
        expect(useZenithStore.getState().tasks.map((t) => t.title)).toEqual(['current']);
    });
});

describe('inactive modules and blank folder paths in DataService', () => {
    beforeEach(() => resetZenithStore());

    it('skips parsing content and journal when their modules are off or folders are blank', async () => {
        const service = new DataService({ app: {} } as unknown as ZenithPlugin);
        const parseContent = vi.fn().mockResolvedValue([]);
        const parseJournal = vi.fn().mockResolvedValue([]);
        (service as unknown as { contentParser: unknown }).contentParser = { parseContent };
        (service as unknown as { journalParser: unknown }).journalParser = { parseJournal };

        useZenithStore.getState().updateSettings({
            activeModuleIds: ['tasks'],
            contentFolderPath: '30 Content',
            journalFolderPath: '15 Journal',
        });

        await service.reloadContent();
        await service.reloadJournal();
        expect(parseContent).not.toHaveBeenCalled();
        expect(parseJournal).not.toHaveBeenCalled();
    });

    it('never treats an empty content or journal folder as the whole vault on file edits', () => {
        const service = new DataService({ app: {} } as unknown as ZenithPlugin);
        useZenithStore.getState().updateSettings({
            activeModuleIds: ['tasks', 'content', 'journal'],
            tasksFolderPath: '',
            contentFolderPath: '   ',
            journalFolderPath: '',
            projectsFolderPath: '',
        });

        const file = new TFile();
        file.path = 'Anywhere/RandomNote.md';
        file.extension = 'md';
        (service as unknown as { onChange: (f: TFile) => void }).onChange(file);

        expect((service as unknown as { dirtyContent: Set<string> }).dirtyContent.size).toBe(0);
        expect((service as unknown as { dirtyJournal: Set<string> }).dirtyJournal.size).toBe(0);
    });
});

describe('registry disposers do not clobber a newer registration under the same id', () => {
    it('keeps the replacement widget and nav action when an older disposer runs late', () => {
        const firstWidget = { id: 'test.race', component: (() => null) as never } as DashboardWidgetDefinition;
        const secondWidget = { id: 'test.race', component: (() => null) as never } as DashboardWidgetDefinition;
        const disposeFirstW = dashboardWidgets.register(firstWidget);
        const disposeSecondW = dashboardWidgets.register(secondWidget);
        disposeFirstW();
        expect(dashboardWidgets.getSnapshot().find((w) => w.id === 'test.race')).toBe(secondWidget);
        disposeSecondW();

        const firstNav: NavActionDefinition = { id: 'test.nav', onClick: () => undefined };
        const secondNav: NavActionDefinition = { id: 'test.nav', onClick: () => undefined };
        const disposeFirstN = navActions.register(firstNav);
        const disposeSecondN = navActions.register(secondNav);
        disposeFirstN();
        expect(navActions.getSnapshot().find((a) => a.id === 'test.nav')).toBe(secondNav);
        disposeSecondN();
    });
});

describe('startup: nothing listens or reads before the workspace is ready', () => {
    beforeEach(() => resetZenithStore());

    function harness() {
        let ready: (() => void) | null = null;
        const on = vi.fn(() => ({}));
        const plugin = {
            app: {
                workspace: { onLayoutReady: (cb: () => void) => (ready = cb) },
                vault: { on, getAbstractFileByPath: () => null },
                metadataCache: { on },
            },
            registerEvent: vi.fn(),
        } as unknown as ZenithPlugin;
        const service = new DataService(plugin);
        const reloadAll = vi.spyOn(service, 'reloadAll').mockResolvedValue();
        return { service, on, reloadAll, fireReady: () => ready?.() };
    }

    it('attaches the vault listeners and parses only once the layout is ready', () => {
        // Obsidian announces every file already in the vault as "created"
        // while it starts; listening then re-read each note one by one.
        const { service, on, reloadAll, fireReady } = harness();
        service.start();
        expect(on).not.toHaveBeenCalled();
        expect(reloadAll).not.toHaveBeenCalled();
        fireReady();
        expect(on).toHaveBeenCalledWith('create', expect.any(Function));
        expect(reloadAll).toHaveBeenCalledTimes(1);
    });

    it('does nothing at layout-ready once it has been stopped', () => {
        const { service, on, reloadAll, fireReady } = harness();
        service.start();
        service.stop();
        fireReady();
        expect(on).not.toHaveBeenCalled();
        expect(reloadAll).not.toHaveBeenCalled();
    });
});

describe('the projects spinner', () => {
    beforeEach(() => resetZenithStore());

    it('comes down when a vault change overtakes a full reload', async () => {
        const service = new DataService({ app: {} } as unknown as ZenithPlugin);
        useZenithStore.getState().updateSettings({
            activeModuleIds: ['projects'],
            projectsFolderPath: '20 Projects',
        });
        const slow = deferred<never[]>();
        const quick = deferred<never[]>();
        const runs = [slow, quick];
        (service as unknown as { projectParser: unknown }).projectParser = {
            parseProjects: () => (runs.shift() as typeof slow).promise,
        };

        const full = service.reloadProjects();
        expect(useZenithStore.getState().projectsLoading).toBe(true);
        const refresh = (service as unknown as { refreshProjects: () => Promise<void> }).refreshProjects();
        slow.resolve([]);
        await full;
        quick.resolve([]);
        await refresh;
        expect(useZenithStore.getState().projectsLoading).toBe(false);
    });
});

describe('an edit made while a full reload is reading', () => {
    beforeEach(() => resetZenithStore());

    it('is flushed after the reload, not thrown away by it', async () => {
        const file = new TFile();
        file.path = '10 Tasks/Inbox.md';
        const service = new DataService({
            app: { vault: { getAbstractFileByPath: () => file } },
        } as unknown as ZenithPlugin);
        useZenithStore.getState().updateSettings({
            activeModuleIds: ['tasks'],
            tasksFolderPath: '10 Tasks',
        });
        const reading = deferred<Task[]>();
        const parseFile = vi.fn().mockResolvedValue([{ ...task('edited'), filePath: file.path }]);
        (service as unknown as { taskParser: unknown }).taskParser = {
            parseFolders: () => reading.promise,
            parseFile,
        };

        const reload = service.reloadTasks();
        // The edit lands while the reload is still reading.
        (service as unknown as { onChange: (f: TFile) => void }).onChange(file);
        // A flush that runs now must not apply: the reload would overwrite it.
        await (service as unknown as { flushDirty: () => Promise<void> }).flushDirty();
        expect(parseFile).not.toHaveBeenCalled();

        reading.resolve([{ ...task('stale'), filePath: file.path }]);
        await reload;
        // The reload finished and handed the edit to a flush (immediate under test).
        await (service as unknown as { flushChain: Promise<void> }).flushChain;
        expect(parseFile).toHaveBeenCalledTimes(1);
        expect(useZenithStore.getState().tasks.map((t) => t.title)).toEqual(['edited']);
    });

    it('a picture renamed is not read as a note', async () => {
        const png = new TFile();
        png.path = '10 Tasks/photo-2.png';
        png.extension = 'png';
        const service = new DataService({ app: {} } as unknown as ZenithPlugin);
        useZenithStore.getState().updateSettings({
            activeModuleIds: ['tasks'],
            tasksFolderPath: '10 Tasks',
        });
        (service as unknown as { onChange: (f: TFile, old?: string) => void }).onChange(
            png,
            '10 Tasks/photo.png'
        );
        expect((service as unknown as { dirtyTasks: Set<string> }).dirtyTasks.size).toBe(0);
    });
});
