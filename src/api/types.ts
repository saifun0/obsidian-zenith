/**
 * Zenith's public API, as another plugin sees it.
 *
 * Types only, and nothing imported: this file is copied as it stands to
 * `types/zenith-api.d.ts` for companion plugins to drop into their own
 * source, and a test keeps the two identical. Everything a companion is
 * given is a copy — changing it changes nothing in Zenith — and everything
 * it registers is taken back when either plugin unloads.
 *
 * Reach it with `app.plugins.getPlugin('zenith')?.api`, or wait for the
 * workspace event `zenith:api-ready`, which carries the same object. Before
 * Zenith unloads it fires `zenith:api-unload`.
 *
 * Versioned on its own, by semver: `ZenithApi.version`. A breaking change is
 * a new major version.
 */

// ── Entry point ──────────────────────────────────────

/** The object at `app.plugins.getPlugin('zenith').api`. */
export interface ZenithApi {
    /** The API's version, semver. Not Zenith's — see `zenithVersion`. */
    readonly version: string;
    /** Zenith's own version, from its manifest. */
    readonly zenithVersion: string;
    /**
     * A handle for one plugin. Everything registered through it is taken back
     * when that plugin unloads (Zenith hooks its `register`) or when Zenith
     * does. Connecting twice gives the same handle.
     */
    connect(plugin: CompanionPlugin): ZenithClient;
}

/** What `connect` needs of a plugin: Obsidian's `Plugin` has all of it. */
export interface CompanionPlugin {
    manifest: { id: string; name: string };
    register(cb: () => void): void;
}

/** What `on` can be told about. Each fires after the change, with nothing. */
export type ZenithEvent =
    | 'tasks-changed'
    | 'journal-changed'
    | 'projects-changed'
    | 'content-changed'
    | 'study-changed'
    | 'locale-changed'
    | 'modules-changed';

/**
 * One plugin's way into Zenith.
 *
 * Once Zenith has unloaded, a handle still answers: reads come back empty,
 * registrations do nothing, and writes reject. Listen for
 * `zenith:api-unload` and drop it.
 */
export interface ZenithClient {
    /** The connected plugin's id. */
    readonly owner: string;
    readonly version: string;
    readonly zenithVersion: string;
    /** False once Zenith or the plugin has unloaded. */
    readonly alive: boolean;
    /** Zenith's interface language: `en`, `ru`, `zh` or `ar`. */
    locale(): string;
    /** Whether a Zenith module is on: `tasks`, `journal`, `study`… */
    isModuleActive(id: string): boolean;
    /** Be told when something changes. Returns what stops it. */
    on(event: ZenithEvent, cb: () => void): () => void;

    tasks: ZenithTasks;
    journal: ZenithJournal;
    projects: { list(): ZenithProject[] };
    content: { list(): ZenithContentItem[] };
    study: ZenithStudy;
    ui: ZenithUi;
    notifications: ZenithNotifications;

    /** Take back everything registered through this handle, now. */
    dispose(): void;
}

// ── Tasks ────────────────────────────────────────────

export type ZenithTaskStatus = 'todo' | 'in-progress' | 'done' | 'cancelled';
export type ZenithPriority = 'none' | 'low' | 'medium' | 'high' | 'urgent';

export interface ZenithTask {
    id: string;
    title: string;
    status: ZenithTaskStatus;
    completed: boolean;
    priority: ZenithPriority;
    tags: string[];
    /** `YYYY-MM-DD`. */
    dueDate?: string;
    startDate?: string;
    scheduledDate?: string;
    doneDate?: string;
    recurrence?: string;
    /** The note the task is written in, and its 1-based line. */
    filePath: string;
    lineNumber: number;
    subtasks: Array<{ title: string; status: ZenithTaskStatus; dueDate?: string }>;
}

export interface ZenithTaskFilter {
    status?: ZenithTaskStatus | ZenithTaskStatus[];
    /** Without `#`; a task matches when it has every one. */
    tags?: string[];
    /** Due on or after / on or before, `YYYY-MM-DD`. */
    dueFrom?: string;
    dueTo?: string;
    /** Only tasks written in this note. */
    filePath?: string;
}

export interface ZenithNewTask {
    title: string;
    priority?: ZenithPriority;
    /** Without `#`. */
    tags?: string[];
    dueDate?: string;
    /** `HH:MM`, with `dueDate`. */
    dueTime?: string;
    startDate?: string;
    scheduledDate?: string;
    subtasks?: string[];
}

export interface ZenithTaskTarget {
    /**
     * An existing Markdown note. Without a target the task goes where one typed in
     * Zenith would: today's daily note when the user captures there, else
     * the inbox.
     */
    filePath: string;
    /** Put under this heading when the note has it, else at the end. */
    heading?: string;
}

export interface ZenithTasks {
    list(filter?: ZenithTaskFilter): ZenithTask[];
    /**
     * Write a task, in Zenith's format, through Zenith's writer. Resolves to
     * where it went and the line written.
     */
    create(
        task: ZenithNewTask,
        target?: ZenithTaskTarget
    ): Promise<{ filePath: string; line: string }>;
    /** Resolves false when the task is gone or its line has changed. */
    setStatus(id: string, status: ZenithTaskStatus): Promise<boolean>;
}

// ── Journal ──────────────────────────────────────────

export interface ZenithJournalEntry {
    /** `YYYY-MM-DD`. */
    date: string;
    filePath: string;
    /** Tracker values by frontmatter key. */
    values: Record<string, number | boolean>;
    texts: Record<string, string>;
    tags: string[];
    body: string;
    words: number;
}

export interface ZenithJournal {
    get(date: string): ZenithJournalEntry | null;
    /** Both ends included, oldest first. */
    list(from: string, to: string): ZenithJournalEntry[];
}

// ── Projects and content ─────────────────────────────

export interface ZenithProject {
    id: string;
    filePath: string;
    title: string;
    status: string;
    priority: ZenithPriority;
    startDate?: string;
    /** The deadline, `YYYY-MM-DD`. */
    targetDate?: string;
    tags: string[];
}

export interface ZenithContentItem {
    id: string;
    title: string;
    type: string;
    status: string;
    rating: number;
    tags: string[];
    filePath: string;
}

// ── Study ────────────────────────────────────────────

export type ZenithLessonKind =
    | 'lecture'
    | 'practice'
    | 'lab'
    | 'seminar'
    | 'exam'
    | 'consultation'
    | 'other';

export interface ZenithBell {
    /** 1-based. */
    n: number;
    /** `HH:MM`. */
    start: string;
    end: string;
}

export interface ZenithLesson {
    /** 1 Monday … 7 Sunday. */
    day: number;
    /** The bell it takes; or give `start` and `end`. */
    n?: number;
    start?: string;
    end?: string;
    /** 0 every week; 1 or 2, one week of a two-week cycle. */
    week?: 0 | 1 | 2;
    subject: string;
    kind?: ZenithLessonKind;
    room?: string;
    teacher?: string;
    /** 0 or absent: the whole group. */
    subgroup?: number;
    note?: string;
}

export interface ZenithTimetable {
    bells: ZenithBell[];
    lessons: ZenithLesson[];
    twoWeeks: boolean;
    /** Monday of a week that is the cycle's first, `YYYY-MM-DD`; empty: odd ISO weeks. */
    weekAnchor: string;
    termStart: string;
    termEnd: string;
}

export interface ZenithTimetableProposal {
    bells: ZenithBell[];
    lessons: ZenithLesson[];
    twoWeeks?: boolean;
    weekAnchor?: string;
    termStart?: string;
    termEnd?: string;
}

/**
 * What came of a proposal. `applied`: the user agreed and it is saved.
 * `declined`: they said no. `unchanged`: it is what Zenith has already.
 * `invalid`: it held no lesson Zenith could place. `module-off`: the Study
 * module is switched off, so nobody would see it.
 */
export type ZenithProposalResult = 'applied' | 'declined' | 'unchanged' | 'invalid' | 'module-off';

export interface ZenithStudy {
    timetable(): ZenithTimetable;
    /**
     * Offer a timetable. Zenith shows the user what would change and saves it
     * only if they agree; nothing is written otherwise.
     */
    propose(proposal: ZenithTimetableProposal): Promise<ZenithProposalResult>;
}

// ── Interface ────────────────────────────────────────

export type ZenithWidgetSize = 'sm' | 'md';

export interface ZenithWidgetContext {
    size: ZenithWidgetSize;
    /** This copy's id on the board. */
    instanceId: string;
    locale: string;
}

export interface ZenithWidget {
    /** Unique within the plugin. Zenith namespaces it. */
    id: string;
    title: string;
    /** One line for the widget gallery. */
    description?: string;
    /** A Lucide icon name. */
    icon?: string;
    /** `sm` half the board, `md` all of it. Both when omitted. */
    sizes?: ZenithWidgetSize[];
    /** Rows of the board. Defaults to 2. */
    rows?: number;
    /** The card may be only as tall as what it draws, up to `rows`. */
    autoHeight?: boolean;
    order?: number;
    /**
     * Draw into `el`. Called again, after the cleanup, when the size or the
     * language changes. An exception is shown on the card instead of the
     * widget; the rest of the board goes on.
     */
    render(el: HTMLElement, ctx: ZenithWidgetContext): void | (() => void);
}

export interface ZenithNavAction {
    id: string;
    label: string;
    description?: string;
    icon?: string;
    order?: number;
    /** Reveal or open this view… */
    viewType?: string;
    /** …or do this instead. */
    onClick?: () => void | Promise<void>;
}

export interface ZenithSearchItem {
    /** Stable: "recently picked" is remembered by it. Zenith namespaces it. */
    id: string;
    title: string;
    aliases?: string[];
    tags?: string[];
    /** A few words on the right. */
    detail?: string;
    icon?: string;
    /** Enter. */
    run: () => void | Promise<void>;
    /** Alt+Enter. */
    reveal?: () => void | Promise<void>;
}

export interface ZenithSearchSource {
    id: string;
    /** The group's heading. */
    label: string;
    icon?: string;
    order?: number;
    /** Everything it can offer, read when the panel opens. */
    items?: () => ZenithSearchItem[];
    /** Rows the query itself calls for. */
    suggest?: (query: string) => ZenithSearchItem[];
}

export interface ZenithUi {
    registerDashboardWidget(widget: ZenithWidget): () => void;
    registerNavAction(action: ZenithNavAction): () => void;
    registerSearchSource(source: ZenithSearchSource): () => void;
}

// ── Notifications ────────────────────────────────────

/** What a click on a notification opens. */
export type ZenithOpenTarget =
    | { path: string; line?: number }
    | { view: string }
    | { command: string };

export interface ZenithNotification {
    /**
     * Stable for one occurrence — `grade:2026-12-14:physics` — so it is never
     * told twice. Zenith namespaces it.
     */
    key: string;
    title: string;
    body?: string;
    /** When it is about, epoch ms. Defaults to now. */
    at?: number;
    open?: ZenithOpenTarget;
}

/** Reminders at a moment, told by Zenith's scheduler. */
export interface ZenithReminderSource {
    /** Every reminder due in `[from, to)`, epoch ms. `at` is required here. */
    events(from: number, to: number): Array<ZenithNotification & { at: number }>;
    /**
     * Whether one whose moment passed while Obsidian was closed is still
     * recorded, as missed. Defaults to true.
     */
    recordMissed?: boolean;
}

export interface ZenithNotifications {
    /**
     * Tell the user now, through Zenith's notification center: it is
     * recorded there, and pops up unless the hour is quiet or the user has
     * muted this plugin.
     */
    notify(notification: ZenithNotification): void;
    /** One source of timed reminders per plugin; a second replaces the first. */
    registerReminders(source: ZenithReminderSource): () => void;
    /** The reminders have changed: ask the source again. */
    reschedule(): void;
}
