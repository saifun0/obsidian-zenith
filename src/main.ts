import { Plugin, Notice, Platform, debounce } from 'obsidian';
import { ModuleManager } from './core/ModuleManager';
import { MobileInsets } from './core/mobileInsets';
import { extendNewMenu } from './core/newMenu';
import { QuickAddTaskModal } from './modules/tasks/QuickAddTaskModal';
import { DataService } from './core/DataService';
import { FolderIconService } from './core/FolderIconService';
import { iconPackPaths } from './core/pluginPaths';
import { vaultModuleFs } from './core/moduleFs';
import { iconRegistry, loadIconPacks, type IconPackReport } from './core/icons';
import { DashboardModule } from './modules/dashboard/DashboardModule';
import { NavigatorModule } from './modules/navigator/NavigatorModule';
import { UtilitiesModule } from './modules/utilities/UtilitiesModule';
import { WeatherModule } from './modules/weather/WeatherModule';
import { TasksModule } from './modules/tasks/TasksModule';
import { TasksCalendarModule } from './modules/tasks-calendar/TasksCalendarModule';
import { ContentModule } from './modules/content/ContentModule';
import { ProjectsModule } from './modules/projects/ProjectsModule';
import { openProjectSheet } from './modules/projects/openProjectSheet';
import { VIEW_TYPE_CONTENT, VIEW_TYPE_PROJECTS } from './core/constants';
import { JournalModule } from './modules/journal/JournalModule';
import { PrayerModule } from './modules/prayer/PrayerModule';
import { StudyModule } from './modules/study/StudyModule';
import { MediaModule } from './modules/media/MediaModule';
import { SyncModule } from './modules/sync/SyncModule';
import { SearchModule } from './modules/search/SearchModule';
import { EditorModule } from './modules/editor/EditorModule';
import { useZenithStore, resetZenithStore } from './store';
import { externalSettingsPatch } from './core/externalSettings';
import { SecretVault, secretBackend, vaultSecretScope } from './core/secrets';
import type { SettingsSyncService } from './modules/sync/services/settingsSync';
import type { FileSyncService } from './modules/sync/services/fileSync';
import type { FileSyncAuto } from './modules/sync/services/fileSyncAuto';
import { PendingAuthStore } from './modules/sync/services/remotes/oauthPending';
import { ZenithSettingTab } from './settings/ZenithSettingTab';
import { registerUriCapture } from './core/uri/uriCapture';
import { TEST_VERSION } from './core/testBuild';
import { scheduleUpdateCheck } from './core/updateCheck';
import { scheduleFeedbackPrompt } from './core/feedback/feedbackPrompt';
import { openFeedbackModal } from './core/feedback/FeedbackModal';
import { closeOpenDialogs } from './core/openDialog';
import { ZENITH_ICON, registerZenithIcon } from './core/brandIcon';
import { registerQuickAddTaskCommand } from './modules/tasks/commands';
import { dashboardWidgets, type DashboardWidgetDefinition } from './modules/dashboard/widgets';
import { navActions, type NavActionDefinition } from './modules/navigator/navigation';
import { searchSources, type SearchSource } from './modules/search/searchSources';
import { resolveLocale, translateNow } from './core/i18n';
import { moduleNameNow } from './core/moduleLabels';
import { Scheduler } from './core/scheduler';
import { NotificationCenter } from './core/notifications/NotificationCenter';
import { NotificationCenterModal } from './core/notifications/NotificationCenterModal';
import { FirstRunModal } from './core/profiles/FirstRunModal';
import { ZenithApi } from './api/zenithApi';
import { ConfirmModal } from './core/ConfirmModal';
import { TaskWriter } from './modules/tasks/services/taskWriter';
import { resolveTaskTarget } from './modules/tasks/services/taskTarget';

/**
 * ZenithPlugin — Main entry point.
 *
 * Orchestrates module lifecycle via ModuleManager.
 * Each module registers its own views, commands, and event handlers.
 */
export default class ZenithPlugin extends Plugin {
    moduleManager: ModuleManager = new ModuleManager();

    /** Keeps the store in sync with the vault. Created on load. */
    dataService!: DataService;

    /** Decorates the file explorer with user-assigned folder/file icons. */
    folderIconService!: FolderIconService;
    /** The one timer every reminder shares — see `core/scheduler.ts`. */
    scheduler!: Scheduler;
    /** Where reminders are recorded and shown — see `core/notifications`. */
    notifications!: NotificationCenter;

    /**
     * Credentials kept out of `data.json` where Obsidian allows it — see
     * `core/secrets`. Created on load, before the settings are read.
     */
    secrets!: SecretVault;

    /** What each icon pack contributed, and what it couldn't. For settings. */
    iconPackReports: IconPackReport[] = [];

    /**
     * Cross-device settings merge. Owned by `SyncModule` — null whenever that
     * module is switched off, which is why every caller checks.
     */
    settingsSync: SettingsSyncService | null = null;

    /**
     * The file engine. Also owned by `SyncModule`, and null while that module
     * is off. It plans and applies; it has no opinion about when, which is
     * what keeps a run reproducible and testable.
     */
    fileSync: FileSyncService | null = null;

    /**
     * What decides when the file engine runs.
     *
     * Separated from the engine so that "should this happen now" and "what
     * exactly would happen" stay two questions with two answers. Null while
     * the sync module is off.
     */
    fileSyncAuto: FileSyncAuto | null = null;

    /**
     * The authorization the user is part-way through, if any.
     *
     * Lives on the plugin rather than in the settings pane because that is not
     * where it finishes: the browser hands the code back through the
     * `obsidian://` handler, and by then the pane that started the flow may be
     * closed. Unconditional and lifecycle-free — it holds nothing until asked
     * to, so there is nothing to start or stop.
     */
    readonly oauthPending = new PendingAuthStore();

    /**
     * The public API other plugins reach Zenith through:
     * `app.plugins.getPlugin('zenith').api`. See `src/api/types.ts`. Null
     * until the modules have loaded, so a companion never meets a Zenith
     * that is half there.
     */
    api: ZenithApi | null = null;

    /** Set when Obsidian unloads the plugin; late callbacks check it. */
    private unloaded = false;

    /**
     * `workspace.onLayoutReady`, but not after the plugin has gone: a plugin
     * switched off while Obsidian is still starting would otherwise run its
     * startup work — and register things nobody will clean up — afterwards.
     */
    whenLayoutReady(fn: () => void): void {
        this.app.workspace.onLayoutReady(() => {
            if (!this.unloaded) fn();
        });
    }

    /** Whether Obsidian has unloaded this instance. */
    get isUnloaded(): boolean {
        return this.unloaded;
    }

    /** Disposers for store subscriptions — cleaned up on unload. */
    private disposers: Array<() => void> = [];

    /**
     * In-memory copy of the persisted plugin data. We mutate this and save it
     * with a debounce, so rapid settings changes (e.g. typing a folder path)
     * don't kick off overlapping read-modify-write cycles.
     */
    private pluginData: Record<string, unknown> = {};

    /**
     * Debounced writer for `pluginData` — trailing debounce, so a burst of
     * changes (e.g. typing a folder path) collapses into one write ~500 ms
     * after the last change. `.cancel()`-able + flushed on unload.
     */
    private persistData = debounce(
        () => {
            if (!this.restarting) void this.saveData(this.pluginData);
        },
        500,
        true
    );

    /** data.json was just replaced, and Obsidian is on its way to reading it again. */
    private restarting = false;

    /**
     * Start Obsidian again on other settings: the last step of putting a test
     * vault back (`core/testBaseline.ts`). What is in memory is not saved over
     * them on the way out, and what settings sync remembers of the old ones
     * goes too, or it would bring them back.
     */
    async restartWith(data: Record<string, unknown> | null): Promise<void> {
        if (data) {
            this.restarting = true;
            this.persistData.cancel();
            await this.saveData(data);
            const memory = `${this.manifest.dir ?? ''}/sync`;
            const { adapter } = this.app.vault;
            if (this.manifest.dir && (await adapter.exists(memory))) {
                await adapter.rmdir(memory, true);
            }
        }
        (
            this.app as unknown as { commands: { executeCommandById(id: string): boolean } }
        ).commands.executeCommandById('app:reload');
    }

    /** What covers each view on a phone; `null` on desktop. */
    mobileInsets: MobileInsets | null = null;

    /**
     * Apply (or clear) the custom accent color across Zenith views: a custom
     * property on `<body>` that `variables.css` reads. An empty value removes
     * it, and the theme's accent shows again.
     */
    private applyAccent(color: string): void {
        const c = color.trim();
        document.body.setCssProps({
            '--zenith-accent-user': c,
            '--zenith-accent-user-hover': c ? `color-mix(in srgb, ${c} 86%, white)` : '',
        });
    }

    /** Keep Zenith's own surfaces RTL when its independent locale is Arabic. */
    private applyDirection(): void {
        document.body.toggleClass(
            'zenith-rtl',
            resolveLocale(useZenithStore.getState().settings.language) === 'ar'
        );
    }

    /**
     * Publish appearance settings as classes on `<body>`.
     *
     * `.zenith-root` is created per view, and there are several of them; the
     * body is the one element every Zenith surface — including portalled
     * dialogs — sits inside.
     */
    private applyAppearance(): void {
        const { uiDensity, uiAnimations } = useZenithStore.getState().settings;
        const body = document.body;
        for (const density of ['compact', 'comfortable', 'spacious']) {
            body.toggleClass(`zenith-density-${density}`, uiDensity === density);
        }
        body.toggleClass('zenith-no-motion', !uiAnimations);
    }

    async onload(): Promise<void> {
        const startedAt = Date.now();

        // A test build says which commit is running (scripts/testVersion.mjs).
        // Obsidian reads the manifest at its own start only, so after a reload
        // in place it would still name the build before this one.
        if (TEST_VERSION) this.manifest.version = TEST_VERSION;

        // The store is a module-level singleton that outlives the plugin, so a
        // re-enable would otherwise start on whatever the last instance left
        // in it. Cleaned here rather than on the way out: unload cannot own
        // this ordering, because Obsidian does not await it — see `onunload`.
        resetZenithStore();

        // ── Restore persisted settings ───────────────
        this.pluginData = ((await this.loadData()) as Record<string, unknown> | null) ?? {};
        const backend = secretBackend(this.app);
        this.secrets = new SecretVault(backend, backend ? vaultSecretScope(this.app) : '');
        if (this.pluginData.settings) {
            const { settings, migrated } = this.secrets.fromDisk(this.pluginData.settings);
            useZenithStore.getState().loadSettings(settings);
            // Credentials found in the file have just moved to the secret
            // store; the file is written again without them.
            if (migrated) {
                this.pluginData.settings = this.secrets.toDisk(useZenithStore.getState().settings);
                this.persistData();
            }
        }
        // Beside the settings, not inside them: a notification happened on
        // this device, and is nobody's setting.
        useZenithStore.getState().loadNotifications(this.pluginData.notifications);

        // ── Reminders ────────────────────────────────
        // Before the modules, which register what they want to be reminded
        // of as they load; started once they have (see below).
        this.scheduler = new Scheduler({
            now: () => Date.now(),
            setTimer: (fn, ms) => window.setTimeout(fn, ms),
            clearTimer: (handle) => window.clearTimeout(handle),
            loadWatermark: () => useZenithStore.getState().notifications.watermark,
            saveWatermark: (at) =>
                useZenithStore.getState().updateNotifications((s) => ({ ...s, watermark: at })),
        });
        this.notifications = new NotificationCenter(this, this.scheduler);
        this.disposers.push(this.scheduler.register(this.notifications));
        this.disposers.push(() => this.scheduler.stop());

        // ── Register built-in modules ───────────────
        this.moduleManager.register(new DashboardModule(this));
        this.moduleManager.register(new NavigatorModule(this));
        this.moduleManager.register(new UtilitiesModule(this));
        this.moduleManager.register(new WeatherModule(this));
        this.moduleManager.register(new TasksModule(this));
        this.moduleManager.register(new TasksCalendarModule(this));
        this.moduleManager.register(new ContentModule(this));
        this.moduleManager.register(new ProjectsModule(this));
        this.moduleManager.register(new JournalModule(this));
        this.moduleManager.register(new PrayerModule(this));
        this.moduleManager.register(new StudyModule(this));
        this.moduleManager.register(new MediaModule(this));
        this.moduleManager.register(new SyncModule(this));
        this.moduleManager.register(new SearchModule(this));
        this.moduleManager.register(new EditorModule(this));

        // Sync available modules with the store so UI can render them
        useZenithStore.getState().setAvailableModules(this.moduleManager.getAvailableManifests());

        // ── Load all active modules (registers views & commands) ──
        const activeIds = useZenithStore.getState().settings.activeModuleIds;
        await this.moduleManager.loadAll(activeIds);
        useZenithStore.getState().setLoadedModules(this.moduleManager.getLoadedModuleIds());

        // ── Public API ───────────────────────────────
        // After the modules, whose registries it hands out.
        this.api = this.createApi();

        // Every module that wants reminders has registered its source by now,
        // so what was missed while Obsidian was closed is caught up for all of
        // them — including when the plugin is switched on mid-session and the
        // layout is ready already.
        this.whenLayoutReady(() => {
            this.scheduler.start();
            // A companion that loaded first is waiting for this; one that
            // loads later finds `api` on the plugin.
            if (this.api) this.app.workspace.trigger('zenith:api-ready', this.api);
            // A config that started empty is offered a template, once. An
            // upgraded one never is — see the v10 migration.
            if (!useZenithStore.getState().settings.profilesOnboarded) {
                new FirstRunModal(this.app, this).open();
            }
            // A newer Zenith, when there is one — see `core/updateCheck.ts`.
            this.disposers.push(scheduleUpdateCheck(this.manifest.id, this.manifest.version));
            // Five days in, ask once how Zenith is working out — see `core/feedback`.
            this.disposers.push(scheduleFeedbackPrompt(this));
            // Icon packs are read from disk, one file at a time, and nothing
            // needs them to draw the first frame: whatever shows an icon from
            // a pack listens to the registry and redraws when they arrive.
            // Awaiting them here used to hold up every module behind them.
            void this.loadIconPacks();
        });

        // ── Settings Tab ─────────────────────────────
        const settingTab = new ZenithSettingTab(this.app, this);
        this.addSettingTab(settingTab);
        this.disposers.push(settingTab.followLanguage());

        // ── Links from outside: `obsidian://zenith?do=…` ──
        registerUriCapture(this);

        // ── Global commands (available regardless of active view) ──
        registerQuickAddTaskCommand(this);
        this.addCommand({
            id: 'open-notifications',
            name: translateNow('command.open-notifications'),
            callback: () => new NotificationCenterModal(this).open(),
        });
        this.addCommand({
            id: 'send-feedback',
            name: translateNow('command.send-feedback'),
            callback: () => openFeedbackModal(this),
        });

        // ── Reactive vault ↔ store sync ──────────────
        this.dataService = new DataService(this);
        this.dataService.start();
        this.register(() => this.dataService.stop());

        // ── File-explorer folder/file icons ──────────
        this.folderIconService = new FolderIconService(this);
        this.folderIconService.start();

        // ── Custom accent color ──────────────────────
        this.applyAccent(useZenithStore.getState().settings.accentColor);
        this.register(() => this.applyAccent(''));
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.settings.accentColor,
                (color) => this.applyAccent(color)
            )
        );

        // ── Clear of a phone's own chrome ────────────
        if (Platform.isMobile) {
            this.mobileInsets = new MobileInsets(this);
            this.mobileInsets.start();
            this.register(() => {
                this.mobileInsets?.stop();
                this.mobileInsets = null;
            });
            // Once the layout is ready: Obsidian's bar is made with it.
            this.app.workspace.onLayoutReady(() => {
                this.register(
                    extendNewMenu(this.app, [
                        {
                            title: () => translateNow('today.kind.task'),
                            icon: 'lucide-circle-check',
                            offered: () =>
                                useZenithStore.getState().loadedModuleIds.includes('tasks'),
                            run: () => new QuickAddTaskModal(this.app, this).open(),
                        },
                        {
                            // On its own page only: a project is made once in a while.
                            title: () => translateNow('projects.add'),
                            icon: 'lucide-folder-kanban',
                            offered: () =>
                                this.app.workspace.getMostRecentLeaf()?.view.getViewType() ===
                                VIEW_TYPE_PROJECTS,
                            run: () => openProjectSheet(this),
                        },
                        {
                            title: () => translateNow('content.newInMenu'),
                            icon: 'lucide-book-plus',
                            offered: () =>
                                this.app.workspace.getMostRecentLeaf()?.view.getViewType() ===
                                VIEW_TYPE_CONTENT,
                            run: () => useZenithStore.getState().setContentRequest('add'),
                        },
                    ])
                );
            });
        }

        // ── Language direction ───────────────────────
        this.applyDirection();
        this.register(() => document.body.removeClass('zenith-rtl'));
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.settings.language,
                () => this.applyDirection()
            )
        );

        // ── Density / motion ─────────────────────────
        this.applyAppearance();
        this.register(() => {
            document.body.removeClasses([
                'zenith-density-compact',
                'zenith-density-comfortable',
                'zenith-density-spacious',
                'zenith-no-motion',
            ]);
        });
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => `${state.settings.uiDensity}|${state.settings.uiAnimations}`,
                () => this.applyAppearance()
            )
        );

        // ── Ribbon icon → opens default (or first active) module ──
        registerZenithIcon();
        this.addRibbonIcon(ZENITH_ICON, 'Zenith', () => this.openDefaultModule());

        // ── Persist notifications on change, the same way ──
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.notifications,
                (notifications) => {
                    this.pluginData.notifications = notifications;
                    this.persistData();
                }
            )
        );

        // ── Persist settings on change (debounced, in-memory) ──
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.settings,
                (settings) => {
                    this.pluginData.settings = this.secrets.toDisk(settings);
                    this.persistData();
                }
            )
        );

        // ── React to module enable/disable without an Obsidian restart ──
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.settings.activeModuleIds,
                (activeIds, prevActiveIds) => {
                    void this.syncActiveModules(activeIds, prevActiveIds);
                }
            )
        );

        // ── Re-parse when the watched folder paths change ──
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.settings.tasksFolderPath,
                () => {
                    void this.reloadTasksAndProjects();
                }
            )
        );
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.settings.projectsFolderPath,
                () => {
                    void this.reloadTasksAndProjects();
                }
            )
        );
        this.disposers.push(
            useZenithStore.subscribe(
                (state) => state.settings.contentFolderPath,
                () => {
                    void this.dataService.reloadContent();
                }
            )
        );
        // The journal folder and its filename pattern both decide which files
        // are daily notes at all — and daily notes are a task source too, so a
        // change to either re-parses both collections.
        this.disposers.push(
            useZenithStore.subscribe(
                (state) =>
                    `${state.settings.journalFolderPath}\0${state.settings.journalDateFormat}`,
                () => {
                    void this.dataService.reloadJournal();
                    void this.reloadTasksAndProjects();
                }
            )
        );

        // One line, not fifteen.
        //
        // Every module used to announce itself, which on a full vault buried
        // the warnings underneath — and the warnings are the only part of a
        // successful load worth reading. What is actually useful about a load
        // is that it finished and how long it took; both fit on one line.
        const modules = this.moduleManager.getLoadedModuleIds().length;
        console.debug(
            `Zenith ${this.manifest.version}: ready in ${Date.now() - startedAt} ms (${modules} modules)`
        );
    }

    /**
     * Teardown, synchronously — because that is the only kind Obsidian runs.
     *
     * `Plugin.onunload()` is declared `void` in the API and is not awaited, so
     * anything written after an `await` in here does not run during unload at
     * all: it resumes whenever the event loop gets round to it, which on a
     * disable-then-enable is after the NEXT instance has already called
     * `onload()` and filled the store.
     *
     * This method used to be `async` and to end by resetting that store. The
     * sequence that produced was: save starts and yields, the new instance
     * loads and restores the user's settings, the old continuation wakes up
     * and resets the store to defaults, and the new instance's own settings
     * subscriber — now live — sees that change and writes the defaults to
     * `data.json`. Cleaning the slate moved to the top of `onload`, which can
     * own the ordering because it is the one Obsidian waits for.
     */
    onunload(): void {
        this.unloaded = true;
        // A dialog still on screen is drawn on `<body>`, out of every view's reach.
        closeOpenDialogs();

        // Companions first, while everything they registered is still there
        // to be taken back.
        if (this.api) {
            this.app.workspace.trigger('zenith:api-unload');
            this.api.dispose();
            this.api = null;
        }

        // Stop listening BEFORE tearing down so late store writes don't persist.
        this.disposers.forEach((d) => d());
        this.disposers = [];

        // Only a write still waiting in the debounce is made, started rather
        // than awaited: the data is already assembled, and the write either
        // lands or the process is going away regardless. Writing every time
        // — even with nothing new — touched data.json on every close, and
        // under Obsidian Sync that is a settings file each device keeps
        // handing back to the others.
        this.persistData.run();

        // Nothing below depends on this finishing any more, which is what
        // makes it safe to let go of.
        void this.moduleManager.unloadAll();
    }

    /**
     * `data.json` was replaced from outside — Obsidian Sync, iCloud, another
     * program — while Zenith was running.
     *
     * Without this the copy in memory simply won, and the next save wrote it
     * back over whatever had arrived. What arrives is another device's file,
     * though, so it is not adopted wholesale either: only the settings that
     * are meant to travel are taken from it, the way settings sync would take
     * them, and everything this device keeps to itself — layout, which modules
     * run here, credentials, the notification history — stays as it is.
     *
     * When settings sync is running it owns that question, with timestamps a
     * whole-file copy does not carry, so it is asked to look instead.
     */
    async onExternalSettingsChange(): Promise<void> {
        if (this.settingsSync?.getStatus().enabled) {
            void this.settingsSync.pull();
            return;
        }
        const patch = externalSettingsPatch(
            useZenithStore.getState().settings,
            await this.loadData()
        );
        if (Object.keys(patch).length > 0) useZenithStore.getState().updateSettings(patch);
    }

    /**
     * Open the configured default module. Falls back to the first loaded module
     * (with a Notice) when the default is disabled, so the ribbon click never
     * silently does nothing.
     */
    private openDefaultModule(): void {
        const { defaultModuleId } = useZenithStore.getState().settings;
        const loadedIds = this.moduleManager.getLoadedModuleIds();

        let target = loadedIds.includes(defaultModuleId)
            ? this.moduleManager.get(defaultModuleId)
            : undefined;

        if (!target) {
            const fallbackId = loadedIds[0];
            target = fallbackId ? this.moduleManager.get(fallbackId) : undefined;
            if (target) {
                new Notice(
                    translateNow('notice.defaultModuleInactive', {
                        id: defaultModuleId,
                        name: moduleNameNow(target),
                    })
                );
            }
        }

        if (target) {
            void target.activateView();
        } else {
            new Notice(translateNow('notice.noActiveModules'));
        }
    }

    /**
     * Read `<plugin>/icons/*` into the icon registry.
     *
     * Failures are per-file and reported on the settings page rather than
     * thrown: one malformed `.svg` in a downloaded pack must not be able to stop
     * the plugin from starting.
     */
    async loadIconPacks(): Promise<void> {
        const paths = iconPackPaths(this);
        if (!paths) return;
        try {
            const reports = await loadIconPacks(
                vaultModuleFs(this.app.vault.adapter),
                paths.root,
                iconRegistry
            );
            if (!this.unloaded) this.iconPackReports = reports;
        } catch (err) {
            console.error('Zenith: failed to read icon packs', err);
            this.iconPackReports = [];
        }
    }

    /** Reload tasks first and then projects, which aggregate from `store.tasks`. */
    private async reloadTasksAndProjects(): Promise<void> {
        if (!this.dataService) return;
        await this.dataService.reloadTasks();
        await this.dataService.reloadProjects();
    }

    /**
     * Load/unload modules to match `activeIds` (called when settings change).
     * Keeps the store's `loadedModuleIds` in sync with reality and refreshes
     * only the collections whose module state changed.
     */
    private async syncActiveModules(
        activeIds: string[],
        prevActiveIds?: string[]
    ): Promise<void> {
        await this.moduleManager.syncActive(activeIds);
        useZenithStore.getState().setLoadedModules(this.moduleManager.getLoadedModuleIds());
        if (!this.dataService) return;

        const changed = (id: string) =>
            !prevActiveIds || prevActiveIds.includes(id) !== activeIds.includes(id);
        const dailyBefore = prevActiveIds
            ? prevActiveIds.includes('journal') || prevActiveIds.includes('prayer')
            : undefined;
        const dailyNow = activeIds.includes('journal') || activeIds.includes('prayer');

        const tasksSourcesChanged = changed('journal') || changed('projects');
        const work: Array<Promise<void>> = [];
        if (tasksSourcesChanged) work.push(this.dataService.reloadTasks());
        if (changed('content')) work.push(this.dataService.reloadContent());
        if (dailyBefore === undefined || dailyBefore !== dailyNow) {
            work.push(this.dataService.reloadJournal());
        }
        await Promise.all(work);

        if (tasksSourcesChanged || changed('projects')) {
            await this.dataService.reloadProjects();
        }
    }

    /** What the public API needs of the running plugin — see `api/zenithApi.ts`. */
    private createApi(): ZenithApi {
        return new ZenithApi({
            zenithVersion: this.manifest.version,
            isModuleActive: (id) => this.moduleManager.getLoadedModuleIds().includes(id),
            registerSource: (source) => this.scheduler.register(source),
            reschedule: () => this.scheduler.reschedule(),
            notify: (draft, late) => this.notifications.notify(draft, late),
            confirm: (opts) => new ConfirmModal(this.app, opts).ask(),
            resolveTaskTarget: () =>
                resolveTaskTarget(this.app, useZenithStore.getState().settings),
            addTask: (folder, input, target) =>
                new TaskWriter(this.app).addTask(folder, input, target),
            setTaskStatus: (task, status) =>
                new TaskWriter(this.app).setStatusInFile(
                    task.filePath,
                    task.lineNumber,
                    status,
                    task.title
                ),
        });
    }

    /**
     * Register a widget on the dashboard. A module calls this from its
     * `onload()`, and calls the disposer it returns from its `onunload()`.
     */
    registerDashboardWidget(def: DashboardWidgetDefinition): () => void {
        return dashboardWidgets.register(def);
    }

    /**
     * Add a button to the navigation launcher (see `navigation.ts`). Called
     * from a module's `onload()`, disposed from its `onunload()` — the same
     * contract as `registerDashboardWidget`.
     *
     * Kept independent of the navigator module being active: a module should
     * not have to check whether the launcher is switched on before offering a
     * way into its view.
     */
    registerNavAction(def: NavActionDefinition): () => void {
        return navActions.register(def);
    }

    /**
     * Give the Search panel something to find (see `searchSources.ts`). Same
     * contract as `registerNavAction`, and for the same reason independent of
     * the search module being on.
     */
    registerSearchSource(source: SearchSource): () => void {
        return searchSources.register(source);
    }
}
