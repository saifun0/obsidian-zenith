import { shallow } from 'zustand/shallow';
import { resolveLocale, translate } from '../core/i18n';
import { PRIORITIES, TASK_STATUSES } from '../core/constants';
import type { EventSource, SourceEvent } from '../core/scheduler';
import type { NotificationDraft } from '../core/notifications/NotificationCenter';
import type { OpenTarget } from '../core/notifications/notificationState';
import { dashboardWidgets } from '../modules/dashboard/widgets';
import { navActions } from '../modules/navigator/navigation';
import { searchSources, type SearchItem } from '../modules/search/searchSources';
import type { TaskInput } from '../modules/tasks/services/taskFormat';
import type { TaskTarget } from '../modules/tasks/services/taskTarget';
import { useZenithStore } from '../store';
import type { ZenithStore } from '../store/types';
import type { Task } from '../store/taskSlice';
import { domWidgetComponent } from './domWidget';
import { compareTimetables, isNoChange, readProposal } from './studyProposal';
import type {
    CompanionPlugin,
    ZenithApi as PublicApi,
    ZenithClient as PublicClient,
    ZenithContentItem,
    ZenithEvent,
    ZenithJournalEntry,
    ZenithNewTask,
    ZenithNotification,
    ZenithOpenTarget,
    ZenithProject,
    ZenithProposalResult,
    ZenithReminderSource,
    ZenithSearchItem,
    ZenithSearchSource,
    ZenithTask,
    ZenithTaskFilter,
    ZenithTaskStatus,
    ZenithTaskTarget,
    ZenithTimetable,
    ZenithTimetableProposal,
    ZenithWidget,
    ZenithNavAction,
} from './types';

/** The API's own version. A breaking change to `types.ts` is a new major. */
export const API_VERSION = '1.0.0';

/**
 * What the API needs of Zenith, and nothing more — so the tests can stand in
 * for a running plugin with a handful of functions.
 */
export interface ApiHost {
    zenithVersion: string;
    isModuleActive(id: string): boolean;
    registerSource(source: EventSource): () => void;
    reschedule(): void;
    notify(draft: NotificationDraft, late: boolean): void;
    /** Ask the user a yes-or-no question in Zenith's own dialog. */
    confirm(opts: { title: string; body: string; confirmText: string; cancelText: string }): Promise<boolean>;
    /** Where a task typed in Zenith would go now; null is the inbox. */
    resolveTaskTarget(): Promise<TaskTarget | null>;
    addTask(folder: string, input: TaskInput, target: TaskTarget | null): Promise<{ filePath: string; line: string }>;
    setTaskStatus(task: Task, status: ZenithTaskStatus): Promise<boolean>;
}

class ZenithGoneError extends Error {
    constructor(owner: string) {
        super(`Zenith API: the handle of "${owner}" is closed — Zenith or the plugin has unloaded.`);
        this.name = 'ZenithGoneError';
    }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A plugin id as Zenith namespaces it. Obsidian ids are kebab-case already. */
const safeId = (raw: string): string => raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-');

/** Run another plugin's callback without letting it take Zenith down with it. */
function guarded<T>(owner: string, what: string, fn: () => T, fallback: T): T {
    try {
        return fn();
    } catch (err) {
        console.error(`Zenith API: ${what} of "${owner}" failed`, err);
        return fallback;
    }
}

const copy = <T>(value: T): T => structuredClone(value);

function toPublicTask(t: Task): ZenithTask {
    return {
        id: t.id,
        title: t.title,
        status: t.status,
        completed: t.completed,
        priority: t.priority,
        tags: [...t.tags],
        dueDate: t.dueDate,
        startDate: t.startDate,
        scheduledDate: t.scheduledDate,
        doneDate: t.doneDate,
        recurrence: t.recurrence,
        filePath: t.filePath,
        lineNumber: t.lineNumber,
        subtasks: t.subtasks.map((s) => ({ title: s.title, status: s.status, dueDate: s.dueDate })),
    };
}

/** Does a task pass a filter? Exported for the tests. */
export function matchesTaskFilter(t: ZenithTask, f: ZenithTaskFilter | undefined): boolean {
    if (!f) return true;
    if (f.status) {
        const wanted = Array.isArray(f.status) ? f.status : [f.status];
        if (!wanted.includes(t.status)) return false;
    }
    if (f.tags?.length && !f.tags.every((tag) => t.tags.includes(tag.replace(/^#/, '')))) {
        return false;
    }
    if (f.dueFrom && (!t.dueDate || t.dueDate < f.dueFrom)) return false;
    if (f.dueTo && (!t.dueDate || t.dueDate > f.dueTo)) return false;
    if (f.filePath && t.filePath !== f.filePath) return false;
    return true;
}

/** A task as the writer takes it, or the reason it cannot be one. */
export function readNewTask(task: ZenithNewTask): TaskInput | string {
    const title = typeof task?.title === 'string' ? task.title.replace(/\s+/g, ' ').trim() : '';
    if (!title) return 'a task needs a title';
    const date = (v: unknown, name: string): string | undefined => {
        if (v === undefined || v === '') return undefined;
        if (typeof v !== 'string' || !DATE.test(v)) throw new Error(`${name} must be YYYY-MM-DD`);
        return v;
    };
    try {
        const dueDate = date(task.dueDate, 'dueDate');
        const dueTime =
            dueDate && typeof task.dueTime === 'string' && TIME.test(task.dueTime)
                ? task.dueTime
                : undefined;
        return {
            title,
            priority: (PRIORITIES as readonly string[]).includes(task.priority ?? '')
                ? task.priority!
                : 'none',
            tags: (task.tags ?? [])
                .map((tag) => String(tag).replace(/^#/, '').trim())
                .filter((tag) => tag && !/\s/.test(tag)),
            dueDate,
            dueTime,
            startDate: date(task.startDate, 'startDate'),
            scheduledDate: date(task.scheduledDate, 'scheduledDate'),
            // One line each, like the title: a line break inside one would
            // write the rest of it into the note as lines of its own.
            subtasks: (task.subtasks ?? [])
                .map((s) => String(s).replace(/\s+/g, ' ').trim())
                .filter(Boolean),
        };
    } catch (err) {
        return err instanceof Error ? err.message : String(err);
    }
}

function readOpen(open: ZenithOpenTarget | undefined): OpenTarget | undefined {
    if (!open || typeof open !== 'object') return undefined;
    if ('path' in open && typeof open.path === 'string') {
        return { path: open.path, line: typeof open.line === 'number' ? open.line : undefined };
    }
    if ('view' in open && typeof open.view === 'string') return { view: open.view };
    if ('command' in open && typeof open.command === 'string') return { command: open.command };
    return undefined;
}

/** What each event watches in the store. */
const EVENT_SELECTORS: Record<ZenithEvent, (s: ZenithStore) => unknown[]> = {
    'tasks-changed': (s) => [s.tasks],
    'journal-changed': (s) => [s.journalEntries],
    'projects-changed': (s) => [s.projects],
    'content-changed': (s) => [s.contentItems],
    'study-changed': (s) => [
        s.settings.studySchedule,
        s.settings.studyTwoWeeks,
        s.settings.studyWeekAnchor,
        s.settings.studyTermStart,
        s.settings.studyTermEnd,
    ],
    'locale-changed': (s) => [resolveLocale(s.settings.language)],
    'modules-changed': (s) => [s.loadedModuleIds.join('\n')],
};

interface ReminderEvent extends SourceEvent {
    note: ZenithNotification & { at: number };
}

/**
 * One plugin's handle. Keeps every disposer of what it registered, so that
 * whichever of the two plugins goes first, nothing of the companion's is
 * left behind in Zenith.
 */
class Client implements PublicClient {
    readonly version = API_VERSION;
    private readonly disposers = new Set<() => void>();
    private closed = false;
    private reminders: ZenithReminderSource | null = null;
    private sourceDisposer: (() => void) | null = null;

    constructor(
        private readonly host: ApiHost,
        readonly owner: string,
        readonly ownerName: string
    ) {}

    get zenithVersion(): string {
        return this.host.zenithVersion;
    }

    get alive(): boolean {
        return !this.closed;
    }

    /** The scheduler source, and so the name in the muted list. */
    get sourceId(): string {
        return `ext:${this.owner}`;
    }

    private ns(id: string): string {
        return `ext.${this.owner}.${safeId(id)}`;
    }

    /** Keep a disposer; returns one that also forgets it. */
    private track(dispose: () => void): () => void {
        if (this.closed) {
            dispose();
            return () => {};
        }
        let done = false;
        const once = () => {
            if (done) return;
            done = true;
            this.disposers.delete(once);
            guarded(this.owner, 'a disposer', dispose, undefined);
        };
        this.disposers.add(once);
        return once;
    }

    private ensureOpen(): void {
        if (this.closed) throw new ZenithGoneError(this.owner);
    }

    locale(): string {
        return resolveLocale(useZenithStore.getState().settings.language);
    }

    isModuleActive(id: string): boolean {
        return !this.closed && this.host.isModuleActive(id);
    }

    on(event: ZenithEvent, cb: () => void): () => void {
        const select = EVENT_SELECTORS[event];
        if (this.closed || !select || typeof cb !== 'function') return () => {};
        const unsubscribe = useZenithStore.subscribe(
            select,
            () => guarded(this.owner, `its "${event}" listener`, cb, undefined),
            { equalityFn: shallow }
        );
        return this.track(unsubscribe);
    }

    // ── Reading ─────────────────────────────────────

    readonly tasks = {
        list: (filter?: ZenithTaskFilter): ZenithTask[] => {
            if (this.closed) return [];
            return useZenithStore
                .getState()
                .tasks.map(toPublicTask)
                .filter((t) => matchesTaskFilter(t, filter));
        },
        create: async (
            task: ZenithNewTask,
            target?: ZenithTaskTarget
        ): Promise<{ filePath: string; line: string }> => {
            this.ensureOpen();
            const input = readNewTask(task);
            if (typeof input === 'string') throw new Error(`Zenith API: ${input}`);
            const named =
                target && typeof target.filePath === 'string' && target.filePath.trim()
                    ? target.filePath.trim()
                    : null;
            // A task line belongs in a note. The writer appends to whatever
            // file it is given, and a canvas or a JSON file with a checkbox at
            // its end is a broken file.
            if (named !== null && !named.toLowerCase().endsWith('.md')) {
                throw new Error('Zenith API: a task target must be a Markdown note (.md)');
            }
            const where: TaskTarget | null =
                named !== null
                    ? { filePath: named, heading: target?.heading }
                    : await this.host.resolveTaskTarget();
            const { tasksFolderPath } = useZenithStore.getState().settings;
            return this.host.addTask(tasksFolderPath, input, where);
        },
        setStatus: async (id: string, status: ZenithTaskStatus): Promise<boolean> => {
            this.ensureOpen();
            if (!(TASK_STATUSES as readonly string[]).includes(status)) return false;
            const task = useZenithStore.getState().tasks.find((t) => t.id === id);
            if (!task) return false;
            return this.host.setTaskStatus(task, status);
        },
    };

    readonly journal = {
        get: (date: string): ZenithJournalEntry | null => {
            if (this.closed) return null;
            const e = useZenithStore.getState().journalEntries.find((j) => j.date === date);
            return e ? toPublicEntry(e) : null;
        },
        list: (from: string, to: string): ZenithJournalEntry[] => {
            if (this.closed) return [];
            return useZenithStore
                .getState()
                .journalEntries.filter((j) => j.date >= from && j.date <= to)
                .sort((a, b) => a.date.localeCompare(b.date))
                .map(toPublicEntry);
        },
    };

    readonly projects = {
        list: (): ZenithProject[] =>
            this.closed
                ? []
                : useZenithStore.getState().projects.map((p) => ({
                      id: p.id,
                      filePath: p.filePath,
                      title: p.title,
                      status: p.status,
                      priority: p.priority,
                      startDate: p.startDate,
                      targetDate: p.targetDate,
                      tags: [...p.tags],
                  })),
    };

    readonly content = {
        list: (): ZenithContentItem[] =>
            this.closed
                ? []
                : useZenithStore.getState().contentItems.map((c) => ({
                      id: c.id,
                      title: c.title,
                      type: c.type,
                      status: c.status,
                      rating: c.rating,
                      tags: [...c.tags],
                      filePath: c.filePath,
                  })),
    };

    // ── Study ───────────────────────────────────────

    readonly study = {
        timetable: (): ZenithTimetable => {
            const s = useZenithStore.getState().settings;
            return {
                bells: copy(s.studySchedule.bells),
                lessons: s.studySchedule.lessons.map(({ id: _id, ...l }) => copy(l)),
                twoWeeks: s.studyTwoWeeks,
                weekAnchor: s.studyWeekAnchor,
                termStart: s.studyTermStart,
                termEnd: s.studyTermEnd,
            };
        },
        propose: async (proposal: ZenithTimetableProposal): Promise<ZenithProposalResult> => {
            this.ensureOpen();
            if (!this.host.isModuleActive('study')) return 'module-off';
            const next = readProposal(proposal ?? { bells: [], lessons: [] });
            if (!next.schedule.lessons.length) return 'invalid';

            const read = () => {
                const s = useZenithStore.getState().settings;
                return {
                    schedule: s.studySchedule,
                    twoWeeks: s.studyTwoWeeks,
                    weekAnchor: s.studyWeekAnchor,
                    termStart: s.studyTermStart,
                    termEnd: s.studyTermEnd,
                };
            };
            const current = read();
            const change = compareTimetables(current, next);
            if (isNoChange(change)) return 'unchanged';

            const locale = resolveLocale(useZenithStore.getState().settings.language);
            const t = (key: string, params?: Record<string, string | number>) =>
                translate(locale, key, params);
            const body = [
                t('api.study.offer', {
                    plugin: this.ownerName,
                    count: next.schedule.lessons.length,
                }),
                t('api.study.change', { added: change.added, removed: change.removed }),
                change.bellsChanged ? t('api.study.bells') : '',
                current.schedule.lessons.length
                    ? t('api.study.replaces', { count: current.schedule.lessons.length })
                    : '',
            ]
                .filter(Boolean)
                .join(' ');
            const yes = await this.host.confirm({
                title: t('api.study.title'),
                body,
                confirmText: t('api.study.apply'),
                cancelText: t('api.study.cancel'),
            });
            if (!yes || this.closed) return 'declined';

            useZenithStore.getState().updateSettings({
                studySchedule: next.schedule,
                studyTwoWeeks: next.twoWeeks,
                ...(next.weekAnchor !== undefined ? { studyWeekAnchor: next.weekAnchor } : {}),
                ...(next.termStart !== undefined ? { studyTermStart: next.termStart } : {}),
                ...(next.termEnd !== undefined ? { studyTermEnd: next.termEnd } : {}),
            });
            return 'applied';
        },
    };

    // ── Interface ───────────────────────────────────

    readonly ui = {
        registerDashboardWidget: (widget: ZenithWidget): (() => void) => {
            if (this.closed || !widget || typeof widget.render !== 'function') return () => {};
            const dispose = dashboardWidgets.register({
                id: this.ns(widget.id),
                title: widget.title,
                description: widget.description,
                icon: widget.icon,
                sizes: widget.sizes?.filter((s) => s === 'sm' || s === 'md'),
                rows: widget.rows,
                autoHeight: widget.autoHeight,
                order: widget.order ?? 200,
                group: this.ownerName,
                component: domWidgetComponent(widget, this.owner),
            });
            return this.track(dispose);
        },
        registerNavAction: (action: ZenithNavAction): (() => void) => {
            if (this.closed || !action) return () => {};
            const onClick = action.onClick;
            const dispose = navActions.register({
                id: this.ns(action.id),
                label: action.label,
                description: action.description,
                icon: action.icon,
                order: action.order ?? 200,
                viewType: action.viewType,
                onClick: onClick
                    ? () => guarded(this.owner, 'a nav action', () => void onClick(), undefined)
                    : undefined,
            });
            return this.track(dispose);
        },
        registerSearchSource: (source: ZenithSearchSource): (() => void) => {
            if (this.closed || !source) return () => {};
            const id = this.ns(source.id);
            const wrap = (item: ZenithSearchItem): SearchItem => ({
                id: `${id}:${item.id}`,
                title: item.title,
                aliases: item.aliases,
                tags: item.tags,
                detail: item.detail,
                icon: item.icon,
                run: () => guarded(this.owner, 'a search row', () => item.run(), undefined),
                reveal: item.reveal
                    ? () => guarded(this.owner, 'a search row', () => item.reveal!(), undefined)
                    : undefined,
            });
            const { items, suggest } = source;
            const dispose = searchSources.register({
                id,
                label: source.label,
                icon: source.icon,
                order: source.order ?? 200,
                items: items
                    ? () => guarded(this.owner, 'its search items', items, []).map(wrap)
                    : undefined,
                suggest: suggest
                    ? (q) =>
                          guarded(this.owner, 'its search suggestions', () => suggest(q), []).map(
                              wrap
                          )
                    : undefined,
            });
            return this.track(dispose);
        },
    };

    // ── Notifications ───────────────────────────────

    /**
     * The scheduler source standing for this plugin. Registered the first
     * time the plugin says anything, which is also what puts it in the
     * settings' list of sources that may be kept quiet.
     */
    private ensureSource(): void {
        if (this.sourceDisposer || this.closed) return;
        const source: EventSource<ReminderEvent> = {
            id: this.sourceId,
            events: (from, to) => {
                const r = this.reminders;
                if (!r) return [];
                return guarded(this.owner, 'its reminders', () => r.events(from, to), [])
                    .filter((n) => n && typeof n.at === 'number' && typeof n.key === 'string')
                    .map((note) => ({ key: `${this.sourceId}:${note.key}`, at: note.at, note }));
            },
            deliver: (event, late) => {
                if (late && this.reminders?.recordMissed === false) return;
                this.deliver(event.note, late);
            },
        };
        this.sourceDisposer = this.track(this.host.registerSource(source));
    }

    private deliver(n: ZenithNotification, late: boolean): void {
        if (!n || typeof n.key !== 'string' || typeof n.title !== 'string' || !n.title.trim()) {
            console.warn(`Zenith API: a notification of "${this.owner}" has no key or title`);
            return;
        }
        this.host.notify(
            {
                key: `${this.sourceId}:${n.key}`,
                source: this.sourceId,
                title: n.title,
                body: typeof n.body === 'string' ? n.body : undefined,
                at: typeof n.at === 'number' ? n.at : Date.now(),
                open: readOpen(n.open),
            },
            late
        );
    }

    readonly notifications = {
        notify: (n: ZenithNotification): void => {
            if (this.closed) return;
            this.ensureSource();
            this.deliver(n, false);
        },
        registerReminders: (source: ZenithReminderSource): (() => void) => {
            if (this.closed || !source || typeof source.events !== 'function') return () => {};
            this.ensureSource();
            this.reminders = source;
            this.host.reschedule();
            return this.track(() => {
                if (this.reminders === source) {
                    this.reminders = null;
                    this.host.reschedule();
                }
            });
        },
        reschedule: (): void => {
            if (!this.closed) this.host.reschedule();
        },
    };

    dispose(): void {
        if (this.closed) return;
        this.closed = true;
        for (const d of [...this.disposers]) d();
        this.disposers.clear();
        this.reminders = null;
        this.sourceDisposer = null;
    }
}

function toPublicEntry(e: ZenithStore['journalEntries'][number]): ZenithJournalEntry {
    return {
        date: e.date,
        filePath: e.filePath,
        values: { ...e.values },
        texts: { ...e.texts },
        tags: [...e.tags],
        body: e.body,
        words: e.words,
    };
}

/**
 * The API object: `app.plugins.getPlugin('zenith').api`.
 *
 * Holds one handle per connected plugin and closes them all when Zenith
 * unloads, which is what makes "registered through the API" and "gone with
 * Zenith" the same thing.
 */
export class ZenithApi implements PublicApi {
    readonly version = API_VERSION;
    private readonly clients = new Map<string, Client>();

    constructor(private readonly host: ApiHost) {}

    get zenithVersion(): string {
        return this.host.zenithVersion;
    }

    connect(plugin: CompanionPlugin): PublicClient {
        const id = safeId(plugin?.manifest?.id ?? '');
        if (!id) throw new Error('Zenith API: connect() needs a plugin with a manifest id');
        const existing = this.clients.get(id);
        if (existing?.alive) return existing;

        const client = new Client(this.host, id, plugin.manifest.name || id);
        this.clients.set(id, client);
        plugin.register(() => {
            client.dispose();
            if (this.clients.get(id) === client) this.clients.delete(id);
        });
        return client;
    }

    /** The name to show for a notification source, when a companion sent it. */
    sourceLabel(sourceId: string): string | undefined {
        for (const c of this.clients.values()) {
            if (c.sourceId === sourceId) return c.ownerName;
        }
        return undefined;
    }

    /** Close every handle. Zenith is unloading. */
    dispose(): void {
        for (const c of this.clients.values()) c.dispose();
        this.clients.clear();
    }
}
