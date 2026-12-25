import { CORE_MODULE, FEATURES, NOTIFICATIONS_MODULE, type FeatureId } from '../features';
import { PROFILE_FORMAT, PROFILE_VERSION, type Profile } from './profiles';

/**
 * The built-in starting points: a set of modules, which of their features are
 * on, and — when a template needs any — a few settings.
 *
 * A template speaks for its own modules and for the parts of Zenith no module
 * owns. The features of a module it leaves off are left as they are, so
 * switching that module on later brings it back the way it was rather than
 * with everything unexpectedly dark.
 *
 * Features named here that a later stage has not built yet are simply not in
 * the registry; each stage adds its own to the templates that want them.
 */
export interface ProfileTemplate {
    id: string;
    /** Lucide icon for its card. */
    icon: string;
    /** What it is made of, for its card in the first window. */
    glyphs: readonly string[];
    modules: readonly string[];
    /** Features switched on among the template's modules; the rest of theirs go off. */
    on: readonly FeatureId[] | 'all';
}

/**
 * Modules no template decides about. Sync is how the user's devices agree,
 * and choosing "Minimum" is not a request to stop that. The editor is how
 * notes look, whatever else Zenith is used for.
 */
export const TEMPLATE_UNTOUCHED: readonly string[] = ['sync', 'editor'];

/**
 * What every template keeps from outside its modules.
 *
 * The plugin's own housekeeping — telling the user about an update, asking
 * once how it is going, the icons they pinned in the file list — is not part
 * of what a focused template is focused on. Leaving it out switched all three
 * off for anyone who picked one at first run.
 */
const BASICS: FeatureId[] = [
    'core.vaultScaffold',
    'core.folderIcons',
    'core.updateCheck',
    'core.feedbackPrompt',
    'notify.center',
];

export const TEMPLATES: readonly ProfileTemplate[] = [
    {
        id: 'minimum',
        icon: 'circle',
        glyphs: ['layout-dashboard', 'list-checks', 'notebook-pen'],
        modules: ['dashboard', 'tasks', 'journal', 'search'],
        on: [
            ...BASICS,
            'dashboard.openOnStartup',
            'tasks.captureDaily',
            'tasks.naturalInput',
            'tasks.subtasks',
            'tasks.smartGroups',
            'tasks.widget',
            'journal.dailyBlock',
            'journal.widget',
            'tasks.spreadOverdue',
            'journal.usualDay',
        ],
    },
    {
        id: 'everything',
        icon: 'layers',
        glyphs: ['layout-grid'],
        modules: [
            'dashboard',
            'navigator',
            'picture',
            'weather',
            'tasks',
            'tasks-calendar',
            'projects',
            'content',
            'journal',
            'prayer',
            'study',
            'media',
            'sync',
            'search',
            'editor',
        ],
        on: 'all',
    },
    {
        id: 'habits',
        icon: 'repeat',
        glyphs: ['notebook-pen', 'sunrise', 'bar-chart-3'],
        modules: ['dashboard', 'navigator', 'journal', 'tasks', 'search'],
        on: [
            ...BASICS,
            'dashboard.openOnStartup',
            'dashboard.day',
            'dashboard.evening',
            'dashboard.periodProgress',
            'journal.dailyBlock',
            'journal.moodColors',
            'journal.habitMonth',
            'journal.goals',
            'journal.quitHabits',
            'journal.yearPixels',
            'journal.reviews',
            'journal.yearInReview',
            'journal.wordCount',
            'journal.stats',
            'journal.widget',
            'tasks.captureDaily',
            'tasks.naturalInput',
            'tasks.subtasks',
            'tasks.smartGroups',
            'tasks.widget',
            'tasks.spreadOverdue',
            'tasks.repeatHints',
            'journal.usualDay',
        ],
    },
    {
        id: 'planning',
        icon: 'calendar-check',
        glyphs: ['list-checks', 'calendar-days', 'folder-kanban'],
        // The journal only as the place captured tasks are written to.
        modules: [
            'dashboard',
            'navigator',
            'tasks',
            'tasks-calendar',
            'projects',
            'journal',
            'search',
        ],
        on: [
            ...BASICS,
            'dashboard.openOnStartup',
            'dashboard.day',
            'dashboard.periodProgress',
            'dashboard.countdowns',
            'tasks.captureDaily',
            'tasks.naturalInput',
            'tasks.subtasks',
            'tasks.attachments',
            'tasks.timer',
            'tasks.dragDrop',
            'tasks.smartGroups',
            'tasks.fileGroups',
            'tasks.stats',
            'tasks.heatmap',
            'tasks.widget',
            'calendar.timeViews',
            'calendar.allHours',
            'calendar.agenda',
            'calendar.spans',
            'calendar.dailyNotes',
            'calendar.spotlight',
            'calendar.widget',
            'calendar.overdue',
            'projects.taskLinks',
            'projects.widget',
            'journal.dailyBlock',
            'tasks.spreadOverdue',
            'tasks.repeatHints',
        ],
    },
    {
        id: 'prayer',
        icon: 'moon-star',
        glyphs: ['moon-star', 'calendar-days', 'notebook-pen'],
        // The journal in its smallest form: the day's prayers are written
        // into the daily note.
        modules: ['dashboard', 'navigator', 'prayer', 'journal', 'search'],
        on: [
            ...BASICS,
            'dashboard.openOnStartup',
            'prayer.sunrise',
            'prayer.extras',
            'prayer.hijri',
            'prayer.weekStrip',
            'prayer.stats',
            'prayer.reminders',
            'prayer.fasting',
            'prayer.fastingHints',
            'prayer.iftarSuhoor',
            'prayer.widget',
            'dashboard.countdowns',
            'journal.dailyBlock',
        ],
    },
    {
        id: 'study',
        icon: 'graduation-cap',
        glyphs: ['graduation-cap', 'calendar-days', 'list-checks'],
        modules: [
            'dashboard',
            'navigator',
            'study',
            'tasks',
            'tasks-calendar',
            'journal',
            'search',
        ],
        on: [
            ...BASICS,
            'dashboard.openOnStartup',
            'dashboard.countdowns',
            'study.widget',
            'study.homework',
            'tasks.captureDaily',
            'tasks.naturalInput',
            'tasks.subtasks',
            'tasks.smartGroups',
            'tasks.widget',
            'calendar.timeViews',
            'calendar.classes',
            'calendar.agenda',
            'calendar.widget',
            'journal.dailyBlock',
            'journal.widget',
            'tasks.spreadOverdue',
            'tasks.repeatHints',
            'journal.usualDay',
            'journal.dayPlan',
        ],
    },
    {
        id: 'reading',
        icon: 'book-open',
        glyphs: ['library', 'star', 'target'],
        modules: ['dashboard', 'navigator', 'content', 'search'],
        on: [
            ...BASICS,
            'dashboard.openOnStartup',
            'content.resume',
            'content.quickIncrement',
            'content.multiSelect',
            'content.series',
            'content.genreFilter',
            'content.import',
            'content.stats',
            'content.widget',
        ],
    },
];

export function getTemplate(id: string): ProfileTemplate | undefined {
    return TEMPLATES.find((t) => t.id === id);
}

/** A template as a profile, ready for the same preview and apply as any other. */
export function templateProfile(template: ProfileTemplate, name: string, today: string): Profile {
    // A template does not decide about the modules it leaves untouched, so it
    // does not decide about their features either — not even "Everything".
    const scope = new Set(
        [...template.modules, CORE_MODULE, NOTIFICATIONS_MODULE].filter(
            (id) => !TEMPLATE_UNTOUCHED.includes(id)
        )
    );
    const on = template.on === 'all' ? null : new Set<string>(template.on);
    const features: Record<string, boolean> = {};
    for (const def of FEATURES) {
        // A manual feature is the user's alone: left out, so applying a
        // template neither turns it on nor takes it away.
        if (def.manual) continue;
        if (scope.has(def.moduleId)) features[def.id] = on === null || on.has(def.id);
    }
    return {
        zenith: PROFILE_FORMAT,
        version: PROFILE_VERSION,
        name,
        createdAt: today,
        modules: [...template.modules],
        features,
        settings: {},
    };
}
