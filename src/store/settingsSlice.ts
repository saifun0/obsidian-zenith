import {
    DEFAULT_TASKS_FOLDER,
    DEFAULT_CONTENT_FOLDER,
    DEFAULT_PROJECTS_FOLDER,
    DEFAULT_JOURNAL_FOLDER,
    DEFAULT_JOURNAL_FORMAT,
    LEGACY_JOURNAL_FOLDER,
} from '../core/constants';
import type { ModuleManifest } from '../core/IModule';
import { DEFAULT_TRACKERS, migrateHabits, type JournalTracker } from '../core/journalConfig';
import type { WidgetLayoutItem } from '../modules/dashboard/grid/gridTypes';
import { normalizeSession, type TimerSession } from '../modules/tasks/services/taskTimer';
import { DEFAULT_CONTENT_TYPES, type ContentTypeConfig } from '../core/contentTypes';
import type { WeatherPlace } from '../modules/weather/weatherTypes';
import { DEFAULT_REVIEW_NOTES, type ReviewNotes } from '../modules/journal/services/reviewPeriods';
import type { Recents } from '../modules/search/recents';
import type { StudySchedule } from '../modules/study/studyModel';
import type { GeoPlace } from '../services/geocode';
import {
    DEFAULT_METHOD_ID,
    type AsrMadhab,
    type HighLatRule,
    type PrayerFallback,
    type PrayerRounding,
    type PrayerSource,
} from '../modules/prayer/prayerConfig';
import type { ApiMidnight } from '../modules/prayer/prayerProvider';
import type { CodeFoldDefault } from '../modules/editor/code/options';
import type { DashboardBgFit, DashboardBgSource } from '../modules/dashboard/dashboardBackground';
import { pinnedFeatures } from '../core/features';
import {
    DEFAULT_PANEL_BUTTONS,
    normalizePanelButtons,
    type PanelButton,
} from '../modules/navigator/panel';
import {
    BEFORE_PROFILES_ID,
    beforeProfilesSnapshot,
    normalizeStoredProfiles,
    type StoredProfile,
} from '../core/profiles/profiles';
import {
    DEFAULT_FEEDBACK_PROMPT,
    normalizeFeedbackPrompt,
    type FeedbackPromptState,
} from '../core/feedback/feedbackState';
import { getTodayString } from '../core/dateUtils';
import type { ZenithSliceCreator } from './types';

// ── Settings Types ───────────────────────────────────

/** UI language for Zenith's own chrome. `auto` follows Obsidian's locale. */
export type ZenithLanguage = 'auto' | 'en' | 'ru' | 'zh' | 'ar';

/** Temperature unit for the weather widget. */
export type WeatherUnit = 'c' | 'f';

/** Which day the journal calendar starts its weeks on. */
export type JournalWeekStart = 'mon' | 'sun';

/** Interface spacing. */
/** Where a task's attached pictures sit in its row. */
export type TaskImageAlign = 'left' | 'center' | 'right';

export type UiDensity = 'compact' | 'comfortable' | 'spacious';

/** How the navigation launcher lays its buttons out. */
export type NavigatorLayout = 'grid' | 'list';

/** See `ZenithSettings.profileUndo`. */
export interface ProfileUndo {
    /** The profile that was applied, for the button's label. */
    name: string;
    at: number;
    before: Partial<ZenithSettings>;
}

/** An OAuth token pair as persisted. `expiresAt` is absolute epoch ms. */
export interface StoredTokens {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    /** The account the tokens belong to. See `TokenSet.accountId`. */
    accountId?: string;
}

export interface ZenithSettings {
    /** Vault-relative path to folder with task .md files */
    tasksFolderPath: string;
    /** The tag that makes a task a goal (`goalTree`), without the `#`. */
    tasksGoalTag: string;
    /** The note in the tasks folder new goals are written in, by name; empty is "Goals". */
    tasksGoalsNote: string;
    /** Where attached pictures sit in a task row. */
    taskImageAlign: TaskImageAlign;
    /** Thumbnail edge, in px. */
    taskImageSize: number;
    /** Vault-relative path to folder with content .md files */
    contentFolderPath: string;
    /** Vault-relative path to folder with project .md files */
    projectsFolderPath: string;
    /** Vault-relative path to folder with daily notes */
    journalFolderPath: string;
    /**
     * Filename pattern for a daily note (`YYYY-MM-DD`). May contain `/` to nest
     * notes in subfolders; see `journalDates.ts` for the supported tokens.
     */
    journalDateFormat: string;
    /** Vault path to a note used as the body of a freshly created daily note. */
    journalTemplatePath: string;
    /** A note of questions for the day, one a line. Empty: the built-in set. */
    journalPromptPath: string;
    /** Hours of the morning and evening rituals; -1 leaves one out of the reminders. */
    ritualMorningHour: number;
    ritualEveningHour: number;
    /** Remind at those hours. Off until asked for. */
    ritualReminders: boolean;
    /** Ritual steps switched off, by id — see `RITUAL_STEPS`. */
    ritualSkip: string[];
    /** Where the "Today" card's line writes, as last chosen on this device. */
    journalCaptureKind: 'note' | 'highlight' | 'task';
    /** First day of the last week whose review was put together by itself; empty before the first. */
    journalAutoReviewed: string;
    /** Tasks whose repeat was offered and declined, by name (`repeatKey`). */
    tasksRepeatDismissed: string[];
    /** Where each period's review note lives, what it is called, its template. */
    journalReviewNotes: ReviewNotes;
    /** First column of the journal calendar. */
    journalWeekStart: JournalWeekStart;
    /**
     * What each day records: check-boxes, 1–5 scales and plain numbers.
     *
     * Unlike `contentTypes`, an empty list means **no trackers** rather than
     * "use the defaults" — otherwise deleting the last one in settings would
     * bring all of them straight back, and there would be no way to run a
     * journal that is purely prose.
     */
    journalTrackers: JournalTracker[];
    /** Write newly created tasks into today's daily note instead of the inbox. */
    journalCaptureTasks: boolean;
    /**
     * Heading inside the daily note that captured tasks are filed under (text
     * only, without `#`). Empty = append at the end of the note.
     */
    journalTaskHeading: string;
    /**
     * User-defined content types (label, icon, colour, shown fields). Empty =
     * use the built-in `DEFAULT_CONTENT_TYPES`; editing in settings
     * materializes the full list here.
     */
    contentTypes: ContentTypeConfig[];
    /** Yearly goals: `{ "2026": { "book": 24 } }`. See `challenge.ts`. */
    contentChallenges: Record<string, Record<string, number>>;
    /** Whether a re-read counts towards the year's goal. */
    contentChallengeRereads: boolean;
    /** Days on the Week Ahead axis. */
    calendarHorizonDays: number;
    /** Show the red overdue strip above the axis. */
    calendarShowOverdue: boolean;
    /** Give each multi-day task its own stable colour. */
    calendarSpanColors: boolean;
    /**
     * How long a task with a `⏰` but no stated end is drawn as on the hour
     * grid, in minutes.
     *
     * A guess has to be made — a block of zero height can't be clicked — and
     * how long "an appointment" is depends entirely on whose day it is. Blocks
     * using it are drawn with a dashed foot, so the guess is never mistaken for
     * something the note said.
     */
    calendarSlotMinutes: number;
    /**
     * Hours a day has for tasks, which the calendar weighs a day's hours and
     * estimates against; 0 for no limit, the sum alone.
     */
    calendarDayHours: number;
    /**
     * The week's frames: stretches the user keeps for a kind of work —
     * "Deep work, Mon–Fri, 9:00–11:30" — drawn behind the hour grid. Not
     * tasks and not busy time: an intention the tasks are planned into.
     */
    calendarFrames: CalendarFrame[];

    /**
     * The dashboard's title: the date, a greeting that follows the hour, or a
     * line the user wrote.
     */
    dashboardHeading: 'none' | 'greeting' | 'custom';
    /** The line itself, when `dashboardHeading` is `custom`. */
    dashboardHeadingText: string;

    /**
     * Where prayer times are computed for. Null falls back to the weather
     * module's place, then to the device — a prayer time is only as right as
     * its coordinates, so an explicit choice is worth asking for.
     */
    prayerPlace: GeoPlace | null;
    /**
     * Where the times come from: a published calendar (`api`) or this device's
     * own arithmetic (`local`).
     *
     * The service is the default because a prayer tracker whose times disagree
     * with the mosque down the road is worse than no tracker, and every
     * muftiate rounds and pads its printed table in its own way. The
     * calculation stays as the floor — offline, or against a service having a
     * bad day, it answers instead.
     */
    prayerSource: PrayerSource;
    /**
     * What the middle of the night — and so the last third — is measured to.
     * Only the service reads it; the local calculation always divides the night
     * that is actually prayed through, sunset to fajr.
     */
    prayerApiMidnight: ApiMidnight;
    /** Calculation method id from `PRAYER_METHODS`. */
    prayerMethod: string;
    /** Twilight angles for the `custom` method; ignored by every other one. */
    prayerFajrAngle: number;
    prayerIshaAngle: number;
    /** Shadow length that starts asr: its own (standard) or twice it (Hanafi). */
    prayerAsrMadhab: AsrMadhab;
    /** What to do where the sun never reaches the fajr/isha angle. */
    prayerHighLatRule: HighLatRule;
    /** How the calculation turns a moment into a minute: rounded, or seconds dropped. */
    prayerRounding: PrayerRounding;
    /** What a day shows while the published table is missing: the calculation, or a dash. */
    prayerFallback: PrayerFallback;
    /**
     * Whether the method and madhab were chosen by the user rather than left
     * at the defaults. Until they are, the prayer view asks: the two decide
     * times up to an hour apart, and which is right is not ours to say.
     */
    prayerMethodChosen: boolean;
    /**
     * ±minutes per time, keyed by `PrayerTimeId`. For matching the mosque you
     * actually pray at, which rounds and adjusts in its own way.
     */
    prayerAdjustments: Record<string, number>;
    /** Show sunrise in the times list — it closes fajr's window. */
    prayerShowSunrise: boolean;
    /** Voluntary prayers to offer alongside the five: `witr`, `tahajjud`, `duha`. */
    prayerExtras: string[];
    /** ±days on the Hijri date, since the month starts by local sighting. */
    prayerHijriOffset: number;
    /**
     * Minutes before fajr that suhoor ends (imsak). Zero follows the
     * timetable; some keep a margin of ten minutes or so.
     */
    prayerImsakOffset: number;
    /**
     * For "Life in weeks" only, `YYYY-MM-DD`. Stays on this vault's devices:
     * never in a profile.
     */
    dashboardBirthDate: string;
    /** How many years the life-in-weeks grid spans. */
    dashboardLifeYears: number;
    /** Notify when a prayer comes in (only while Obsidian is open). */
    prayerNotify: boolean;
    /** Minutes of warning before the time itself. */
    prayerNotifyBefore: number;
    /** Task reminders: minutes before a task's `⏰` time. Zero reminds at the time. */
    taskRemindBefore: number;
    /** Hour of the morning summary of the day's tasks; -1 for none. */
    taskDigestHour: number;

    /**
     * Quiet hours for the notification center: whole hours, the start taken
     * and the end not, wrapping midnight. Inside them nothing pops up — it
     * waits in the center. `-1` is no quiet hours.
     */
    notifyQuietFrom: number;
    notifyQuietTo: number;
    /**
     * Also raise the operating system's own notification, on a computer.
     * Per device: a phone cannot, and one desktop may want it where another
     * does not.
     */
    notifySystem: boolean;
    /** Sources that only ever go into the center, without popping up. */
    notifyMuted: string[];

    /**
     * The board's wallpaper. `none`, an address on the web, or a picture in
     * the vault. See `dashboardBackground.ts` for why it is a layer rather
     * than a `background` on the board.
     */
    dashboardBgSource: DashboardBgSource;
    /** Used when the source is `url`. Fetched from the web on every open. */
    dashboardBgUrl: string;
    /** Vault-relative path, used when the source is `vault`. */
    dashboardBgPath: string;
    /** Fill the board, fit inside it, or repeat as a tile. */
    dashboardBgFit: DashboardBgFit;
    /** Percent of black over the picture, so the board stays readable. */
    dashboardBgDim: number;
    /** Pixels of blur on the picture. */
    dashboardBgBlur: number;
    /**
     * How solid the widget cards and bundles stay over the wallpaper, 30–100.
     * A hundred is opaque, so the picture shows only between the cards.
     */
    dashboardCardOpacity: number;
    /** Show it on a phone. Off keeps a heavy picture off a metered device. */
    dashboardBgMobile: boolean;

    /**
     * Settings that belong to one copy of a widget, keyed by its layout id.
     *
     * Opaque here on purpose: the shape is the widget's business.
     * Each widget normalises its own bucket on read — see `widgetConfig.ts`.
     *
     * Keyed by layout id rather than by widget id because that is the only
     * thing that tells two copies of the same widget apart, and two pictures
     * forced to show the same photograph would be one picture rendered twice.
     */
    widgetConfig: Record<string, Record<string, unknown>>;

    /**
     * The navigation launcher's grid or list, and its labels. No longer read:
     * the launcher is drawn as the links card now. Kept for a downgrade to
     * 0.7.0, the way `dashboardGrid` is.
     */
    navigatorLayout: NavigatorLayout;
    navigatorShowLabels: boolean;
    /**
     * Nav action ids the user has switched off. A hide list rather than a show
     * list, so a button contributed by a module switched on later appears
     * instead of waiting to be found in settings.
     */
    navigatorHiddenActions: string[];
    /**
     * Nav action ids in the order the user dragged them into in the side
     * panel; a links card never set up shows the screens in it too. Ones it doesn't name follow in
     * their own order — see `applyOrder`.
     */
    navigatorOrder: string[];
    /** The side panel's command buttons, top to bottom. */
    navigatorPanelButtons: PanelButton[];
    /**
     * The side panel was put in the right sidebar once. After that, where it
     * is — or that it was closed — is the user's call, and Zenith doesn't put
     * it back on every start.
     */
    navigatorPanelPlaced: boolean;

    /** How much breathing room the interface uses. */
    uiDensity: UiDensity;
    /**
     * Keeping views clear of a phone's own chrome — the camera and status bar
     * at the top, Obsidian's buttons at the bottom. `auto` measures what covers
     * each view (`core/mobileInsets.ts`); `manual` takes the two heights below,
     * in px, for portrait.
     */
    mobileInsets: 'auto' | 'manual';
    mobileInsetTop: number;
    mobileInsetBottom: number;
    /** Motion. The only switch for it: the system's reduce-motion setting is not asked. */
    uiAnimations: boolean;

    /** IDs of currently active modules */
    activeModuleIds: string[];
    /**
     * Features switched on or off, by id — see `core/features.ts`.
     *
     * Only what somebody chose, or what the migration pinned: a feature with
     * no entry follows its registry default. Features that predate the
     * registry keep their own setting (`weatherShowAir`…) and never appear
     * here.
     */
    features: Record<string, boolean>;
    /**
     * Profiles the user saved, and the snapshot taken when profiles arrived.
     * Shared: a profile is the user's, wherever it was saved.
     */
    profiles: StoredProfile[];
    /**
     * What the last profile applied on this device changed, as it was before
     * — "put it back" restores exactly that. Per device, like the change it
     * undoes is from here.
     */
    profileUndo: ProfileUndo | null;
    /**
     * This device has been past the first-run choice of a template, or never
     * needed it. A fresh install is the only config that starts false.
     */
    profilesOnboarded: boolean;
    /**
     * Timing and dismissal state for the gentle five-day feedback prompt.
     * Device-scoped so a prompt snoozed on desktop stays clean and independent.
     */
    feedbackPrompt: FeedbackPromptState;
    /** Custom accent color (CSS color value); empty = use Obsidian's accent */
    accentColor: string;
    /** The module to open when clicking the ribbon icon */
    defaultModuleId: string;
    /** UI language for Zenith's own interface */
    language: ZenithLanguage;
    /**
     * Where the user is, once, for the whole plugin.
     *
     * Weather and prayer both need coordinates and both need the *same* ones,
     * and asking per module meant setting the same city twice and keeping the
     * two in step by hand. Each module keeps an override for the case that is
     * genuinely different — watching a forecast somewhere you are not, while
     * praying where you are — but nothing has to be set twice to agree.
     *
     * Null means "work it out": the device's own position, then, only with
     * consent, the IP.
     */
    location: GeoPlace | null;
    /**
     * Legacy free-text city. Superseded by `weatherPlace`, and kept only so a
     * config written before the picker existed can be geocoded once and
     * upgraded; nothing writes to it any more.
     */
    weatherCity: string;
    /**
     * The chosen location, resolved to coordinates. Null = work it out from the
     * device (and, with consent, the IP).
     */
    weatherPlace: WeatherPlace | null;
    /**
     * Let the weather widget ask ipapi.co where the user is when the device
     * won't say. Off by default: it sends the user's IP to a third party, which
     * is not a thing to do silently for a city-level guess.
     */
    weatherAllowIpLookup: boolean;
    /** Fetch pollutants and pollen alongside the forecast (a second request). */
    weatherShowAir: boolean;
    /** What was picked in Search, how often and when — see `search/recents.ts`. */
    searchRecents: Recents;

    // ── Editor ──
    /** How a code block with no `+` / `-` of its own starts: open, folded, or folded when long. */
    editorCodeFold: CodeFoldDefault;
    /** With `long`: folded when it holds more lines than this. */
    editorCodeFoldLines: number;

    // ── Study ──
    /** Bells and lessons — see `modules/study/studyModel`. */
    studySchedule: StudySchedule;
    /** Lessons alternate between a first and a second week. */
    studyTwoWeeks: boolean;
    /** Monday of a week that is the cycle's first; empty: odd ISO weeks are. */
    studyWeekAnchor: string;
    /** What the two weeks are called. */
    studyWeekNames: 'number' | 'numerator' | 'parity';
    /** 0: every subgroup's lessons. */
    studySubgroup: number;
    /** `YYYY-MM-DD`, optional: outside the term the timetable shows holidays. */
    studyTermStart: string;
    studyTermEnd: string;
    /** Minutes before a class that its reminder comes. */
    studyRemindBefore: number;
    /**
     * Schema version of this settings object, for ordered migrations.
     *
     * The five migrations below identify an old config by "this key did not
     * exist yet". That worked while keys were added a few at a time; with
     * dozens arriving it becomes a trap, because a later migration could pick
     * one of the new keys as its sentinel. Absent means "written before
     * versioning" — see `loadSettings`.
     */
    settingsVersion: number;
    /**
     * The newest version these settings have been through, which going back
     * does not lower. An older Zenith writes its own number into
     * `settingsVersion` — on a device not updated yet, or after a downgrade —
     * and the next start on this one would run its one-time steps again, over
     * whatever was chosen since. It keeps keys it does not know, so this one
     * comes back as it was.
     */
    settingsMigratedTo: number;
    /** Temperature unit for the weather widget */
    weatherUnit: WeatherUnit;
    /** Show the hourly forecast section in the weather widget */
    weatherShowHourly: boolean;
    /** Show sunrise/sunset in the weather widget details */
    weatherShowSun: boolean;
    /** How many days of multi-day forecast to show (0 = hide the section) */
    weatherForecastDays: number;
    /**
     * Dashboard widget order (widget ids). Superseded by `dashboardLayout`;
     * still used to order widgets that haven't been placed on the grid yet.
     */
    widgetOrder: string[];
    /** Dashboard widget ids the user has removed from the grid */
    hiddenWidgetIds: string[];
    /** Grid placement of dashboard widgets. Empty = auto-place everything. */
    dashboardLayout: WidgetLayoutItem[];
    /**
     * Bundles — several widgets sharing one cell — from before stage 11 took
     * them out. Read once, to lay a board's bundles out as their cards (see
     * `unpackBundles`); kept as the file had them, so going back to 0.7.0
     * finds them where they were.
     */
    dashboardBundles: unknown[];
    /**
     * The phone's own order of the cards, from before stage 11: a phone now
     * reads the board's order. Not read; kept for a downgrade.
     */
    dashboardStackOrder: unknown[];
    /**
     * Saved arrangements of the whole dashboard, from before stage 11 took
     * them out. Not read: kept as the file had it, so going back to 0.7.0
     * finds them where they were. See also `dashboardPresetId`.
     */
    dashboardPresets: unknown[];
    /**
     * The task timer currently running, if any — one at a time, by design.
     * Persisted so it survives closing the tab or restarting Obsidian, which is
     * the whole point of a timer you start and walk away from.
     */
    activeTimer: TimerSession | null;
    /** The saved arrangement that was on screen. Not read; see `dashboardPresets`. */
    dashboardPresetId: string;
    /** Custom icons for file-explorer paths: vault path → Obsidian/lucide icon id. */
    folderIcons: Record<string, string>;
    /** Media module: currently displayed image/GIF (URL or vault path) */
    mediaSelected: string;
    /** Media module: saved/pinned image references (URLs or vault paths) */
    mediaSaved: string[];
    /**
     * The board's geometry — columns, row height, gap, width — from before
     * stage 11 fixed it. Not read: kept as the file had it, so going back to
     * 0.7.0 finds the board it left.
     */
    dashboardGrid: Record<string, unknown>;
    /** Content library: where you left the view. */
    contentView: ContentViewState;
    /** Tasks: where you left the view. */
    taskView: TaskViewState;
    /** Tasks calendar: where you left the view. */
    calendarView: CalendarViewState;
    /** Projects page: how its rows are drawn and grouped. */
    projectView: ProjectViewState;

    /**
     * Run the cross-device settings merge on THIS device.
     *
     * Deliberately device-scoped rather than shared: a shared switch could be
     * turned off from another device, and once off there is no channel left to
     * turn it back on — the setting would have disabled the only thing that
     * could restore it.
     */
    syncEnabled: boolean;
    /** Seconds between checks for other devices' changes. */
    syncPollSeconds: number;

    /**
     * Sync note files to a remote as well as settings.
     *
     * Off by default, and separate from `syncEnabled`: merging settings is
     * something everyone benefits from, whereas moving every file in the vault
     * to a server is a decision with its own consequences.
     */
    syncFilesEnabled: boolean;
    /**
     * Run file sync by itself, instead of waiting to be asked.
     *
     * On by default, but only meaningful once `syncFilesEnabled` is on and a
     * server is configured — both of which are deliberate acts. What it
     * automates is the pressing of the button, not the judgement behind it: a
     * run that wants review still stops and waits. See `autoPolicy`.
     */
    syncFilesAuto: boolean;
    /** Minutes between automatic file runs. Also runs on focus and after edits. */
    syncFilesIntervalMinutes: number;
    /** Which backend the file engine talks to. */
    syncRemoteKind: 'webdav' | 's3' | 'dropbox' | 'onedrive';
    /** WebDAV endpoint, e.g. `https://host/remote.php/dav/files/me`. */
    syncRemoteUrl: string;
    syncRemoteUser: string;
    /**
     * Stored in plain text in `data.json`, like every other Obsidian plugin
     * credential — the app offers no keychain. Said out loud in the settings UI
     * rather than left for the user to assume otherwise.
     */
    syncRemotePassword: string;
    /** Folder on the server holding this vault. */
    syncRemoteDir: string;
    /** S3 service endpoint, e.g. `https://s3.eu-central-1.amazonaws.com`. */
    syncS3Endpoint: string;
    syncS3Region: string;
    syncS3Bucket: string;
    syncS3AccessKey: string;
    /** Plain text in `data.json`, like every Obsidian plugin credential. */
    syncS3Secret: string;
    /** Folder inside the bucket. */
    syncS3Prefix: string;
    /**
     * Address the bucket as `endpoint/bucket` rather than `bucket.endpoint`.
     * Nearly every S3-compatible server that is not AWS needs this.
     */
    syncS3PathStyle: boolean;

    /**
     * App registration for the OAuth providers.
     *
     * The user's own, not one shipped with the plugin: baking in a client id
     * would mean registering apps under someone's identity and distributing the
     * result, which the providers ask people not to do.
     */
    syncDropboxClientId: string;
    syncOnedriveClientId: string;
    /** Folder in the provider account holding this vault. Empty = the root. */
    syncOauthFolder: string;
    /**
     * Tokens for each provider.
     *
     * Device-scoped like every other credential here, which also means each
     * device authorizes itself — the more conservative arrangement, and the one
     * that lets a single device be revoked without touching the others.
     */
    syncDropboxTokens: StoredTokens | null;
    syncOnedriveTokens: StoredTokens | null;

    /**
     * Encrypt everything before it leaves the device.
     *
     * Contents and filenames both. Off by default: switching it on for an
     * existing remote means starting again in an empty folder, which is not a
     * thing to do to somebody quietly.
     */
    syncEncryptionEnabled: boolean;
    /**
     * The password the encryption key is derived from.
     *
     * Never sent anywhere, and not recoverable — there is no copy of it on the
     * remote, which is the entire point. Stored in `data.json` in plain text
     * like every other credential here, because Obsidian offers plugins no
     * keychain; the settings UI says so rather than letting anyone assume
     * otherwise.
     */
    syncEncryptionPassword: string;

    /** Vault folder to sync. Empty means the whole vault. */
    syncLocalRoot: string;
    /** Include `.obsidian` — themes, other plugins, workspace layout. */
    syncIncludeConfigDir: boolean;
    /** Vault-relative prefixes to leave alone. */
    syncExcludes: string[];
    /**
     * How a file edited on both sides is settled.
     *
     * `smart` reads the two notes as frontmatter plus task lines and reconciles
     * them by meaning, falling back to keeping both when it cannot prove the
     * merge is safe — so unlike `keep_newer` it never discards a version.
     */
    syncConflictAction: 'keep_newer' | 'keep_larger' | 'keep_both' | 'smart';
    /** Refuse a run that would delete more than this percentage of known files. */
    syncProtectPercent: number;
    /** Skip files larger than this, in megabytes. 0 disables the limit. */
    syncMaxFileMb: number;
    /** Parallel transfers. */
    syncConcurrency: number;
}

/**
 * Persisted view state.
 *
 * Fields are plain strings rather than the components' union types: these come
 * back from `data.json`, so they're untrusted input and each view validates
 * what it reads. Search boxes are deliberately absent — a search is a transient
 * lookup, and restoring one would look like the library had lost items.
 */
export interface ContentViewState {
    /** Content type id, or `all`. */
    type: string;
    /** Content status, or `all`. */
    status: string;
    sort: string;
    desc: boolean;
    /** Covers on a shelf, or a row for each under its status. Unset: covers. */
    look?: 'covers' | 'rows';
    /** The rows' status sections left open. */
    open: string[];
    /** Only the favourites. */
    favorites: boolean;
}

export interface TaskViewState {
    tab: string;
    priority: string;
    tag: string;
    sort: string;
    group: string;
    /** Deadline filter. */
    due?: string;
    /** Tasks whose subtasks and attachments are open, by `file::title`. */
    open?: string[];
    /** Groups folded away, by id. Unset means the default: done and cancelled. */
    closed?: string[];
    /**
     * Goals and stages in the goals' tree whose fold is not the default — open
     * for what is open, folded for what is closed — by their `foldKey`.
     */
    goalsFlipped?: string[];
}

/**
 * Tasks calendar. The three booleans are the calendar's own controls rather
 * than plugin settings: they change what the grid in front of you means, so
 * they live in its toolbar and persist from there.
 */
/** A stretch of the week kept for a kind of work. See `calendarFrames`. */
export interface CalendarFrame {
    id: string;
    title: string;
    /** The days it is on, 0 = Sunday. */
    days: number[];
    /** `HH:MM`. */
    start: string;
    end: string;
}

export interface ProjectViewState {
    /** A line for each project. Unset: by how many there are. */
    dense?: boolean;
    group: 'status' | 'tag';
}

export interface CalendarViewState {
    /** `month`, `week`, `day` or `list`. */
    view: string;
    /** Hide done and cancelled entries. */
    hideDone: boolean;
    /** Draw a task with a start *and* a due date on every day in between. */
    spanDays: boolean;
    /** Place undated tasks on the day of the daily note they live in. */
    showDailyNotes: boolean;
    /** Draw all 24 hour rows instead of the waking-hours window. */
    allHours: boolean;
    /**
     * Days across the month grid, as it was once chosen: 7, or 3.
     *
     * No longer read — the month is seven columns everywhere, with dots and
     * the day's list under it where chips would not fit. Kept so a choice
     * made before stays in `data.json` untouched.
     */
    columns?: number;
    /** The phone's month folded to the selected week, giving the day's list the screen. */
    folded?: boolean;
    /** The week drawn as the hour grid rather than as a diary's spread. */
    weekHours?: boolean;
    /** How many days the hour grid shows as its week: three from the day, the working five, or seven. */
    span?: 3 | 5 | 7;
    /** How tall an hour is drawn, as a step of the hour grid's zoom: 0, 1 or 2. */
    zoom?: number;
}

// ── Settings Slice ───────────────────────────────────

export interface SettingsSlice {
    settings: ZenithSettings;
    availableModules: ModuleManifest[];
    loadedModuleIds: string[];
    updateSettings: (partial: Partial<ZenithSettings>) => void;
    loadSettings: (saved: Partial<ZenithSettings>) => void;
    setAvailableModules: (modules: ModuleManifest[]) => void;
    setLoadedModules: (moduleIds: string[]) => void;
}

/**
 * Bump when a migration is added, and gate that migration on the value below.
 * Version 1 is "everything written before versioning existed".
 */
export const CURRENT_SETTINGS_VERSION = 17;

/**
 * Object-valued settings that must be merged field-by-field rather than
 * replaced.
 *
 * A config saved before one of their fields existed would otherwise overwrite
 * the whole default with a partial object, leaving that field `undefined`.
 * Listed rather than detected, because ARRAY-valued settings must NOT be merged
 * — `journalTrackers: []` means "no trackers", not "use the defaults".
 */
/**
 * Keys an older Zenith kept that nothing reads any more, dropped on load so a
 * config does not carry them forever. Third-party modules left Zenith in
 * 0.2.5, and with them their settings, installs, activity log, safe mode and
 * the prayer timetables they could offer.
 */
const RETIRED_KEYS = [
    'moduleSettings',
    'allowThirdPartyModules',
    'safeMode',
    'moduleActivity',
    'installedModules',
    'prayerProviderId',
] as const;

const NESTED_KEYS = [
    'contentView',
    'taskView',
    'calendarView',
    'projectView',
    'widgetConfig',
    'features',
] as const;

/**
 * Drop keys explicitly set to `undefined` before merging.
 *
 * `data.json` never contains `undefined`, but `resetZenithStore` calls
 * `loadSettings({})` and callers may pass partials — and an explicit
 * `undefined` beats a default in a spread, silently blanking the setting.
 */
function stripUndefined<T extends object>(source: T): Partial<T> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
        if (value !== undefined) out[key] = value;
    }
    return out as Partial<T>;
}

export const DEFAULT_SETTINGS: ZenithSettings = {
    tasksFolderPath: DEFAULT_TASKS_FOLDER,
    tasksGoalTag: 'goal',
    tasksGoalsNote: '',
    taskImageAlign: 'left',
    taskImageSize: 56,
    contentFolderPath: DEFAULT_CONTENT_FOLDER,
    projectsFolderPath: DEFAULT_PROJECTS_FOLDER,
    journalFolderPath: DEFAULT_JOURNAL_FOLDER,
    journalDateFormat: DEFAULT_JOURNAL_FORMAT,
    journalTemplatePath: '',
    journalPromptPath: '',
    ritualMorningHour: 8,
    ritualEveningHour: 21,
    ritualReminders: false,
    ritualSkip: [],
    journalCaptureKind: 'note',
    journalAutoReviewed: '',
    tasksRepeatDismissed: [],
    journalReviewNotes: DEFAULT_REVIEW_NOTES,
    journalWeekStart: 'mon',
    journalTrackers: DEFAULT_TRACKERS.map((t) => ({ ...t })),
    journalCaptureTasks: true,
    journalTaskHeading: '',
    contentTypes: [],
    contentChallenges: {},
    contentChallengeRereads: true,
    calendarHorizonDays: 7,
    calendarShowOverdue: true,
    calendarSpanColors: true,
    calendarSlotMinutes: 60,
    calendarDayHours: 8,
    calendarFrames: [],
    dashboardHeading: 'none',
    dashboardHeadingText: '',
    dashboardBgSource: 'none',
    dashboardBgUrl: '',
    dashboardBgPath: '',
    dashboardBgFit: 'cover',
    // Enough to read white-on-anything without hiding the picture. A wallpaper
    // nobody can see is the same as no wallpaper; a board nobody can read is
    // worse than one.
    dashboardBgDim: 45,
    dashboardBgBlur: 0,
    dashboardCardOpacity: 72,
    dashboardBgMobile: true,
    widgetConfig: {},
    prayerPlace: null,
    prayerSource: 'api',
    prayerApiMidnight: 'toFajr',
    prayerMethod: DEFAULT_METHOD_ID,
    prayerFajrAngle: 16,
    prayerIshaAngle: 15,
    prayerAsrMadhab: 'hanafi',
    prayerHighLatRule: 'angleBased',
    prayerRounding: 'nearest',
    prayerFallback: 'calc',
    prayerMethodChosen: false,
    prayerAdjustments: {},
    prayerShowSunrise: true,
    prayerExtras: ['witr'],
    prayerHijriOffset: 0,
    prayerImsakOffset: 0,
    dashboardBirthDate: '',
    dashboardLifeYears: 80,
    prayerNotify: false,
    prayerNotifyBefore: 10,
    taskRemindBefore: 0,
    taskDigestHour: 8,
    notifyQuietFrom: -1,
    notifyQuietTo: 7,
    notifySystem: false,
    notifyMuted: [],
    navigatorLayout: 'grid',
    navigatorShowLabels: true,
    navigatorHiddenActions: [],
    navigatorOrder: [],
    navigatorPanelButtons: DEFAULT_PANEL_BUTTONS.map((b) => ({ ...b })),
    navigatorPanelPlaced: false,
    uiDensity: 'comfortable',
    uiAnimations: true,
    mobileInsets: 'auto',
    mobileInsetTop: 32,
    mobileInsetBottom: 64,
    activeModuleIds: [
        'dashboard',
        'navigator',
        'weather',
        'tasks',
        'tasks-calendar',
        'projects',
        'content',
        'journal',
        'prayer',
        'sync',
        'picture',
        'search',
        'editor',
    ],
    features: {},
    profiles: [],
    profileUndo: null,
    profilesOnboarded: false,
    feedbackPrompt: { ...DEFAULT_FEEDBACK_PROMPT },
    accentColor: '',
    defaultModuleId: 'dashboard',
    language: 'auto',
    location: null,
    weatherCity: '',
    weatherPlace: null,
    weatherAllowIpLookup: false,
    weatherShowAir: true,
    searchRecents: {},
    editorCodeFold: 'open',
    editorCodeFoldLines: 30,
    studySchedule: { bells: [], lessons: [] },
    studyTwoWeeks: false,
    studyWeekAnchor: '',
    studyWeekNames: 'number',
    studySubgroup: 0,
    studyTermStart: '',
    studyTermEnd: '',
    studyRemindBefore: 10,
    settingsVersion: CURRENT_SETTINGS_VERSION,
    settingsMigratedTo: CURRENT_SETTINGS_VERSION,
    weatherUnit: 'c',
    weatherShowHourly: true,
    weatherShowSun: true,
    weatherForecastDays: 10,
    widgetOrder: [],
    hiddenWidgetIds: [],
    dashboardLayout: [],
    dashboardBundles: [],
    dashboardStackOrder: [],
    dashboardPresets: [],
    activeTimer: null,
    dashboardPresetId: '',
    folderIcons: {},
    mediaSelected: '',
    mediaSaved: [],
    dashboardGrid: {},
    contentView: {
        type: 'all',
        status: 'all',
        sort: 'updated',
        desc: true,
        open: ['in-progress', 'on-hold'],
        favorites: false,
    },
    taskView: { tab: 'all', priority: 'all', tag: '', sort: 'manual', group: 'smart' },
    calendarView: {
        view: 'month',
        hideDone: false,
        spanDays: true,
        showDailyNotes: true,
        allHours: false,
    },
    projectView: { group: 'status' },
    syncEnabled: true,
    syncPollSeconds: 20,
    syncFilesEnabled: false,
    syncFilesAuto: true,
    syncFilesIntervalMinutes: 15,
    syncRemoteKind: 'webdav',
    syncRemoteUrl: '',
    syncRemoteUser: '',
    syncRemotePassword: '',
    syncRemoteDir: '',
    syncS3Endpoint: '',
    syncS3Region: '',
    syncS3Bucket: '',
    syncS3AccessKey: '',
    syncS3Secret: '',
    syncS3Prefix: '',
    syncS3PathStyle: false,
    syncDropboxClientId: '',
    syncOnedriveClientId: '',
    syncOauthFolder: '',
    syncDropboxTokens: null,
    syncOnedriveTokens: null,
    syncEncryptionEnabled: false,
    syncEncryptionPassword: '',
    syncLocalRoot: '',
    syncIncludeConfigDir: false,
    syncExcludes: [],
    syncConflictAction: 'smart',
    syncProtectPercent: 25,
    syncMaxFileMb: 100,
    syncConcurrency: 4,
};

export const createSettingsSlice: ZenithSliceCreator<SettingsSlice> = (set) => ({
    settings: { ...DEFAULT_SETTINGS },
    availableModules: [],
    loadedModuleIds: [],

    updateSettings: (partial) =>
        set((state) => ({
            settings: { ...state.settings, ...partial },
        })),

    loadSettings: (rawSaved) => set(() => ({ settings: normalizeSettings(rawSaved) })),

    setAvailableModules: (modules) => set(() => ({ availableModules: modules })),

    setLoadedModules: (moduleIds) => set(() => ({ loadedModuleIds: moduleIds })),
});

/**
 * A stored config as a complete, current one: defaults filled in, nested
 * objects merged, stored values re-checked, and every migration since the
 * version it was written at applied.
 *
 * Pure, so a config can be read without becoming the store's: `loadSettings`
 * is this plus the store, and reading a `data.json` another device wrote is
 * this alone — see `onExternalSettingsChange`.
 */
export function normalizeSettings(rawSaved: Partial<ZenithSettings>): ZenithSettings {
    const saved = stripUndefined(rawSaved);
    const merged: ZenithSettings = { ...DEFAULT_SETTINGS, ...saved };
    for (const key of RETIRED_KEYS) delete (merged as unknown as Record<string, unknown>)[key];

    // Nested objects need their own merge: a config written before a
    // field existed would otherwise replace the whole default with a
    // partial object, leaving that field undefined. Driven by a list so
    // a future object-valued setting is covered by construction.
    // No longer read, only kept for a downgrade; see `dashboardGrid`.
    merged.dashboardGrid =
        saved.dashboardGrid &&
        typeof saved.dashboardGrid === 'object' &&
        !Array.isArray(saved.dashboardGrid)
            ? saved.dashboardGrid
            : {};
    // Saved arrangements are no longer read, only kept for a downgrade:
    // whatever the file had goes back into it as it was.
    merged.dashboardPresets = Array.isArray(saved.dashboardPresets) ? saved.dashboardPresets : [];
    merged.activeTimer = normalizeSession(saved.activeTimer);
    merged.profiles = normalizeStoredProfiles(saved.profiles);
    merged.feedbackPrompt = normalizeFeedbackPrompt(saved.feedbackPrompt);
    merged.navigatorPanelButtons = normalizePanelButtons(saved.navigatorPanelButtons);
    merged.navigatorOrder = Array.isArray(saved.navigatorOrder)
        ? saved.navigatorOrder.filter((id): id is string => typeof id === 'string')
        : [];
    for (const key of NESTED_KEYS) {
        Object.assign(merged, {
            [key]: { ...DEFAULT_SETTINGS[key], ...(saved[key] ?? {}) },
        });
    }

    // No version means a config written before versioning existed, so
    // the five sentinel-based migrations below still apply to it — they
    // are deliberately left exactly as written. Anything newer skips
    // them and takes ordered `from < N` migrations instead.
    const from = Math.max(
        versionOf(saved.settingsVersion) ?? 1,
        versionOf(saved.settingsMigratedTo) ?? 1
    );
    merged.settingsVersion = CURRENT_SETTINGS_VERSION;
    merged.settingsMigratedTo = Math.max(from, CURRENT_SETTINGS_VERSION);
    if (from <= 1) applyLegacyMigrations(saved, merged);

    // ── v2 → v3 ──
    // The navigation launcher arrived as its own module. Switch it on
    // once, so an existing dashboard gets the new widget rather than a
    // built-in module the user never sees.
    if (from < 3 && !merged.activeModuleIds.includes('navigator')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'navigator'];
    }

    // ── v3 → v4 ──
    // The prayer tracker arrived. Same reasoning as above: a built-in
    // module nobody can see is a module nobody switches on.
    if (from < 4 && !merged.activeModuleIds.includes('prayer')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'prayer'];
    }

    // ── v4 → v5 ──
    // Cross-device sync arrived. Switched on for existing configs
    // because it exists to fix a bug they already have: until now the
    // last device to save overwrote every setting the others had
    // changed, and nobody opted into that.
    if (from < 5 && !merged.activeModuleIds.includes('sync')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'sync'];
    }

    // ── v5 → v6 ──
    // Location became one plugin-wide setting. Whichever module had a
    // place set is promoted to it, and that module's own copy is
    // cleared — left behind it would be an override that shadows the
    // global one for ever, so changing the city in the obvious place
    // would silently do nothing.
    if (from < 6 && !merged.location) {
        const adopted = merged.weatherPlace ?? merged.prayerPlace;
        if (adopted) {
            merged.location = adopted;
            if (merged.weatherPlace === adopted) merged.weatherPlace = null;
            if (merged.prayerPlace === adopted) merged.prayerPlace = null;
        }
    }

    // ── v6 → v7 ──
    // The picture widget arrived as its own module. Switched on for the
    // same reason the navigator was — a built-in module nobody can see
    // is a module nobody switches on — and it costs an existing board
    // nothing, because it only adds an entry to the widget gallery and
    // shows nothing at all until a picture is chosen for it.
    if (from < 7 && !merged.activeModuleIds.includes('picture')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'picture'];
    }

    // ── v7 → v8 ──
    // The canvas module is gone, and its id has to leave the active
    // list rather than sit there inertly: `canvas` was never a reserved
    // id, so a module that later took it would start up on
    // its own, never having been switched on. Its three settings are
    // left where they are, like any other key we no longer read — see
    // the merge above: forgetting them would cost the user their layout
    // choices if they ever went back to a build that still has it.
    if (from < 8) {
        merged.activeModuleIds = merged.activeModuleIds.filter((id) => id !== 'canvas');
    }

    // ── v8 → v9 ──
    // Features became switches. Everything a config written before
    // then had, it keeps: each feature on by default is pinned on, so
    // no later change to a default can take it away. An empty object
    // is not a config anybody wrote — it is a fresh install or a reset
    // — and gets the defaults instead.
    if (from < 9 && Object.keys(saved).length > 0) {
        merged.features = pinnedFeatures(merged.features);
    }

    // ── v9 → v10 ──
    // Profiles arrived. A config written before them keeps a snapshot
    // of itself, so that whatever profile is tried first, "as it was"
    // is one click away — and it never sees the first-run choice of a
    // template, which is for people starting from nothing.
    if (from < 10 && Object.keys(saved).length > 0) {
        merged.profilesOnboarded = true;
        if (!merged.profiles.some((p) => p.id === BEFORE_PROFILES_ID)) {
            merged.profiles = [
                ...merged.profiles,
                beforeProfilesSnapshot(merged, getTodayString()),
            ];
        }
    }

    // ── v10 → v11 ──
    // The content library stopped going online: no auto-fill, no
    // covers downloaded into the vault. Unlike the canvas settings
    // above, there is nothing here to go back to — the switch and each
    // type's catalogue name only described network access that is gone
    // — so both are dropped rather than carried in data.json, and in
    // every profile saved from now on, for ever.
    if (from < 11) {
        Reflect.deleteProperty(merged, 'cacheCovers');
        merged.contentTypes = merged.contentTypes.map((type) => {
            if (!('provider' in type)) return type;
            const copy: Record<string, unknown> = { ...type };
            delete copy.provider;
            return copy as unknown as ContentTypeConfig;
        });
    }

    // ── v11 → v12 ──
    // The prayer view started asking for a method and madhab instead
    // of assuming the Russian muftiate's and a Hanafi asr. Someone who
    // already changed either made the choice themselves and is not
    // asked again; someone still on both defaults may never have
    // known there was a choice, which is the case the question is for.
    if (from < 12 && Object.keys(saved).length > 0) {
        merged.prayerMethodChosen =
            merged.prayerMethod !== 'russia' || merged.prayerAsrMadhab !== 'hanafi';
    }

    // ── v12 → v13 ──
    // Search arrived. Switched on for the reason the navigator and the
    // picture were — a built-in module nobody can see is a module
    // nobody switches on — and it changes nothing until it is opened.
    if (from < 13 && !merged.activeModuleIds.includes('search')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'search'];
    }

    // ── v13 → v14 ──
    // The editor arrived, with styled code blocks. On for existing
    // configs as well: it is what the update brings, and it steps
    // aside by itself where Code Styler already does the job.
    if (from < 14 && !merged.activeModuleIds.includes('editor')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'editor'];
    }

    // ── v14 → v15 ──
    // Shows, games, music and "other" became off by default. A library
    // that has been in use keeps them: its built-in types are written
    // out as they were, all on, so nothing it holds drops out of sight.
    if (from < 15 && Object.keys(saved).length > 0 && merged.contentTypes.length === 0) {
        merged.contentTypes = DEFAULT_CONTENT_TYPES.map((type) => ({
            ...type,
            fields: [...type.fields],
            hidden: false,
        }));
    }

    // ── v16 → v17 ──
    // The year in pixels and the content challenge are off for a new vault:
    // both are pages about a year, and a vault on its first day has none. A
    // config already in use keeps them, on unless it said otherwise.
    if (from < 17 && Object.keys(saved).length > 0) {
        merged.features = {
            'journal.yearPixels': true,
            'content.challenge': true,
            ...merged.features,
        };
    }

    return merged;
}

/** A version as `data.json` holds it, or null for what is not one. */
const versionOf = (raw: unknown): number | null =>
    typeof raw === 'number' && Number.isFinite(raw) ? raw : null;

/**
 * Migrations for a config written before settings were versioned.
 *
 * Each recognises an old config by "this key did not exist yet" and is left
 * exactly as it was written — a sentinel that was safe when it was added stays
 * safe here, whereas re-checking it against a modern config would fire on keys
 * that now legitimately exist. Everything newer is an ordered `from < N` step
 * in `loadSettings` instead. Mutates `merged` in place.
 */
function applyLegacyMigrations(saved: Partial<ZenithSettings>, merged: ZenithSettings): void {
    // One-time migration: the weather widget moved into its own module.
    // Configs saved before this (no `weatherUnit` key) won't list it in
    // `activeModuleIds`, so inject it once to keep the widget visible.
    if (saved.weatherUnit === undefined && !merged.activeModuleIds.includes('weather')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'weather'];
    }
    // Same for the journal: a config written before the module existed
    // has no `journalDateFormat`, so activate it once rather than
    // leaving a new built-in module invisible until someone finds it.
    if (saved.journalDateFormat === undefined && !merged.activeModuleIds.includes('journal')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'journal'];
    }
    // And for the tasks calendar, which arrived later still: a config
    // written before it has no `calendarView`, so switch it on once
    // instead of leaving a built-in module the user never sees.
    if (saved.calendarView === undefined && !merged.activeModuleIds.includes('tasks-calendar')) {
        merged.activeModuleIds = [...merged.activeModuleIds, 'tasks-calendar'];
    }
    // Journal habits became trackers (which also cover 1–5 scales and
    // plain numbers). Carry a habit list across as check trackers so a
    // config from the first version keeps what it configured.
    const preTrackers = saved.journalTrackers === undefined;
    const legacyHabits = (saved as { journalHabits?: unknown }).journalHabits;
    if (preTrackers && Array.isArray(legacyHabits) && legacyHabits.length) {
        merged.journalTrackers = migrateHabits(
            legacyHabits as Array<{ id: string; label: string; icon: string; color: string }>
        );
    }
    // Daily notes moved into their own subfolder, and the folder was
    // later renumbered to `15 Journal`. A config still holding the very
    // first default never chose it — the journal saved it on first load
    // — so follow the current one. A folder the user actually picked is
    // left alone, and the `preTrackers` guard means this can only ever
    // fire for a config written before trackers existed.
    if (preTrackers && merged.journalFolderPath === LEGACY_JOURNAL_FOLDER) {
        merged.journalFolderPath = DEFAULT_JOURNAL_FOLDER;
    }
}
