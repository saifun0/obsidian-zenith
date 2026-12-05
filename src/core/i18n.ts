import { getLanguage } from 'obsidian';
import { useMemo, useSyncExternalStore } from 'react';
import { useZenithStore } from '../store';
import type { ZenithLanguage } from '../store/settingsSlice';
import { FEATURE_STRINGS } from './featureStrings';
import { NOTIFY_STRINGS } from './notifications/strings';
import { PROFILE_STRINGS } from './profiles/strings';
import { FEEDBACK_STRINGS } from './feedback/strings';
import { PRAYER_STRINGS } from '../modules/prayer/strings';
import { TASK_STRINGS } from '../modules/tasks/strings';
import { JOURNAL_STRINGS } from '../modules/journal/strings';
import { CONTENT_STRINGS } from '../modules/content/strings';
import { DASHBOARD_STRINGS } from '../modules/dashboard/strings';
import { STUDY_STRINGS } from '../modules/study/strings';
import { SEARCH_STRINGS } from '../modules/search/strings';
import { EDITOR_STRINGS } from '../modules/editor/strings';
import { UTILITIES_STRINGS } from '../modules/utilities/strings';
import { ZH } from './i18n.zh';
import { AR } from './i18n.ar';

/**
 * Minimal i18n for Zenith's own UI.
 *
 * The views were a mix of English and Russian; this centralizes the strings so
 * the interface reads consistently and can follow either the user's explicit
 * choice or Obsidian's locale (`language: 'auto'`). Simplified Chinese came
 * third, as one table of its own (`i18n.zh.ts`).
 */

export type Locale = 'en' | 'ru' | 'zh' | 'ar';

/** Every locale Zenith ships. Contributed chunks are filtered against it. */
export const LOCALES: readonly Locale[] = ['en', 'ru', 'zh', 'ar'];

type Dict = Record<string, string>;

const EN: Dict = {
    // Settings — navigation
    'settings.title': 'Zenith',
    'settings.general': 'General',
    'settings.general.desc': 'Core preferences and default views',
    'settings.storage': 'Storage Paths',
    'settings.storage.desc': 'Locations for your tasks and content',
    'settings.pluginSettings': 'Plugin settings',
    'settings.moduleSettings': 'Module settings',
    'settings.modules': 'Active Modules',
    'settings.modules.desc': 'Enable or disable specific plugin features',
    'settings.appearance': 'Appearance',
    'settings.appearance.desc': 'Accent color and dashboard widgets',
    'settings.weather': 'Weather',
    'settings.weather.desc': 'Location, units and forecast for the weather widget',
    'settings.vault': 'Vault',
    'settings.vault.desc': 'Folder structure and file-explorer icons',

    // Settings — general
    'settings.defaultView': 'Default View',
    'settings.defaultView.desc': 'Which module opens when clicking the ribbon icon.',
    'settings.language': 'Language',
    'settings.language.auto': 'Automatic (Obsidian)',
    'settings.location': 'Location',
    'settings.location.desc':
        'Where you are, once, for the whole plugin — weather and prayer times both read it. Type in any language. Left empty, the device is asked.',

    // Settings — storage
    'settings.tasksFolder': 'Tasks Folder',
    'settings.taskImages': 'Attached images',
    'settings.taskImageAlign': 'Image position',
    'settings.align.left': 'Left',
    'settings.align.center': 'Centre',
    'settings.align.right': 'Right',
    'settings.taskImageSize': 'Image size',
    'settings.contentFolder': 'Content Folder',
    'settings.projectsFolder': 'Projects Folder',
    'settings.projectsMoveAll': 'Projects as folders',
    'settings.projectsMoveAll.desc':
        'Give every project that is still a single note a folder of its own: Name.md becomes Name/Name.md. Links keep working. A new project is made as a folder already.',
    'settings.projectsMoveAll.button': 'Move all',
    // Counted, so here rather than in the projects' own strings: a module's
    // table has the same keys in every language, and Russian counts in three.
    'projects.card.notes.one': '{count} note',
    'projects.card.notes.other': '{count} notes',
    'projects.card.files.one': '{count} file',
    'projects.card.files.other': '{count} files',
    'projects.notice.movedAll.one': '{count} project moved into a folder of its own.',
    'projects.notice.movedAll.other': '{count} projects moved into folders of their own.',
    'settings.folderMissing': "This folder doesn't exist yet.",
    'settings.createFolder': 'Create',

    // Settings — appearance
    'settings.accentColor': 'Accent Color',
    'settings.accentColor.desc': "Overrides Zenith's accent. Leave empty to use Obsidian's.",
    'settings.hint.aria': 'Worth knowing about this setting',
    'settings.section.attention': 'Needs attention',
    'settings.secret.reveal': 'Show the value',
    'settings.secret.hide': 'Hide the value',
    'settings.reset': 'Reset',
    'settings.widgets': 'Dashboard Widgets',
    'settings.widgets.desc':
        'Arrange widgets on the dashboard itself: open it and press "Edit layout" (or hold a widget). There you can drag them, resize with S/M/L, and add or remove.',
    'settings.widgets.reset': 'Reset layout',
    'settings.widgets.reset.desc':
        'Put every widget back on the dashboard at its default position and size.',

    // Settings — weather
    'settings.weatherPlace': 'Location for the forecast',
    'settings.weatherPlace.desc':
        'Only if the forecast should be somewhere other than the general location. Empty follows that one.',
    // Shared by every place picker (weather, prayer times).
    'settings.place.search': 'Search for a city…',
    'settings.place.searching': 'Searching…',
    'settings.place.none': 'No matching places.',
    'settings.place.failed': 'Couldn’t reach the place search. Check your connection.',
    'settings.place.people': '{count} people',
    'settings.place.detect': 'Detect',
    'settings.place.locating': 'Asking your device…',
    'settings.place.denied':
        "Your device wouldn't share its location. Search for the place instead.",
    'settings.place.auto': 'Automatic',
    'settings.place.clear': 'Use automatic location',
    'settings.place.here': 'Current location',
    'settings.place.fromGlobal': 'from General',
    'settings.place.useGlobal': 'Use the general location',
    'settings.weatherIpLookup': 'Fall back to IP lookup',
    'settings.weatherIpLookup.desc':
        'When the device declines to share its location, ask ipapi.co instead.',
    // Media
    'settings.mediaBanner': 'Banner image',
    'settings.mediaBanner.desc': 'Shown above the file-explorer folder tree. {count} saved.',
    'settings.mediaChoose': 'Choose image',
    'settings.mediaChange': 'Change image',

    // Appearance
    'settings.density': 'Density',
    'settings.density.compact': 'Compact',
    'settings.density.comfortable': 'Comfortable',
    'settings.density.spacious': 'Spacious',
    'settings.animations': 'Animations',
    'settings.animations.desc':
        'Turn off to remove transitions and dialog motion. Only this switch decides, whatever the system motion setting says.',

    // Dashboard
    'settings.dashBgGroup': 'Background',
    'settings.dashBgGroup.desc':
        'A picture behind the board. The cards stay readable over it — that is what the dimming is for.',
    'settings.dashBgSource': 'Picture',
    'settings.dashBgUrl': 'Address',
    'settings.dashBgUrl.note':
        'The board fetches this from its host every time it opens, which tells that host your address.',
    'settings.dashBgPath': 'File',
    'settings.dashBgPath.desc': 'A picture in the vault. Works offline and syncs with it.',
    'settings.dashBgFit': 'Fit',
    'settings.dashBgDim': 'Dimming',
    'settings.dashBgDim.desc':
        'Black over the picture. Too little and the labels disappear into it.',
    'settings.dashBgBlur': 'Blur',
    'settings.dashCardOpacity': 'Card solidity',
    'settings.dashCardOpacity.desc':
        'How much of the picture the cards let through. A hundred is solid, and it shows only between them.',
    'settings.dashBgMobile': 'Show on phone',
    'settings.dashBgMobile.desc':
        'Off keeps a heavy picture off a metered, battery-powered device.',
    'settings.percentUnit': '%',
    'settings.pxUnit': 'px',
    'settings.phone': 'Phone',
    'settings.mobileInsets': 'Screen edges',
    'settings.mobileInsets.desc':
        'Keeps views clear of the camera at the top of the screen and of Obsidian’s buttons at the bottom. Automatic measures both. By hand, you give how tall each band is from the screen’s edge, and a view moves only as far as it lies under one. Hand-set values apply in portrait, on this device only.',
    'settings.mobileInsets.auto': 'Automatic',
    'settings.mobileInsets.manual': 'By hand',
    'settings.mobileInsetTop': 'Top band (camera)',
    'settings.mobileInsetBottom': 'Bottom band (buttons)',
    'settings.mobileInsets.now': 'Now',
    'settings.mobileInsets.applied': 'top {top} px · bottom {bottom} px',
    'settings.mobileInsets.measured':
        'Measured: the system keeps {top} px at the top and {bottom} px at the bottom; Obsidian’s buttons take {navbar} px.',
    'dashboard.bg.source.none': 'None',
    'dashboard.bg.source.url': 'Link',
    'dashboard.bg.source.vault': 'Vault',
    'dashboard.bg.source.pixel': 'Pixels',
    'dashboard.bg.fit.cover': 'Fill',
    'dashboard.bg.fit.contain': 'Fit',
    'dashboard.bg.fit.tile': 'Tile',

    // The vault picture picker, shared by every setting that names one.
    'settings.vaultImage.placeholder': 'Attachments/wallpaper.jpg',
    'settings.vaultImage.pick': 'Choose',
    'settings.vaultImage.search': 'Search pictures in the vault…',
    'settings.vaultImage.missing': 'No such file in the vault.',
    'settings.vaultImage.notImage': 'That file is not a picture.',

    // Picture widget. Every card carries its own picture, so these are the words
    // on the back of a card rather than on a settings page.
    'picture.source': 'From',
    'picture.source.url': 'Link',
    'picture.source.vault': 'Vault',
    'picture.fit': 'Fit',
    'picture.fit.cover': 'Fill',
    'picture.fit.contain': 'Whole',
    'picture.url.placeholder': 'https://…',
    'picture.path.placeholder': 'Attachments/photo.jpg',
    'picture.empty': 'No picture yet. Press ⋯ in the card’s header to set it up.',
    'picture.unusable': 'That is not a picture this can show.',
    'picture.failed': 'The picture could not be loaded.',
    'settings.dashHeading': 'Heading',
    'settings.dashHeading.none': 'None',
    'settings.dashHeading.greeting': 'Greeting',
    'settings.dashHeading.custom': 'My own',
    'settings.dashHeadingText': 'Your heading',
    'settings.dashHeadingText.desc': 'Left empty, the dashboard opens with no heading at all.',

    // Prayer times
    'settings.prayerPlace': 'Location for prayer times',
    'settings.prayerPlace.desc':
        'Only if you pray somewhere other than the general location. Empty follows that one.',
    'settings.prayerCalcGroup': 'Calculation',
    'settings.prayerCalcGroup.desc':
        'Where the times come from, and — for the calculation — the points authorities differ on: twilight angles, and when asr begins.',
    'settings.prayerSource': 'Times from',
    'settings.prayerSource.desc':
        'A published calendar, or this device working the sun out for itself. Without a network the calculation answers either way.',
    'settings.prayerApiMidnight': 'Middle of the night',
    'settings.prayerApiMidnight.desc':
        'What the service measures midnight and the last third to. The local calculation always divides sunset to fajr.',
    'settings.prayerApiRefresh': 'Published times',
    'settings.prayerApiRefresh.desc':
        'Fetched a year at a time and kept on this device. Refresh if the published table has been corrected.',
    'settings.prayerApiRefresh.button': 'Refresh',
    'settings.prayerMethod': 'Method',
    'settings.prayerMethod.desc': 'Sets the fajr and isha angles.',
    'settings.prayerFajrAngle': 'Fajr angle',
    'settings.prayerFajrAngle.desc': 'How far below the horizon the sun is at fajr.',
    'settings.prayerIshaAngle': 'Isha angle',
    'settings.prayerIshaAngle.desc': 'How far below the horizon the sun is at isha.',
    'settings.prayerAsr': 'Asr',
    'settings.prayerAsr.desc': "Shadow length that starts asr: an object's own, or twice it.",
    'settings.prayerHighLat': 'High latitudes',
    'settings.prayerHighLat.desc':
        'What to do in summer, where the sun never dips far enough for fajr and isha to exist.',
    'settings.prayerAdjust': 'Adjustments',
    'settings.prayerAdjust.desc':
        'Minutes added to each time. For matching the mosque you actually pray at.',
    'settings.prayerDisplayGroup': 'What to show',
    'settings.prayerExtras': 'Voluntary prayers',
    'settings.prayerExtras.desc': 'Extra ticks alongside the five obligatory prayers.',
    'settings.prayerHijri': 'Hijri date offset',
    'settings.prayerHijri.desc':
        'Shift the Islamic date by a day or two, to match how your community sights the month.',
    'settings.prayerRemindGroup': 'Reminders',
    'settings.prayerNotify.note':
        'Only while Obsidian is running — this is a plugin, not an alarm clock, and there is no adhan.',
    'settings.prayerNotifyBefore': 'Warn before',
    'settings.prayerNotifyBefore.desc': 'Minutes of notice. Zero notifies at the time itself.',
    'settings.degreesUnit': '°',
    'settings.minutesUnit': 'min',
    'settings.secondsUnit': 's',

    // Navigation launcher
    'settings.navPanel': 'Side panel',
    'settings.navPanel.desc':
        "A tab in the right sidebar: command buttons, and Zenith's views under them. The pencil at its top arranges both.",
    'settings.navPanelOpen': 'Open the panel',
    'settings.navPanelOpen.desc': 'Brings it back if its tab was closed.',
    'settings.navPanelOpen.button': 'Open',
    'settings.navPanelReset': 'Default buttons',
    'settings.navPanelReset.desc':
        "Replaces the panel's buttons with the ones it started with.",
    'settings.navPanelReset.button': 'Reset',
    'settings.navWidget': 'Dashboard card',
    'settings.navLayout': 'Layout',
    'settings.navLayout.grid': 'Grid',
    'settings.navLayout.list': 'List',
    'settings.navLabels': 'Button labels',
    'settings.navButtons': 'Buttons',
    'settings.navButtons.desc':
        'Every active module contributes its own. Pick the ones to leave out.',
    'settings.navHidden': 'Hidden buttons',

    // Tasks calendar
    'settings.calendarGridGroup': 'Hour grid',
    'settings.calendarSlot': 'Default length',
    'settings.calendarSlot.desc':
        'For a task with a start but no end. Those blocks get a dashed edge.',
    'settings.calendarWidgetGroup': 'Week ahead widget',
    'settings.calendarRowLabel': 'Row label',
    'settings.calendarRowLabel.countdown': 'Time left',
    'settings.calendarRowLabel.note': 'Note name',
    'settings.calendarRowLabel.both': 'Both',
    'settings.calendarRowLabel.none': 'Nothing',
    'settings.calendarHorizon': 'Days shown',
    'settings.calendarSpanColors': 'Colour multi-day tasks',
    'settings.calendarSpanColors.desc':
        'Give each multi-day task its own colour, so overlapping ones stay apart.',

    'settings.weatherUnitsGroup': 'Units',
    'settings.weatherSectionsGroup': 'What to show',
    'settings.weatherUnit': 'Temperature unit',
    'settings.weatherForecast': 'Multi-day forecast',
    'settings.weatherForecast.desc': 'How many days to show, or hide the section.',
    'settings.weatherForecast.off': 'Off',
    'settings.daysUnit': 'days',
    'settings.weatherPrivacy':
        'Forecasts come from Open-Meteo, which needs no account and receives only ' +
        'the coordinates. IP lookup, when you switch it on, sends your address to ipapi.co.',

    // ── Modules ─────────────────────────────────────
    'modules.startFailed': 'Zenith: module "{id}" failed to start. See its settings row.',

    // Why a module is not running. Shown on its settings row.
    'modules.problem.onloadError': 'The module failed while starting: {error}',
    'settings.moduleNoSettings': 'This module has no configurable settings.',

    // ── Vault structure ─────────────────────────────
    'scaffold.title': 'Set up vault structure',
    'scaffold.intro': 'This creates the following folders at the vault root, each with its icon:',
    'scaffold.willArchive.one': '{count} existing top-level item will be moved into “50 Archive”.',
    'scaffold.willArchive.other':
        '{count} existing top-level items will be moved into “50 Archive”.',
    'scaffold.willArchive.desc':
        'Nothing is deleted — items are moved into a dated subfolder, and internal links are updated.',
    'scaffold.empty': 'Your vault is empty — no existing files will be moved.',
    'scaffold.cancel': 'Cancel',
    'scaffold.create': 'Create structure',
    'scaffold.createAndArchive': 'Create & archive',
    'scaffold.working': 'Working…',
    'scaffold.done.created.one': 'created {count} folder',
    'scaffold.done.created.other': 'created {count} folders',
    'scaffold.done.iconed.one': 'set {count} icon',
    'scaffold.done.iconed.other': 'set {count} icons',
    'scaffold.done.archived.one': 'archived {count} item',
    'scaffold.done.archived.other': 'archived {count} items',
    'scaffold.done': 'Zenith: {parts}.',
    'scaffold.failed': 'Zenith: failed to set up the vault structure.',

    // ── Notices ─────────────────────────────────────
    'notice.folderCreated': 'Zenith: created folder “{path}”.',
    'notice.folderFailed': 'Zenith: could not create folder.',
    'notice.bannerUpdated': 'Zenith: banner image updated.',
    'notice.dropboxFailed': 'Zenith: could not connect to Dropbox — {error}',
    'notice.dropboxConnected': 'Zenith: Dropbox connected.',
    'notice.syncOff': 'Zenith: sync is switched off for this device.',
    'notice.taskUpdateFailed': 'Zenith: could not update task.',
    'notice.taskTitleRequired': 'Zenith: a task needs a title.',
    'notice.taskAdded': 'Zenith: task added.',
    'notice.taskAddFailed': 'Zenith: could not add the task. Check the tasks folder path.',
    'notice.noActiveModules': 'Zenith: no modules are on. Switch one on in settings.',
    'notice.defaultModuleInactive':
        'Zenith: the default module “{id}” is switched off — opening “{name}” instead.',

    'checkboxCard.settings': '{name} settings',

    // ── Debug tools ─────────────────────────────────
    'settings.about.debug': 'Debug tools',
    'settings.about.debug.desc':
        'Every control, the store, the module registry and the dictionary.',
    'debug.title': 'Debug tools',
    'debug.tab.components': 'Components',
    'debug.tab.modals': 'Modals',
    'debug.tab.inputs': 'Inputs',
    'debug.tab.state': 'State',
    'debug.tab.modules': 'Modules',
    'debug.tab.strings': 'Strings',
    'debug.tab.code': 'Code',
    'debug.tab.widgets': 'Widgets',
    'debug.widgets.all': 'All modules',
    'debug.widgets.board': 'Board',
    'debug.widgets.phone': 'Phone',
    'debug.widgets.fit': 'To scale',
    'debug.widgets.width': 'Width',
    'debug.widgets.height': 'Height',
    'debug.widgets.preset': 'preset',
    'debug.widgets.count': 'Widgets: {widgets} · sizes: {variants}',
    'debug.widgets.none': 'No widgets are registered: every module that has one is off.',
    'debug.code.switches': 'Switches',
    'debug.code.blocks': 'Blocks',
    'debug.code.styled': 'Languages with an icon · {count}',
    'debug.code.plain': 'Known without an icon · {count}',
    'debug.copy': 'Copy',
    'debug.copied': 'Copied',
    'debug.filter': 'Filter…',
    'debug.refresh': 'Refresh',
    'debug.empty': 'Nothing here.',

    'debug.gallery.buttons': 'Buttons',
    'debug.gallery.toggles': 'Checkboxes and tiles',
    'debug.gallery.choice': 'Choice',
    'debug.gallery.numeric': 'Numbers',
    'debug.gallery.text': 'Text fields',
    'debug.gallery.rows': 'Setting rows',
    'debug.gallery.feedback': 'Hints and empty states',
    'debug.gallery.menu': 'Menu rows',
    'debug.gallery.badges': 'Badges, bars and cards',
    'debug.gallery.rich': 'Rating, charts, tabs, modal',
    'debug.gallery.icons': 'Icons',

    'debug.state.settings': 'Settings',
    'debug.state.discovered': 'Discovered modules',
    'debug.state.showSecrets': 'Show secrets',
    'debug.state.masked':
        'Tokens and passwords are masked. Anything copied from here while they are shown carries them with it.',

    'debug.modules.registry': 'Registry',
    'debug.modules.problems': 'Problems',
    'debug.modules.noProblems': 'No problems reported.',
    'debug.modules.contributed': 'Contributed by modules',
    'debug.modules.active': 'switched on',
    'debug.modules.loaded': 'loaded',
    'debug.modules.notLoaded': 'not loaded',
    'debug.modules.widgets': 'Dashboard widgets',
    'debug.modules.navActions': 'Launcher buttons',
    'debug.modules.iconSources': 'Icon sources',

    'debug.strings.lookup': 'Look up a key',
    'debug.strings.notFound': 'Nothing defines that key.',
    'debug.strings.resolved': 'Rendered',
    'debug.strings.fromZenith': 'zenith',
    'debug.strings.core': 'Zenith dictionary',
    'debug.strings.active': 'Active locale',
    'debug.strings.keys.one': '{count} key',
    'debug.strings.keys.other': '{count} keys',
    'debug.strings.contributed': 'Contributed chunks',
    'debug.strings.noChunks': 'No module has contributed any strings.',
    'debug.strings.gaps': 'Keys missing a language',
    'debug.strings.noGaps': 'Every contributed key answers in both languages.',

    'debug.modals.intro':
        'Preview draws a dialog here as a picture: nothing in it can be clicked, so nothing in it can act. Open shows the real one, whether or not its module is switched on — and there every button does what it says.',
    'debug.modals.preview': 'Preview',
    'debug.modals.hide': 'Hide',
    'debug.modals.open': 'Open',
    'debug.modals.core': 'Zenith core',
    'debug.modals.writes': 'changes data',
    'debug.modals.sample': 'sample data',
    'debug.modals.moduleOff': 'module off',
    'debug.modals.result': 'Answer from {name}: {value}',
    'debug.modals.failed': 'Could not open: {error}',
    'debug.modals.desc.prompt':
        'Asks for one line of text: a layout preset name, a task for a project, a link to attach.',
    'debug.modals.desc.iconPicker':
        'Every icon Zenith can draw. Opened from folder icons, projects, content types and journal trackers.',
    'debug.modals.desc.imagePicker':
        'Pictures in the vault, newest first. Opened from picture settings and image fields.',
    'debug.modals.desc.filePicker':
        'Notes or files in the vault, newest first. Opened from the back of the text, links and quick-note cards.',
    'debug.modals.desc.scaffold':
        'Creates the vault folder structure and moves everything at the top level into the archive.',
    'debug.modals.desc.quickAddTask':
        'Captures a task from the command palette without opening the tasks view.',
    'debug.modals.desc.taskEditor': 'The full task editor, as the tasks view opens it for a new task.',
    'debug.modals.desc.subtaskEditor': 'Time, timer, notes and attachments of one subtask.',
    'debug.modals.desc.taskLinkPicker':
        'Pick a task or subtask to link to, searched across titles, parent steps, tags and notes.',
    'debug.modals.desc.lightbox': 'An attached picture at full size — here, the newest one in the vault.',
    'debug.modals.desc.contentDetail':
        'One library item: poster, metadata, rating, status and progress.',
    'debug.modals.desc.contentForm': 'Adding an item to the library.',
    'debug.modals.desc.contentImport':
        'Importing a library exported from MyAnimeList, Goodreads, Letterboxd or Anixart.',
    'debug.modals.desc.contentSeries': 'One series: how far through it is, and its parts in order.',
    'debug.modals.desc.contentSeriesFind': 'The series a library holds but has not named, before grouping them.',
    'debug.modals.desc.projectForm': 'Creating a project.',
    'debug.modals.desc.prayer':
        'The full prayer tracker, as the widget, the launcher and the command open it.',
    'debug.modals.desc.syncQuick': 'Vault sync: where it stands, and a run on request.',
    'debug.modals.desc.mediaPicker': 'The banner image above the file explorer.',
    'debug.modals.desc.weather': 'The weather card in full, as a click on the card opens it.',

    'debug.inputs.intro':
        'Every field Zenith draws. First the kit itself — none of it a native control, so it looks the same on every platform — then the kit where it is used, grouped by the stylesheet around it. The label names the class or component; the name after it is where the field was taken from. Values here are the page’s own and go nowhere — only a button that acts in the vault by itself, like “Create folder”, still does what it says.',
    'debug.inputs.kit': 'The field kit',
    'debug.inputs.settings': 'Settings fields',
    'debug.inputs.dialog': 'Dialog forms',
    'debug.inputs.search': 'Search and filters',
    'debug.inputs.inline': 'Edited in place',
    'debug.inputs.obsidian': 'Inside Obsidian dialogs',

    // ── Form controls ───────────────────────────────
    'fields.date.placeholder': 'Pick a date',
    'fields.date.today': 'Today',
    'fields.date.prevMonth': 'Previous month',
    'fields.date.nextMonth': 'Next month',
    'fields.time.pick': 'Pick a time',
    'fields.time.hours': 'Hours',
    'fields.time.minutes': 'Minutes',
    'fields.color.pick': 'Pick a colour',
    'fields.color.hex': 'Colour code',
    'fields.color.area': 'Saturation and brightness',
    'fields.color.hue': 'Hue',
    'fields.color.eyedropper': 'Pick a colour from the screen',
    'fields.select.placeholder': 'Choose…',

    // ── Labels a screen reader reads out ────────────
    'a11y.changeIcon': 'Change icon',
    'a11y.removeIcon': 'Remove icon',
    'a11y.close': 'Close',
    'command.open-content': 'Open Content Library',
    'command.open-dashboard': 'Open Dashboard',
    'command.open-journal': 'Open Journal',
    'command.open-media-picker': 'Choose the banner picture',
    'command.open-prayer': 'Open Prayer tracker',
    'command.open-projects': 'Open Projects',
    'command.open-side-panel': 'Open the side panel',
    'command.open-study': 'Open the timetable',
    'command.open-sync': 'Open sync',
    'command.open-tasks': 'Open Tasks',
    'command.open-goals': 'Open goals',
    'command.open-tasks-calendar': 'Open Tasks Calendar',
    'command.open-today-note': 'Open today\'s note',
    'command.search': 'Search',
    'notice.dropboxDenied': 'Zenith: Dropbox did not authorize this device — {error}',
    'notice.dropboxMismatch': 'Zenith: that Dropbox link does not match an authorization started here. Press connect again.',
    'notice.settingsSynced': 'Zenith: settings synced.',
    'notice.settingsSyncFailed': 'Zenith: sync failed — {error}',
    'icons.picker.title': 'Icon',
    'icons.picker.search': 'Find an icon…',
    'icons.picker.builtIn': 'Built-in',
    'icons.picker.empty': 'No icon is called “{query}”.',
    'icons.picker.more': 'and {count} more — the search finds them',
    'icons.menu.setFolder': 'Set folder icon',
    'icons.menu.changeFolder': 'Change folder icon',
    'icons.menu.setFile': 'Set file icon',
    'icons.menu.changeFile': 'Change file icon',
    'icons.menu.remove': 'Remove icon',
    'a11y.clearRating': 'Clear rating',
    'a11y.rating': 'Rating',
    'a11y.ratingValue': '{value} of {max}',
    'common.noData': 'No data',

    // ── Content types ───────────────────────────────
    'ctypes.hint': 'Types drive the library tabs and which fields each item shows.',
    'ctypes.typeName': 'Type name',
    'ctypes.colour': 'Colour',
    'ctypes.removeType': 'Remove type',
    'ctypes.creatorLabel': 'Creator label',
    'ctypes.progressUnit': 'Progress unit',
    'ctypes.shownFields': 'Shown fields',
    'ctypes.addType': 'Add type',
    'ctypes.newType': 'New type',
    'ctypes.defaultCreator': 'Creator',
    'ctypes.defaultUnit': 'units',
    'ctypes.unitExample': 'episodes',
    'content.field.year': 'Year',
    'content.field.creator': 'Creator',
    'content.field.genres': 'Genres',
    'content.field.rating': 'Rating',
    'content.field.progress': 'Progress',
    'content.field.tags': 'Tags',
    'content.field.description': 'Description',
    'journal.templatePlaceholder': 'e.g. 40 Resources/Templates/Daily.md',

    // Settings — vault
    'settings.scaffold': 'Vault structure',
    'settings.scaffold.desc':
        'Create a standard folder layout. Existing top-level files are moved into the archive first.',
    'settings.scaffold.button': 'Set up structure…',
    'settings.folderIcons': 'Folder & File Icons',
    'settings.folderIcons.desc':
        'Right-click any file or folder in the explorer to set an icon. Assigned icons are listed here.',
    'settings.folderIcons.empty': 'No icons assigned yet. Right-click a file or folder to set one.',
    'settings.iconPacks': 'Icon packs',
    'settings.iconPacks.desc':
        'Drop a folder of .svg files into the plugin’s "icons" folder and they appear in every icon picker. Add a pack.json with a "name" to label it. Modules can bring their own icons too.',
    'settings.iconPacks.empty': 'No icon packs installed.',
    'settings.iconPacks.reload': 'Re-read icon packs',
    'settings.iconPacks.reload.desc': 'Pick up icons you added since Obsidian started.',
    'settings.iconPacks.icons.one': '{count} icon',
    'settings.iconPacks.icons.other': '{count} icons',

    // Settings — about
    'settings.about': 'About',
    'settings.about.desc': 'Version, author and plugin info',
    'settings.about.author': 'Author',
    'settings.about.version': 'Version',
    'update.available': 'Zenith {version} is out',
    'update.open': 'Update',
    'settings.about.minApp': 'Min. Obsidian',
    'settings.about.modules': 'Built-in modules',
    'settings.about.note':
        'Your data stays as plain Markdown in your vault — Zenith never uses a hidden database.',

    // ── Common ──────────────────────────────────────
    'common.items.one': '{count} item',
    'common.items.other': '{count} items',
    // Bare noun, for places that render the number separately.
    'common.itemsNoun.one': 'item',
    'common.itemsNoun.other': 'items',
    'common.cancel': 'Cancel',
    'common.save': 'Save',
    'common.create': 'Create',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.close': 'Close',
    'common.refresh': 'Refresh',
    'common.search': 'Search',
    'common.clear': 'Clear',
    'common.clearFilters': 'Clear filters',
    'common.statistics': 'Statistics',
    'common.add': 'Add',
    'common.remove': 'Remove',
    'common.openNote': 'Open note',
    'common.openInFile': 'Open in file',
    'common.tryAgain': 'Try again',
    'common.all': 'All',
    'common.none': 'None',
    'common.of': 'of',
    'common.more': '+{count} more',
    'common.showMore': 'Show more',
    'common.showLess': 'Show less',

    // ── Statuses ────────────────────────────────────
    'status.menu': 'Status',
    'status.todo': 'To do',
    'status.inProgress': 'In progress',
    'status.done': 'Done',
    'status.cancelled': 'Cancelled',

    // ── Priority ────────────────────────────────────
    'priority.none': 'None',
    'priority.low': 'Low',
    'priority.medium': 'Medium',
    'priority.high': 'High',
    'priority.urgent': 'Urgent',

    // ── Dates ───────────────────────────────────────
    'date.today': 'Today',
    'date.tomorrow': 'Tomorrow',
    'date.yesterday': 'Yesterday',
    'date.inDays': 'In {count} days',
    'date.daysAgo': '{count} days ago',

    // Deadline countdown. Terse by design — these render in a dense row, and
    // the unit abbreviations don't inflect, so no plural forms are needed.
    'date.left.days': '{count}d',
    'date.left.hours': '{count}h',
    'date.left.minutes': '{count}m',
    'date.left.overdue': '−{count}d',
    'date.due.in': 'Deadline {date}',
    'date.due.today': 'Deadline today, {date}',
    'date.due.overdue': 'Deadline was {date} — overdue',

    // ── Weather ─────────────────────────────────────
    'weather.now': 'Now',
    'weather.today': 'Today',
    'weather.loading': 'Loading weather…',
    'weather.unavailable': 'Weather unavailable',
    'weather.retry': 'Retry',
    'weather.refresh': 'Refresh weather',
    'weather.openDetails': 'Open weather details',
    'weather.detailsTitle': 'Weather details',
    'weather.noData': 'No data for this period.',
    'weather.forecastDays': '{count}-day forecast',
    'weather.rainChance': '{pct}% rain',
    'weather.spark.aria': 'Next {hours} hours: {low}° to {high}°',
    'weather.code.clear': 'Clear',
    'weather.code.mainlyClear': 'Mainly clear',
    'weather.code.partlyCloudy': 'Partly cloudy',
    'weather.code.overcast': 'Overcast',
    'weather.code.fog': 'Fog',
    'weather.code.drizzle': 'Drizzle',
    'weather.code.rain': 'Rain',
    'weather.code.snow': 'Snow',
    'weather.code.showers': 'Rain showers',
    'weather.code.snowShowers': 'Snow showers',
    'weather.code.thunderstorm': 'Thunderstorm',
    'weather.code.unknown': 'Weather',
    'weather.sunrise': 'Sunrise',
    'weather.sunset': 'Sunset',
    'common.hourShort': 'h',
    'common.minShort': 'm',

    'weather.tab.now': 'Now',
    'weather.tab.hourly': 'Hourly',
    'weather.tab.daily': 'Daily',
    'weather.tab.sun': 'Sun',
    'weather.tab.air': 'Air',

    'weather.feelsLike': 'Feels like',
    'weather.humidity': 'Humidity',
    'weather.dewPoint': 'Dew point',
    'weather.wind': 'Wind',
    'weather.gusts': 'gusts',
    'weather.pressure': 'Pressure',
    'weather.pressure.rising': 'Rising over the next few hours',
    'weather.pressure.steady': 'Steady over the next few hours',
    'weather.pressure.falling': 'Falling over the next few hours',
    'weather.cloudCover': 'Cloud cover',
    'weather.visibility': 'Visibility',
    'weather.precipNow': 'Precipitation',
    'weather.uv': 'UV',
    'weather.uv.low': 'Low',
    'weather.uv.moderate': 'Moderate',
    'weather.uv.high': 'High',
    'weather.uv.veryHigh': 'Very high',
    'weather.uv.extreme': 'Extreme',

    'weather.sunPath': "The sun's path across today",
    'weather.untilSunset': '{time} until sunset',
    'weather.untilSunrise': '{time} until sunrise',
    'weather.dayLength': 'Day length',
    'weather.sunshine': 'Sunshine',
    'weather.sunshineOf': '{pct}% of the daylight',
    'weather.solarNoon': 'Solar noon',
    'weather.tomorrow': 'Tomorrow',
    'weather.dayLonger': 'longer',
    'weather.dayShorter': 'shorter',
    'weather.daySame': 'same as today',
    'weather.moon.new': 'New moon',
    'weather.moon.waxingCrescent': 'Waxing crescent',
    'weather.moon.firstQuarter': 'First quarter',
    'weather.moon.waxingGibbous': 'Waxing gibbous',
    'weather.moon.full': 'Full moon',
    'weather.moon.waningGibbous': 'Waning gibbous',
    'weather.moon.lastQuarter': 'Last quarter',
    'weather.moon.waningCrescent': 'Waning crescent',
    'weather.moon.illuminated': '{pct}% illuminated',
    'weather.moon.age': 'Day {days} of the lunar month',
    'weather.moon.lunation': 'The lunar month',
    'weather.moon.untilFull': 'Until full moon',
    'weather.moon.untilNew': 'Until new moon',
    'weather.moon.today': 'today',
    'weather.moon.days.one': '{count} day',
    'weather.moon.days.other': '{count} days',
    'weather.moon.note':
        'Phase is computed locally. Moonrise and moonset are not shown — the forecast ' +
        'provides no lunar times, and they cannot be derived from the phase alone.',

    'weather.aqi.european': 'European AQI',
    'weather.aqi.us': 'US AQI',
    'weather.aqi.good': 'Good',
    'weather.aqi.fair': 'Fair',
    'weather.aqi.moderate': 'Moderate',
    'weather.aqi.poor': 'Poor',
    'weather.aqi.veryPoor': 'Very poor',
    'weather.aqi.extreme': 'Extremely poor',
    'weather.air.none': 'Air quality has not loaded yet.',
    'weather.air.noCoverage': 'No air-quality coverage for this location.',
    'weather.air.source': 'Air quality and pollen from the CAMS model, via Open-Meteo.',
    'weather.pollen': 'Pollen',
    'weather.pollen.alder': 'Alder',
    'weather.pollen.birch': 'Birch',
    'weather.pollen.grass': 'Grass',
    'weather.pollen.mugwort': 'Mugwort',
    'weather.pollen.olive': 'Olive',
    'weather.pollen.ragweed': 'Ragweed',

    // ── Dashboard ───────────────────────────────────
    'dashboard.editLayout': 'Edit layout',
    'dashboard.doneEditing': 'Done',
    'dashboard.empty': 'No widgets on the dashboard. Use Edit layout to add some.',
    'dashboard.noWidgets': 'No dashboard widgets are enabled. Activate modules in Zenith settings.',
    'dashboard.grid': 'Grid',
    'dashboard.goodNight': 'Good night',
    'dashboard.goodMorning': 'Good morning',
    'dashboard.goodAfternoon': 'Good afternoon',
    'dashboard.goodEvening': 'Good evening',
    'dashboard.presets': 'Layouts',
    'dashboard.presets.save': 'Save current',
    'dashboard.presets.saveAs': 'Save layout',
    'dashboard.presets.saveHint': 'Store this arrangement, grid settings included',
    'dashboard.presets.defaultName': 'My layout',
    'dashboard.presets.namePlaceholder': 'Layout name',
    'dashboard.presets.empty': 'No saved layouts yet',
    'dashboard.presets.applyHint': 'Switch to “{name}”',
    'dashboard.presets.rename': 'Rename',
    'dashboard.presets.delete': 'Delete',
    'dashboard.presets.update': 'Overwrite with the current arrangement',
    'dashboard.presets.updateNamed': 'Update “{name}”',
    'dashboard.presets.modified': 'Changed since it was saved',
    'dashboard.presets.full': 'Limit of {count} layouts reached',
    'dashboard.grid.columns': 'Columns',
    'dashboard.grid.rowHeight': 'Row height',
    'dashboard.grid.gap': 'Gap',
    'dashboard.grid.canvas': 'Canvas',
    'dashboard.grid.full': 'Full',
    'dashboard.grid.reset': 'Reset',
    'dashboard.grid.resetHint': 'Back to the default grid',
    'dashboard.grid.columnsHint': 'How many columns the grid is divided into',
    'dashboard.grid.stackedHint': 'This pane is too narrow for a grid — widgets are in one column',
    'dashboard.grid.rowHeightHint': 'Height of one grid row — every widget is a multiple of this',
    'dashboard.grid.gapHint': 'Space between cards',
    'dashboard.grid.canvasHint':
        'How wide the dashboard may get — “Full” runs to the edges of the pane',
    'dashboard.widgets': 'Widgets',
    'dashboard.widgets.available': '{count} available',
    'dashboard.widgets.allAdded': 'all added',
    'dashboard.widgets.searchPlaceholder': 'Search widgets…',
    'dashboard.widgets.noneRegistered': 'No dashboard widgets are registered.',
    'dashboard.widgets.enableModules': 'Enable more modules in Zenith settings to get some.',
    'dashboard.widgets.noMatch': 'Nothing matches “{query}”.',
    'dashboard.widgets.startsAt': 'Starts at {size}',
    'dashboard.widget.narrower': 'Narrower',
    'dashboard.widget.wider': 'Wider',
    'dashboard.widget.widthHint': 'Width in columns',
    'dashboard.widget.shorter': 'Shorter',
    'dashboard.widget.taller': 'Taller',
    'dashboard.widget.heightHint': 'Height in rows',
    'dashboard.widget.removeFromDashboard': 'Remove from dashboard',
    'dashboard.widget.arrangeHint': '{name} — arrow keys to move',
    'dashboard.widget.settings': '{name} settings',
    'dashboard.widget.settingsDone': 'Back to the widget',
    'dashboard.widget.preset': 'Size',
    'dashboard.widget.width': 'Width',
    'dashboard.widget.height': 'Height',
    'dashboard.widget.rows.one': '{count} row',
    'dashboard.widget.rows.other': '{count} rows',

    // Navigation launcher
    'nav.dashboard': 'Dashboard',
    'nav.dashboard.desc': 'Your widgets, all in one place',
    'nav.tasks': 'Tasks',
    'nav.tasks.desc': 'Everything on your plate',
    'nav.calendar': 'Calendar',
    'nav.calendar.desc': 'Tasks by month, week, day or agenda',
    // Widget header titles. Short — they are set in a band above the card, in
    // caps, and a two-word name wraps the header onto a second line.
    'widget.content': 'Library',
    'widget.clock': 'Clock',
    'widget.nav': 'Navigation',
    'widget.picture': 'Picture',
    'widget.prayer': 'Prayer',
    'widget.tasks': 'Tasks',
    'widget.goals': 'Goals',
    'widget.goals.desc': 'Each goal: how far along, what is next, the week’s hours.',
    'widget.projects': 'Projects',
    'widget.week': 'Week ahead',
    'widget.weather': 'Weather',
    'widget.checkin': 'Check-in',
    'widget.today': 'Today',
    'widget.today.desc': 'The trackers, a line to write on, and the way into the ritual.',
    'today.placeholder.note': 'Write a note…',
    'today.placeholder.highlight': 'What mattered today…',
    'today.placeholder.task': 'Write a task…',
    'today.kind.note': 'Note',
    'today.kind.highlight': 'Highlight',
    'today.kind.task': 'Task',
    'today.into': 'Where it goes',
    'today.records.one': '{count} entry',
    'today.records.other': '{count} entries',
    'today.failed': 'Could not write that down.',
    'widget.journalStats': 'Journal',
    'nav.projects': 'Projects',
    'nav.projects.desc': 'Track progress, tasks and deadlines',
    'nav.content': 'Content',
    'nav.content.desc': 'Books, films, games and shows',
    'nav.journal': 'Journal',
    'nav.journal.desc': 'The year, day by day',
    'nav.today': "Today's note",
    'nav.today.desc': 'Straight into today, creating it if needed',
    'nav.sync': 'Sync',
    'nav.sync.desc': 'Devices, collisions and history',
    'nav.media': 'Image picker',
    'nav.media.desc': 'Choose the banner above the file explorer',
    'nav.alreadyOpen': 'already open',
    'nav.empty': 'Nothing to navigate to.',
    'nav.emptyHint': 'Enable modules in Zenith settings to get buttons here.',
    'nav.prayer': 'Prayer',
    'nav.prayer.desc': "Today's times, and what you've prayed",

    // ── Prayer ──
    'prayer.fajr': 'Fajr',
    'prayer.dhuhr': 'Dhuhr',
    'prayer.asr': 'Asr',
    'prayer.maghrib': 'Maghrib',
    'prayer.isha': 'Isha',
    'prayer.sunrise': 'Sunrise',
    'prayer.sunset': 'Sunset',
    'prayer.midnight': 'Midnight',
    'prayer.lastThird': 'Last third',
    'prayer.extra.witr': 'Witr',
    'prayer.extra.tahajjud': 'Tahajjud',
    'prayer.extra.duha': 'Duha',

    'prayer.status.ontime': 'On time',
    'prayer.status.late': 'Late',
    'prayer.status.missed': 'Missed',
    'prayer.status.clear': 'Not recorded',
    'prayer.status.none': 'Not recorded yet',

    'prayer.source.api': 'Calendar',
    'prayer.source.local': 'Calculated',
    'prayer.midnight.toFajr': 'Sunset to fajr',
    'prayer.midnight.toSunrise': 'Sunset to sunrise',
    'prayer.api.refreshed': 'Prayer times updated.',
    'prayer.api.unreachable': 'The times service is unreachable — showing calculated times.',
    'prayer.api.fallback': 'Calculated on this device: the times service is unreachable.',
    'prayer.madhab.standard': 'Standard',
    'prayer.madhab.hanafi': 'Hanafi',
    'prayer.highLat.none': "Don't substitute",
    'prayer.highLat.middleOfNight': 'Middle of the night',
    'prayer.highLat.seventhOfNight': 'A seventh of the night',
    'prayer.highLat.angleBased': 'Angle-based',

    'prayer.method.russia': 'Russia — Muftiate (16°/15°)',
    'prayer.method.mwl': 'Muslim World League (18°/17°)',
    'prayer.method.isna': 'North America, ISNA (15°/15°)',
    'prayer.method.egypt': 'Egyptian General Authority (19.5°/17.5°)',
    'prayer.method.makkah': 'Umm al-Qura, Makkah (18.5°/90 min)',
    'prayer.method.karachi': 'Karachi (18°/18°)',
    'prayer.method.dubai': 'Dubai (18.2°/18.2°)',
    'prayer.method.kuwait': 'Kuwait (18°/17.5°)',
    'prayer.method.qatar': 'Qatar (18°/90 min)',
    'prayer.method.singapore': 'Singapore (20°/18°)',
    'prayer.method.turkey': 'Turkey, Diyanet (18°/17°)',
    'prayer.method.tehran': 'Tehran (17.7°/14°)',
    'prayer.method.jafari': 'Ja‘fari (16°/14°)',
    'prayer.method.custom': 'Custom angles',

    'prayer.next': 'Next',
    'prayer.in': 'in {time}',
    'prayer.today': 'Today',
    'prayer.tomorrow': 'tomorrow',
    'prayer.prevDay': 'Previous day',
    'prayer.nextDay': 'Next day',
    'prayer.pickDay': 'Pick a day to open it above',
    'prayer.openFull': 'Open the full tracker',
    'prayer.mark': 'Mark',
    'prayer.doneMarked': '{done} of {total} marked',
    'prayer.band': 'The day',
    'prayer.times': 'Times',
    'prayer.week': 'Last seven days',
    'prayer.extrasTitle': 'Voluntary',
    'prayer.absent': 'no time',
    'prayer.sunriseEnds': "end of fajr's window",
    'prayer.midnightNote': 'middle of the night',
    'prayer.lastThirdNote': 'tahajjud begins',
    'prayer.performedOf': 'performed of {total}',
    'prayer.streak': 'Streak',
    'prayer.streakDays.one': '{count} day',
    'prayer.streakDays.other': '{count} days',
    'prayer.done': '{done} of {total}',
    'prayer.notEntered': "Hasn't come in yet",
    'prayer.markHint': 'Click to mark · right-click for more',
    'prayer.noPlace': 'Choose where you are',
    'prayer.noPlaceHint':
        'Prayer times need coordinates. Set a place in settings, or use your device.',
    'prayer.useDevice': 'Use my location',
    'prayer.locating': 'Asking your device…',
    'prayer.denied': "Your device wouldn't say. Pick a city in settings instead.",
    'prayer.noTimes': "Fajr and isha don't exist here today.",
    'prayer.noTimesHint': 'Pick a high-latitude rule in settings to get a substitute.',
    'prayer.openNote': "Open today's note",
    'prayer.openDayNote': 'Open the note for this day',
    'prayer.method': 'Method',
    'prayer.stats.window': 'Last {count} days',
    'prayer.stats.punctuality': 'On time',
    'prayer.stats.late': 'Late',
    'prayer.stats.missed': 'Missed',
    'prayer.stats.complete': 'Full days',
    'prayer.stats.best': 'best run of full days',
    'prayer.notice.soon': '{prayer} in {count} min — {time}',
    'prayer.notice.now': "It's time for {prayer} — {time}",

    'hijri.month.1': 'Muharram',
    'hijri.month.2': 'Safar',
    'hijri.month.3': "Rabi' al-Awwal",
    'hijri.month.4': "Rabi' al-Thani",
    'hijri.month.5': 'Jumada al-Ula',
    'hijri.month.6': 'Jumada al-Akhira',
    'hijri.month.7': 'Rajab',
    'hijri.month.8': "Sha'ban",
    'hijri.month.9': 'Ramadan',
    'hijri.month.10': 'Shawwal',
    'hijri.month.11': "Dhu al-Qi'dah",
    'hijri.month.12': 'Dhu al-Hijjah',

    // ── Widget bundles ──────────────────────────────
    'dashboard.bundle.role': 'Widget bundle',
    'dashboard.bundle.count.one': 'Bundle · {count}',
    'dashboard.bundle.count.other': 'Bundle · {count}',
    'dashboard.bundle.extract': 'Give this widget its own cell',
    'dashboard.bundle.moveUp': 'Move earlier in the bundle',
    'dashboard.bundle.moveDown': 'Move later in the bundle',
    'dashboard.bundle.name': 'Bundle name',
    'dashboard.bundle.namePlaceholder': 'name (optional)',
    'dashboard.bundle.mergeHint': 'Bundle these together',
    'dashboard.bundle.dissolved': 'Zenith: bundle dissolved — one widget left.',

    // ── Tasks ───────────────────────────────────────
    'tasks.title': 'Tasks',
    'tasks.addTask': 'Add task',
    'tasks.quickAdd.title': 'Quick add task',
    'tasks.quickAdd.tagsPlaceholder': 'work, urgent',
    'tasks.openTasks': 'Open tasks',
    'tasks.openCalendar': 'Open the tasks calendar',
    'tasks.searchPlaceholder': 'Search tasks…',
    'tasks.loading': 'Loading tasks…',
    'tasks.group.overdue': 'Overdue',
    'tasks.group.today': 'Today',
    'tasks.group.later': 'Later',
    'tasks.group.done': 'Done',
    'tasks.group.cancelled': 'Cancelled',
    'tasks.drop.today': 'Drop to schedule for today',
    'tasks.drop.nodate': 'Drop to clear the due date',
    'tasks.drop.done': 'Drop to complete',
    'tasks.drop.cancelled': 'Drop to cancel',
    'tasks.drop.moveTo': 'Move to {name}',
    'tasks.drop.here': 'Drop here',
    'tasks.reorder': 'Reorder {name}',
    'tasks.reorderHint': 'Drag to reorder (or focus and press ↑/↓)',
    'tasks.reorderUnavailable': 'Switch sorting to “Manual” to reorder tasks',
    'tasks.subtask.add': 'Add subtask',
    'tasks.subtask.placeholder': 'Subtask…',
    'tasks.filter.sort': 'Sort',
    'tasks.sort.manual': 'Manual (drag)',
    'tasks.sort.created': 'Created',
    'tasks.sort.dueDate': 'Due date',
    'tasks.sort.priority': 'Priority',
    'tasks.group.smart': 'Smart',
    'tasks.group.file': 'By file',
    'tasks.group.none': 'Flat',
    'tasks.editor.newTask': 'New task',
    'tasks.editor.editTask': 'Edit task',
    'tasks.editor.description': 'Description',
    'tasks.editor.descriptionPlaceholder': 'What needs to be done?',
    'tasks.editor.status': 'Status',
    'tasks.editor.priority': 'Priority',
    // The project a task belongs to. Written as a link to the project's note
    // in the task's own detail block, which is one of the three ways a task
    // can name its project — and the one that leaves the task's text alone.
    'tasks.editor.project.none': 'No project',
    'tasks.editor.tags': 'Tags',
    'tasks.editor.tagPlaceholder': 'Add tag…',
    'tasks.editor.due': 'Due',
    'tasks.editor.start': 'Start',
    'tasks.editor.scheduled': 'Scheduled',
    'tasks.editor.recurrence': 'Recurrence',
    'tasks.editor.recurrencePlaceholder': 'daily, weekly, monthly, every 3 days…',
    'tasks.editor.recurrenceUnread':
        'Zenith does not understand this rule, so the task will not repeat when finished here.',
    'tasks.recurrence.unread':
        'Done. The repeat rule “{rule}” is not one Zenith understands, so no next occurrence was added.',
    'tasks.editor.notes': 'Notes',
    'tasks.editor.editSubtask': 'Edit subtask',
    'tasks.image.openLink': 'Open the link',
    'tasks.image.openInVault': 'Open in the vault',
    'tasks.editor.notesPlaceholder': 'Anything worth remembering about this task…',
    'tasks.editor.dueTime': 'Due at',
    'tasks.editor.dueTimeHint': 'Pick a due date first',
    'tasks.editor.dueEndTime': 'Until',
    'tasks.editor.dueEndTimeHint': 'Set a start time first',
    'tasks.editor.timer': 'Timer',
    'tasks.editor.timerPlaceholder': '25m, 1h30m',
    'tasks.editor.attachments': 'Attachments',
    'tasks.attach.kind.image': 'Image',
    'tasks.attach.kind.note': 'Note',
    'tasks.attach.kind.task': 'Task',
    'tasks.attach.kind.link': 'Link',
    'tasks.attach.add.image': 'Attach an image',
    'tasks.attach.add.note': 'Attach a note',
    'tasks.attach.add.task': 'Link another task',
    'tasks.attach.add.link': 'Attach a link',
    'tasks.attach.placeholder.image': 'Vault path or https://…',
    'tasks.attach.placeholder.note': 'Note name or path',
    'tasks.attach.placeholder.task': 'Note#Task heading',
    'tasks.attach.placeholder.link': 'https://…',
    'tasks.linkPicker.search': 'Search tasks, subtasks, #tag or note…',
    'tasks.linkPicker.titleFor': 'Link a task to “{name}”',
    'tasks.linkPicker.filterLabel': 'Task filter',
    'tasks.linkPicker.active': 'Active',
    'tasks.linkPicker.all': 'All',
    'tasks.linkPicker.none': 'No matching tasks or subtasks.',
    'tasks.linkPicker.showClosed': 'Show completed ({count})',
    'tasks.linkPicker.manual': 'Link “{target}” as written',
    'tasks.linkPicker.keys': '↑↓ navigate · Enter link · Esc close',
    'tasks.spent': 'spent {time}',
    'tasks.timer.start': 'Start the timer',
    'tasks.timer.stop': 'Stop the timer',
    'tasks.timer.running': 'Running — {time} left',
    'tasks.timer.over': 'Over by {time}',
    'tasks.timer.done': '{name} — time is up',
    'tasks.editor.subtasks': 'Subtasks',
    'tasks.editor.saving': 'Saving…',
    'tasks.editor.creating': 'Creating…',
    'tasks.error.update': 'Zenith: could not update task in file.',
    'tasks.error.moveIntoGoal': 'A task joins a goal from the goal itself — open the goal and add it as a step.',
    'tasks.timer.lost': 'Zenith: the task "{title}" is no longer where it was — {minutes} min were not recorded.',
    'tasks.error.save': 'Zenith: could not save task change.',
    'tasks.error.delete': 'Zenith: could not delete task.',
    'tasks.delete.withSubtasks.one': 'Delete “{name}” and the {count} subtask under it? There is no undo.',
    'tasks.delete.withSubtasks.other':
        'Delete “{name}” and the {count} subtasks under it? There is no undo.',
    'tasks.error.move': 'Zenith: could not move that task.',
    'tasks.error.moveSubtask': 'Zenith: could not move that subtask there.',
    'tasks.error.titleRequired': 'Zenith: task description is required.',

    // ── Content ─────────────────────────────────────
    'content.title': 'Content Library',
    'content.addItem': 'Add item',
    'content.galleryView': 'Gallery view',
    'content.searchPlaceholder': 'Search title, creator, tag or genre…',
    'content.allStatuses': 'All statuses',
    'content.filterByType': 'Type',
    'content.sortBy': 'Sort: {name}',
    'content.sort.title': 'Title',
    'content.sort.added': 'Recently added',
    'content.sort.updated': 'Recently updated',
    'content.sort.rating': 'Rating',
    'content.sort.year': 'Year',
    'content.sort.progress': 'Progress',
    'content.sort.status': 'Status',
    'content.sortAscending': 'Sort ascending',
    'content.sortDescending': 'Sort descending',
    'content.continue': 'Continue',
    'content.library': 'Library',
    'content.summary.inProgress': '{count} in progress',
    'content.summary.completed': '{count} completed',
    'content.shown': '{shown} of {total}',
    'content.empty': 'No content items yet.',
    'content.emptyHint': 'Use “Add item” to search and add something.',
    'content.noMatch': 'Nothing matches these filters.',
    'content.allClear': 'That’s everything — nothing else in the library right now.',
    'content.form.newItem': 'New item',
    'content.form.titleLabel': 'Title',
    'content.form.cover': 'Cover (URL or vault path)',
    'content.form.coverPlaceholder': 'https://… or covers/poster.jpg',
    'content.form.coverBroken': 'Can’t load',
    'content.form.coverPick': 'From vault',
    'content.form.status': 'Status',
    'content.form.year': 'Year',
    'content.form.rating': 'Rating',
    'content.form.progress': 'Progress',
    'content.form.genres': 'Genres',
    'content.form.genresPlaceholder': 'action, drama (comma-separated)',
    'content.form.tags': 'Tags',
    'content.form.tagsPlaceholder': 'favourite, re-read (comma-separated)',
    'content.form.description': 'Description',
    'content.form.descriptionPlaceholder': 'Synopsis or your own notes — becomes the note body.',
    'content.form.adding': 'Adding…',
    'content.progress.less': 'One {unit} less',
    'content.progress.more': 'One {unit} more',
    'content.progress.finished': 'Finished',
    // The menu behind the card's progress control, and its own label.
    'content.progress.edit': 'Progress — {title}',
    'content.progress.done': '{unit} done',
    'content.progress.total': 'total {unit}',
    'content.detail.delete': 'Delete item',
    'content.detail.deleteConfirm': 'Delete “{title}”? The note is moved to your vault’s trash.',
    'content.detail.openDetails': 'Open card',
    'content.detail.started': 'Started {date}',
    'content.detail.finished': 'Finished {date}',
    'content.detail.tookDays.one': 'took {count} day',
    'content.detail.tookDays.other': 'took {count} days',
    'content.filterByGenre': 'Show everything in “{genre}”',
    'content.card.plusOne': '+1 {unit}',
    'content.card.minusOne': '−1 {unit}',
    'content.bulk.select': 'Select several',
    'content.bulk.selected.one': '{count} selected',
    'content.bulk.selected.other': '{count} selected',
    'content.bulk.all': 'Select all',
    'content.bulk.none': 'Clear selection',
    'content.bulk.setStatus': 'Set status…',
    'content.bulk.deleteConfirm.one': 'Delete {count} item? The notes move to your vault’s trash.',
    'content.bulk.deleteConfirm.other':
        'Delete {count} items? The notes move to your vault’s trash.',
    'content.form.duplicateExact': 'Already in your library:',
    'content.form.duplicateSimilar': 'Something similar is already here:',
    'content.import.title': 'Import a library',
    'content.import.intro':
        'Bring your list across from MyAnimeList (XML), Goodreads, Letterboxd or Anixart (CSV). Export from the service, then pick the file here. A newer export later moves statuses on instead of adding everything again.',
    'content.import.choose': 'Choose an export file…',
    'content.import.unrecognised':
        'This doesn’t look like a MyAnimeList, Goodreads, Letterboxd or Anixart export.',
    'content.import.unreadable': 'Couldn’t read that file.',
    'content.import.found.one': '{count} entry',
    'content.import.found.other': '{count} entries',
    'content.import.skippedRows.one': '{count} row without a title',
    'content.import.skippedRows.other': '{count} rows without a title',
    'content.import.skipExisting': 'Skip titles already in the library',
    'content.import.action.one': 'Import {count} item',
    'content.import.action.other': 'Import {count} items',
    'content.import.working': 'Importing {done} / {total}…',
    'content.import.done.one': 'Imported {count} item',
    'content.import.done.other': 'Imported {count} items',
    'content.import.partial': 'Imported {created} of {total} — see the console for the rest.',
    'content.import.coversNote':
        'Covers and synopses aren’t part of these exports, and nothing is looked up online. Add a cover to an item whenever you like.',
    'content.rating.clear': 'Clear rating',
    'content.rating.set': 'Set rating to {value}',
    'content.error.create': 'Zenith: could not create item. Check the content folder path.',
    'content.error.rating': 'Zenith: could not save rating.',
    'content.error.status': 'Zenith: could not save status.',
    'content.error.progress': 'Zenith: could not save progress.',
    'content.error.delete': 'Zenith: could not delete that item.',
    'content.added': 'Zenith: content item added.',
    'content.stats.avgRating': 'Avg rating',
    'content.stats.stalled': 'Gone quiet',
    'content.stats.stalledHint': 'In progress, but untouched for over a month.',
    'content.stats.daysIdle.one': '{count} day',
    'content.stats.daysIdle.other': '{count} days',
    'content.stats.topGenres': 'Top genres',
    'content.stats.byStatus': 'By status',
    'content.stats.byType': 'By type',
    'content.widget.noContent': 'No content tracked yet',
    'content.widget.openLibrary': 'Open library',
    'content.widget.upNext': 'Up next',
    'content.widget.bump': 'Add one {unit} to {title}',
    // The footer strip: the two things the shelf cannot say, because both are
    // about items that are not on the card.
    'content.widget.stalled': '{count} not moving',

    'tasks.widget.noTasks': 'No tasks',
    'tasks.widget.noActive': 'No active tasks',
    'tasks.widget.allTasks': 'All tasks →',
    'tasks.widget.allShort': 'All →',
    'tasks.widget.moreN': '+{count} more →',
    'tasks.widget.moreInList': '+{count} in the list →',
    'tasks.widget.group.today': 'Today',
    'tasks.widget.group.doing': 'In progress',
    'tasks.widget.group.next': 'Up next',
    'tasks.stats.range': 'Range',
    'tasks.stats.byStatus': 'By status',
    'tasks.stats.byTag': 'By tag',
    'tasks.stats.activity': 'Activity (last year)',
    'settings.contentTypes': 'Content types',
    'clock.prevMonth': 'Previous month',
    'clock.nextMonth': 'Next month',
    'clock.thisMonth': 'Back to current month',
    'clock.showCalendar': 'Show the calendar',
    'clock.showClock': 'Show the clock',
    'clock.dayElapsed': '{percent}% of the day',
    'clock.dayLeft.h': '{hours} h left',
    'clock.dayLeft.hm': '{hours} h {minutes} m left',
    'clock.dayLeft.m': '{minutes} m left',
    'clock.dayLabel': '{percent}% of the day has passed',
    'clock.openDay': 'Open the note for {date}',

    // ── Journal ─────────────────────────────────────
    'journal.title': 'Journal',
    'journal.today': 'Today',
    'journal.goToday': 'Go to today',
    'journal.noNote': 'No note yet',
    'journal.openNote': 'Open note',
    'journal.createNote': 'Create note',
    'journal.prevDay': 'Previous day',
    'journal.nextDay': 'Next day',
    // Calendar footer and the day's own figures
    'journal.cal.written': '{count} of {days} days written',
    'journal.cal.bestRun': 'longest run {count}',
    'journal.cal.ring': 'habits kept',
    'journal.cal.ringHint': 'The ring around a day is how many of its habits reached their goal.',
    'journal.keptOn': '{kept} of {total} habits',
    'journal.dayClosed': 'day closed',
    'journal.writeInvite': 'Nothing under “Notes” yet — click to write',
    'journal.tracker.mark': 'Mark',
    'journal.tracker.marked': 'Marked',
    'journal.tracker.unset': 'not set',

    'journal.trackers': 'Check-in',
    'journal.noTrackers': 'No trackers configured. Add one in Settings → Journal.',
    // The deck: one tracker's icon and figure at a time, arrows to the rest.
    'journal.clearValue': 'Clear {name}',
    'journal.kind.check': 'Check-box',
    'journal.kind.scale': 'Scale 1–5',
    'journal.kind.number': 'Number',
    'journal.dayTasks': "The day's tasks",
    'journal.noTasks': 'Nothing due, nothing captured.',
    'journal.preview': 'Note',
    'journal.words.one': '{count} word',
    'journal.words.other': '{count} words',
    'journal.widget.checkIn': "Today's check-in",
    'journal.widget.blank': 'Not written yet',
    'journal.widget.lastDays': 'Last {days} days',
    'journal.widget.entriesOf': '{count} of {days} days written',
    'journal.widget.coverage': '{count} of {days} days',
    'journal.widget.openJournal': 'Open journal',
    'journal.widget.habitsAria': 'Trackers over the last {days} days',
    'journal.widget.todayOpen': 'today, not marked yet',

    'journal.stats.streak': 'Streak',
    'journal.stats.longest': 'Longest: {count}',
    'journal.stats.entries': 'Entries',
    'journal.stats.allTime': '{count} all time',
    'journal.stats.words': 'Words',
    'journal.stats.overDays': 'over {days} days',
    'journal.stats.onDays': 'on {count} days',
    'journal.tally.days': '{count} of the last {days} days',
    'journal.tally.streak': 'streak {count}, best {best}',
    'journal.tally.last': 'last entry {when}',
    'journal.tally.none': 'nothing written yet',
    'journal.stats.streakShort': 'streak',
    'journal.stats.streakBest': 'streak · best {count}',
    'journal.stats.wordsInWindow': 'words in window',
    'journal.stats.lastEntry': 'last entry',
    'journal.stats.today': 'today',
    'journal.stats.never': 'never',
    'journal.stats.dayShort': 'd',
    'journal.stats.basisAvg': 'avg',
    'journal.stats.noEntry': 'no entry',
    // The panel beside the ring — one tracker's window, in words.
    'journal.stats.coverageDays': '{count} of {days} days',
    'journal.stats.lastMark': 'last mark',
    // The strip under a small dial: two words a chip, the full phrase on hover.
    'journal.stats.avgPerDay': 'per recorded day',
    'journal.stats.daysAgo': '{count} d ago',
    'journal.stats.legend':
        'Tracker kinds are summarised differently: a scale is an average over recorded days, a number is a window sum, a check is a frequency. They are not comparable to each other.',

    // Habit grid
    'habits.title': 'Habits',
    'habits.done': 'done',
    'habits.notDone': 'not done',
    'habits.dayTotal': '{count} of {total} that day',
    'habits.best': 'Best habit',
    'habits.worst': 'Weakest habit',
    'habits.only': 'Your habit',
    'habits.average': 'Done on average',
    'habits.longestStreak': 'Longest run — {count} days',
    'habits.totalDone.one': 'Habits met {count} time',
    'habits.totalDone.other': 'Habits met {count} times',
    'habits.explain': 'What counts as done',
    'habits.pickGoal': 'Target · {value}',
    'habits.pickClear': 'Clear',
    'habits.legend':
        'A day counts as done when it reaches the tracker’s target: a check is ticked, a number reaches its target value, a scale reaches its goal score. Percentages are of the days elapsed this month, not of the whole month.',

    // Headings of the built-in daily-note template.
    'journal.template.highlights': 'Highlights',
    'journal.template.tasks': 'Tasks',
    'journal.template.notes': 'Notes',

    'journal.error.write': 'Zenith: could not update the daily note.',
    'journal.error.create': 'Zenith: could not create the daily note. Check the journal folder.',
    'journal.error.capture':
        "Zenith: could not open today's note — the task was saved to the inbox instead.",

    // ── Tasks calendar ──────────────────────────────
    'calendar.view.month': 'Month',
    'calendar.view.week': 'Week',
    'calendar.view.day': 'Day',
    'calendar.view.list': 'Agenda',
    'calendar.viewMode': 'Calendar view',
    'calendar.prev': 'Previous',
    'calendar.next': 'Next',
    'calendar.today': 'Back to today',
    'calendar.columns': 'Days across the grid',
    'calendar.weekTitle': 'W{week} · {month}',
    'calendar.options': 'Options',
    'calendar.option.hideDone': 'Hide done & cancelled',
    'calendar.option.spanDays': 'Span start → due dates',
    'calendar.option.dailyNotes': 'Tasks from daily notes',
    'calendar.option.allHours': 'Show all 24 hours',
    'calendar.allDay': 'All day',
    'calendar.now': 'Now',
    'calendar.openEnded': 'No end time — shown as the default length',
    'calendar.stats': '{percent}% done',
    'calendar.clearFocus': 'Show everything',
    'calendar.openWeek': 'Open this week',
    'calendar.openDailyNote': 'Open the daily note',
    'calendar.overdueBy': '{days}d',
    'calendar.more': '+{count} more',
    'calendar.empty': 'Nothing on the calendar for this month.',
    'calendar.error.status': 'Zenith: could not update task.',

    'calendar.kind.overdue': 'Overdue',
    'calendar.kind.due': 'Due',
    'calendar.kind.recurrence': 'Recurring',
    'calendar.kind.start': 'Starts',
    'calendar.kind.scheduled': 'Scheduled',
    'calendar.kind.process': 'In flight',
    'calendar.kind.dailyNote': 'Daily note',
    'calendar.kind.done': 'Done',
    'calendar.kind.cancelled': 'Cancelled',

    'calendar.widget.overdue': '{count} overdue',
    'calendar.widget.clearWeek': 'All seven days clear',
    'calendar.widget.moreOpen': '+{count} more — open tasks',
    'calendar.widget.taskCount.one': '{count} task',
    'calendar.widget.taskCount.other': '{count} tasks',
    'calendar.widget.multiDayCount.one': '{count} multi-day',
    'calendar.widget.multiDayCount.other': '{count} multi-day',
    'calendar.widget.nextDue': 'next due {day}',
    'calendar.widget.noDue': 'nothing due',
    'calendar.widget.nothing': 'nothing in the next 7 days',

    // ── Settings — journal ──────────────────────────
    'settings.journalFolder': 'Journal folder',
    'settings.journalFolder.desc': 'Vault-relative path where daily notes are stored.',
    'settings.journalFormat': 'Filename pattern',
    'settings.journalFormat.desc':
        'Tokens: YYYY, YY, MMMM, MMM, MM, M, DD, D, dddd, ddd. A "/" creates subfolders.',
    'settings.journalFormat.preview': "Today's note: {path}",
    'settings.journalTemplate': 'Template',
    'settings.journalTemplate.desc':
        'Vault path to a note used for new days. Supports {{date}}, {{date:FORMAT}}, {{time}} and {{title}}. Empty = a short built-in body.',
    'settings.journalTemplate.block':
        'Put a ```zenith-daily``` code block in the template (the built-in body already does) to get the check-in and day-to-day navigation inside the note itself.',
    'settings.journalWeekStart': 'Week starts on',
    'settings.journalWeekStart.desc': 'First column of the calendar.',
    'settings.journalWeekStart.mon': 'Monday',
    'settings.journalWeekStart.sun': 'Sunday',
    'settings.journalCapture': 'Capture tasks in the daily note',
    'settings.journalCapture.desc':
        "New tasks are written into today's note instead of the tasks inbox. Daily notes are then scanned for tasks too, so they still appear in the Tasks view.",
    'settings.journalTaskHeading': 'File tasks under',
    'settings.journalTaskHeading.desc':
        'Heading inside the daily note that captured tasks go under (text only, no #). Empty = the template\'s "Tasks" heading, or the end of the note.',
    'settings.journalTrackers': 'What each day records',
    'settings.journalTrackers.desc':
        "Check-boxes, 1–5 scales and plain numbers. Each one stores its value under its own key in the note's frontmatter, so a day reads as ordinary Obsidian properties.",
    'settings.journalTrackers.empty':
        'Nothing tracked — the journal is prose only. Add a tracker below to start recording.',
    'settings.journalTrackers.name': 'Name',
    'settings.journalTrackers.kind': 'Type',
    'settings.journalTrackers.key': 'Property',
    'settings.journalTrackers.key.empty': 'A property name is required.',
    'settings.journalTrackers.key.reserved': 'That name is reserved by Obsidian or by the journal.',
    'settings.journalTrackers.key.duplicate': 'Another tracker already uses that property.',
    'settings.journalTrackers.key.charset': 'Use lowercase letters, digits and hyphens only.',
    'settings.journalTrackers.unit': 'Unit',
    'settings.journalTrackers.step': 'Step',
    'settings.journalTrackers.target': 'Target',
    'settings.journalTrackers.goal': 'Counts as done from',
    'settings.journalTrackers.disable': 'Stop keeping this one',
    'settings.journalTrackers.enable': 'Keep this one again',
    'settings.journalTrackers.goal.desc': 'The score a day must reach for the habit grid.',
    'settings.journalTrackers.reset': 'Restore defaults',
    'settings.journalConflict':
        'Obsidian’s own Daily notes is enabled and writes to "{folder}" with the pattern "{format}". Zenith writes elsewhere, so you will end up with two sets of daily notes — match the settings, or turn one of the two off.',
    'settings.journalConflict.rootFolder': 'the vault root',

    // Sync
    'sync.title': 'Sync',
    'sync.desc': 'Keeps Zenith settings in step across your devices.',
    'sync.status.on': 'Running',
    'sync.status.off': 'Stopped',
    'sync.thisDevice': 'This device',
    'sync.rename': 'Rename',
    'sync.deviceName': 'Device name',
    'sync.deviceName.desc': 'How this device appears to your others. Stays on this device.',
    'sync.lastPublish': 'Last sent',
    'sync.lastPull': 'Last received',
    'sync.never': 'never',
    'sync.peers': 'Other devices',
    'sync.peers.empty':
        'No other device has published yet. Open Zenith on another device to see it here.',
    'sync.peers.lastSeen': 'last seen {when}',
    'sync.result.alone':
        'Settings published. No other device has checked in yet, so there was nothing to merge.',
    'sync.result.agreed':
        'Settings published. Your other devices already agree — nothing to change.',
    'sync.result.received.one': 'Merged {count} setting from your other devices.',
    'sync.result.received.other': 'Merged {count} settings from your other devices.',
    'sync.syncNow': 'Sync settings',
    'sync.conflicts': 'Recent collisions',
    'sync.conflicts.empty': 'Nothing collided.',
    'sync.conflicts.kept': 'kept {winner}',
    'sync.conflicts.local': 'this device',
    'sync.conflicts.remote': 'the other device',
    'sync.devices': 'Devices',
    'sync.thisDeviceTag': 'this device',
    'sync.history': 'History',
    'sync.history.empty': 'Nothing has been sent or received yet.',
    // Repeats are collapsed into one row — see `groupHistory` for why there
    // are six identical lines to collapse in the first place.
    'sync.history.repeat': '×{count}',
    'sync.history.all': 'All {count}',
    'sync.history.less': 'Fewer',
    // The run notice, and the bar on the page it was started from.
    'sync.progress.title': 'Syncing files',
    'sync.progress.done': 'Sync finished',
    'sync.progress.failed': 'Sync stopped',
    'sync.progress.stored': 'Taken up on the server',
    'sync.progress.rate': '{rate}/s',
    'sync.progress.eta': '{time} left',
    'sync.progress.files': '{count} files',
    'sync.unit.kb': 'kB',
    'sync.unit.mb': 'MB',
    'sync.unit.gb': 'GB',
    'sync.unit.seconds': 's',
    'sync.history.publish': 'sent {count}',
    'sync.history.merge': 'received {count}',
    'sync.history.conflict': 'resolved {count}',
    'sync.history.rollback': 'undone {count}',
    'sync.undo': 'Undo',
    'sync.undone': 'Change undone.',
    'sync.auto.held': 'Sync is waiting for you',
    'sync.auto.held.open': 'Open sync',
    'sync.auto.held.first_run_requires_review':
        'Nothing has been synced against this server yet, so the first run — {count} files — is for you to look over.',
    'sync.auto.held.too_many_changes':
        'This run would delete more than the safety limit allows. {count} changes are waiting.',
    'sync.auto.held.forced_overwrite':
        'A forced overwrite is waiting to be confirmed. {count} changes are waiting.',
    'sync.auto.held.conflict_discards_a_version':
        'A file changed in two places, and your conflict rule would throw one version away. {count} changes are waiting.',
    'sync.quick.title': 'Vault sync',
    'sync.quick.willMove': '{count} to transfer',
    'sync.quick.willDelete': '{count} to delete',
    'sync.quick.noDeletions': 'Nothing would be deleted.',
    'sync.quick.showAll': 'Show all {count}',
    'sync.quick.confirm': 'Confirm',
    'sync.quick.running': 'Syncing…',
    'sync.quick.retry': 'Try again',
    'sync.quick.setUp': 'Connect a server',
    'sync.quick.sent': 'Sent',
    'sync.quick.received': 'Received',
    'sync.quick.deleted': 'Deleted',
    'sync.quick.conflicts': 'Conflicts',
    'sync.quick.stored': 'On the server',
    'sync.quick.auto': 'Automatically',
    'sync.quick.auto.desc': 'At startup, every {minutes} min and after you edit.',
    'sync.quick.devices': 'Devices',
    'sync.quick.devices.none': 'Only this one so far.',
    'sync.quick.more': 'More',
    'sync.quick.preview': 'What would change',
    'sync.quick.preview.desc': 'Compare with the server first, then decide.',
    'sync.quick.settings': 'Sync settings',
    'sync.quick.apply': 'Sync',
    'sync.quick.review.preview': 'What would change',
    'sync.quick.state.off': 'No server connected',
    'sync.quick.state.off.sub': 'Dropbox, OneDrive, S3 or WebDAV, in the sync settings.',
    'sync.quick.state.busy': 'Syncing',
    'sync.quick.state.comparing': 'Comparing with the server…',
    'sync.quick.state.error': 'Sync did not finish',
    'sync.quick.state.partial': 'Some files did not move',
    'sync.quick.state.partial.sub': '{count} will be tried again on the next run.',
    'sync.quick.state.never': 'Not synced yet',
    'sync.quick.state.ok': 'In sync',
    'sync.quick.review.first_run_requires_review': 'First run with this server',
    'sync.quick.review.too_many_changes': 'More deletions than allowed',
    'sync.quick.review.forced_overwrite': 'Forced overwrite',
    'sync.bar.synced': 'Vault synced {when}',
    'sync.bar.checking': 'Checking for changes…',
    'sync.bar.notYet': 'Not synced yet this session',
    'sync.bar.held': 'Needs review',
    'sync.bar.error': 'Error',
    'sync.bar.failed': 'Failed: {count}',
    'sync.bar.failedTip': 'Some files did not sync. First: {key} — {error}',
    'sync.bar.offline': 'Offline — sync will resume when the connection is back',
    'sync.settings.oauthFolder.hint': 'account root',
    'sync.settings.localRoot.hint': 'the whole vault',
    'sync.settings.s3Prefix.hint': 'the whole bucket',
    'sync.error': 'Sync problem',
    'sync.disabled': 'Sync is switched off for this device. Turn it on in settings.',
    'sync.time.justNow': 'just now',
    'sync.time.minutes.one': '{count} min ago',
    'sync.time.minutes.other': '{count} min ago',
    'sync.time.hours.one': '{count} hour ago',
    'sync.time.hours.other': '{count} hours ago',
    'sync.time.days.one': '{count} day ago',
    'sync.time.days.other': '{count} days ago',
    // Sync — conflict inbox
    'inbox.title': 'Leftover conflict copies',
    'inbox.desc':
        'Second files left behind by a sync tool that could not reconcile a note. Nothing else lists these.',
    'inbox.empty': 'None found.',
    'inbox.rescan': 'Scan again',
    'inbox.reconcile': 'Reconcile',
    'inbox.keepCopy': 'Keep the copy',
    'inbox.discardCopy': 'Discard the copy',
    'inbox.pairedWith': 'from {name}',
    'inbox.orphan': 'the original is gone',
    'inbox.reconciled': 'Merged into {name}.',
    'inbox.keptOriginal': 'Copy discarded; {name} left as it was.',
    'inbox.keptCopy': 'The copy is now {name}.',
    'inbox.unmergeable.prose_diverged':
        'Both versions have different writing in them, so nothing was changed — open them and decide.',
    'inbox.unmergeable.not_markdown': 'Not a note this can reconcile.',
    'inbox.unmergeable.not_canvas': 'One of the two canvases would not open, so both were kept.',
    'inbox.unmergeable.not_text': 'One of the two versions is not text, so both were kept.',
    'inbox.unmergeable.the original is gone':
        'The original is gone, so there is nothing to merge into.',
    'inbox.source.zenith': 'left by Zenith',
    'inbox.source.remotely-save': 'left by Remotely Save',
    'inbox.source.syncthing': 'left by Syncthing',
    'inbox.source.copy': 'duplicate copy',

    // Sync — file engine settings
    'sync.settings.stateGroup': 'Zenith settings',
    'sync.settings.statusGroup': 'State',
    'sync.settings.statusGroup.desc': 'What sync is doing right now, and what it did last.',
    'sync.settings.openTab': 'Devices and history',
    'sync.settings.openTab.desc': 'This device, the others, and what was synced when.',
    'sync.settings.filesGroup': 'Note storage',
    'sync.settings.filesGroup.desc':
        'Sync the vault itself to storage you control. Separate from settings sync, and off until you ask for it.',
    'sync.settings.auto': 'Keep it synced by itself',
    'sync.settings.auto.desc':
        'Runs on a timer, when you come back to the window, and shortly after you stop editing.',
    'sync.settings.auto.note':
        'A run that would delete more than the safety limit allows, or that is the first against this server, still stops and waits for you to look at it.',
    'sync.settings.autoInterval': 'Check the server every',
    'sync.settings.minutesUnit': 'min',
    'sync.settings.files': 'Sync note files',
    'sync.settings.files.note':
        'If another sync tool already covers this vault, leave this off — two engines on the same files will fight.',
    'sync.settings.kind': 'Backend',
    'sync.settings.kind.dropbox': 'Dropbox',
    'sync.settings.kind.onedrive': 'OneDrive',
    'sync.settings.dropboxClientId': 'Dropbox app key',
    'sync.settings.dropboxClientId.desc':
        'The app key from an app you create at dropbox.com/developers — scoped access, app folder or full Dropbox. Grant it account_info.read, files.metadata.read, files.content.read and files.content.write.',
    'sync.settings.onedriveClientId': 'Application (client) ID',
    'sync.settings.onedriveClientId.desc':
        'From an app registration in the Azure portal. Register it as a public client and allow the device code flow.',
    'sync.settings.dropboxClientId.optional':
        'Leave empty to use the app Zenith ships with. To use your own instead: create one at dropbox.com/developers with scoped access, add obsidian://zenith-dropbox to its redirect URIs, and grant it account_info.read, files.metadata.read, files.content.read and files.content.write.',
    'sync.settings.onedriveClientId.optional':
        'Leave empty to use the app Zenith ships with. To use your own instead: register one in the Azure portal as a public client, and allow the device code flow.',
    'sync.settings.ownApp.optional':
        'Your own registration gets you your own rate limits and your own name on the consent screen, and leaves you unaffected if the shipped app is ever throttled. Changing an app’s permissions later does not change an authorization already granted: disconnect and connect again after you do.',
    'sync.settings.ownApp.note':
        'Your own registration, not one shipped with Zenith — a plugin cannot distribute someone else’s app identity. Changing an app’s permissions later does not change an authorization already granted: disconnect and connect again after you do.',
    'sync.settings.oauthFolder': 'Folder in the account',
    'auth.connect': 'Connect',
    'auth.connected': 'This device is connected.',
    'auth.disconnect': 'Disconnect this device',
    'auth.needClientId': 'Enter the app id in settings first.',
    'auth.redirect.waiting':
        'Approve it in the browser — Dropbox hands it straight back to Obsidian.',
    'auth.redirect.stuck': 'The browser did not bring me back',
    'auth.openPage': 'Browser did not open? Open the sign-in page',
    'auth.cancel': 'Cancel',
    'auth.paste': 'Authorization code',
    'auth.paste.placeholder': 'Paste the code from the browser',
    'auth.finish': 'Finish',
    'auth.expired': 'The code expired before it was approved. Try again.',
    'auth.device.instructions': 'Open the page below and enter this code:',
    'auth.device.waiting': 'Waiting for you to approve it…',
    'sync.settings.kind.desc':
        'Dropbox and OneDrive authorize in the browser. S3 also covers MinIO, B2, R2 and Wasabi.',
    'sync.settings.server': 'Server',
    'sync.settings.server.desc':
        'Where the vault goes. Only the fields for the backend you pick are shown.',
    'sync.settings.kind.webdav': 'WebDAV',
    'sync.settings.kind.s3': 'S3',
    'sync.settings.s3Endpoint': 'Endpoint',
    'sync.settings.s3Endpoint.desc': 'The service address, without the bucket name.',
    'sync.settings.s3Bucket': 'Bucket',
    'sync.settings.s3Region': 'Region',
    'sync.settings.s3Region.desc':
        'Left empty this becomes us-east-1, which servers that ignore the region still accept.',
    'sync.settings.s3Access': 'Access key ID',
    'sync.settings.s3Secret': 'Secret access key',
    'sync.settings.s3Prefix': 'Folder in the bucket',
    'sync.settings.s3PathStyle': 'Path-style addressing',
    'sync.settings.s3PathStyle.desc':
        'Send requests to endpoint/bucket rather than bucket.endpoint. Needed by almost every S3-compatible server that is not AWS.',
    'sync.settings.url': 'Server address',
    'sync.settings.url.desc': 'The WebDAV endpoint, without a trailing slash.',
    'sync.settings.user': 'Username',
    'sync.settings.password': 'Password',
    'sync.settings.password.note':
        'On Obsidian 1.11.4 and later it is kept in the app’s secret storage on this device, not in the vault. On older versions it sits in this plugin’s data file in plain text. Either way, use an app password rather than your main one.',
    'sync.settings.plainHttp':
        'This address is plain http to the internet: the password, and the notes unless encryption is on, travel unencrypted. Use https.',
    'sync.settings.remoteDir': 'Folder on the server',
    'sync.settings.remoteDir.desc':
        'Where this vault lives on the server. Created on the first upload.',
    'sync.settings.encryption': 'Encryption',
    'sync.settings.encrypt': 'Encrypt everything before it is uploaded',
    'sync.settings.encrypt.desc':
        'Contents and filenames both. The server holds ciphertext and unreadable names, and never sees the password.',
    'sync.settings.encrypt.note':
        'Needs a folder of its own: encrypted and plain files cannot share one, so switching this on for a remote that already holds notes will be refused rather than mixed in. The first run afterwards is a reviewed first run.',
    'sync.settings.encryptPassword': 'Encryption password',
    'sync.settings.encryptPassword.desc':
        'The same password on every device that syncs this vault. It is checked against the remote, so a typo is reported before anything is uploaded.',
    'sync.settings.encryptPassword.required':
        'Encryption is on but no password is set, so nothing will sync until there is one.',
    'sync.settings.encryptPassword.note':
        'Kept in Obsidian’s secret storage on this device (1.11.4 and later), or in data.json in plain text on older versions. Unlike the other credentials, there is no copy of it anywhere else: lose it and the notes on the server cannot be read by anyone, including you.',
    'sync.settings.scope': 'What gets synced',
    'sync.settings.localRoot': 'Folder to sync',
    'sync.settings.includeConfig': 'Carry Obsidian settings too',
    'sync.settings.includeConfig.desc': 'Themes, other plugins and workspace layout.',
    'sync.settings.includeConfig.note':
        'Zenith’s own settings are never carried this way — the settings merge above owns them.',
    'sync.settings.safety': 'Safety',
    'sync.settings.safety.desc':
        'This engine can delete files. These decide what it refuses to do without asking.',
    'sync.settings.conflict': 'When a file changed on both sides',
    'sync.settings.conflict.desc':
        'Reconcile and Keep both never discard a version. Newer and Larger do.',
    'sync.settings.conflict.smart': 'Reconcile',
    'sync.settings.conflict.newer': 'Newer',
    'sync.settings.conflict.larger': 'Larger',
    'sync.settings.conflict.both': 'Keep both',
    'sync.settings.conflict.note':
        'Newer and Larger throw one of the two versions away, so an automatic run that hits a conflict stops and asks instead. Reconcile and Keep both never discard anything and go through unattended.',
    'sync.settings.protect': 'Refuse to delete more than',
    'sync.settings.protect.desc':
        'A run that would remove more than this share of known files stops and asks first.',
    'sync.settings.percentUnit': '%',
    'sync.settings.maxFile': 'Skip files larger than',
    'sync.settings.maxFile.desc':
        '0 means no limit. Skipped files are left untouched on both sides.',
    'sync.settings.mbUnit': 'MB',
    'sync.settings.concurrency': 'Parallel transfers',
    'sync.settings.concurrency.desc': 'Lower this if the server rejects requests.',

    // Sync — file engine UI
    'sync.files.title': 'Connection status',
    'sync.files.off': 'File sync is switched off. Turn it on in settings to set up a server.',
    'sync.files.notConfigured': 'No server configured yet.',
    'sync.files.syncNow': 'Sync now',
    'sync.files.autoOn':
        'Runs by itself — every {minutes} min, when you come back to the window, and after you stop editing.',
    'sync.files.autoOff': 'Automatic sync is off, so files move only when you press this.',
    'sync.files.test': 'Test connection',
    'sync.files.testOk': 'The server answered.',
    'sync.files.preview': 'Preview changes',
    'sync.files.apply': 'Apply',
    'sync.files.applyAnyway': 'Apply anyway',
    'sync.files.discard': 'Discard',
    'sync.files.forget': 'Forget sync history',
    'sync.files.forgetDone': 'History forgotten. The next run will be reviewed from scratch.',
    'sync.files.working': 'Working…',
    'sync.files.progress': '{done} of {total}',
    'sync.files.nothing': 'Nothing to do — both sides already agree.',
    'sync.files.summary':
        'Up {push} · down {pull} · delete here {deleteLocal} · delete there {deleteRemote} · conflicts {conflict}',
    'sync.files.skipped': '{count} skipped',
    'sync.files.force': 'Force',
    'sync.files.force.desc':
        'For when the two sides have drifted too far to reconcile, or one of them is simply the one you want. Both show you the full list first, including what would be deleted; nothing moves until you confirm it.',
    'sync.files.force.push': 'Send everything up',
    'sync.files.force.push.hint':
        'Make the server match this device: upload every file, and remove from the server anything this device does not have.',
    'sync.files.force.pull': 'Take everything down',
    'sync.files.force.pull.hint':
        'Make this device match the server: download every file, and remove from this device anything the server does not have.',
    'sync.files.blocked.forced_overwrite':
        'You asked for one side to overwrite the other, so this is every file it would touch — {actionable} of {known}. Read the deletions before you allow it.',
    'sync.files.blocked.first_run_requires_review':
        'Nothing has been synced against this server yet, so this first run is shown for review before anything moves.',
    'sync.files.blocked.too_many_changes':
        'This run would delete {actionable} of {known} known files, over the {limit}% limit. Read the list before allowing it.',
    'sync.files.lastRun': 'Last run',
    'sync.files.applied': '{count} applied',
    'sync.files.failedCount': '{count} failed',
    'sync.files.more': 'and {count} more',
    'sync.files.merged': '{count} reconciled',
    'sync.files.keptBoth': '{count} kept as two copies',

    // Sync — decisions, as the plan shows them
    'sync.decision.equal': 'unchanged',
    'sync.decision.local_is_created_then_push': 'upload (new)',
    'sync.decision.local_is_modified_then_push': 'upload',
    'sync.decision.local_is_deleted_thus_also_delete_remote': 'delete on the server',
    'sync.decision.remote_is_created_then_pull': 'download (new)',
    'sync.decision.remote_is_modified_then_pull': 'download',
    'sync.decision.remote_is_deleted_thus_also_delete_local': 'delete here',
    'sync.decision.conflict_created_then_keep_local': 'conflict — keep this device',
    'sync.decision.conflict_created_then_keep_remote': 'conflict — keep the server',
    'sync.decision.conflict_created_then_keep_both': 'conflict — keep both',
    'sync.decision.conflict_created_then_smart_merge': 'conflict — reconcile',
    'sync.decision.skipped_too_large': 'skipped, too large',
    'sync.decision.skipped_excluded': 'skipped, out of scope',
    'sync.decision.skipped_name_too_long': 'skipped, name too long once encrypted',
    'sync.files.namesTooLong':
        'Not synced, names too long once encrypted ({count}): {names}. Shorten them to bring them back.',
    'sync.settings.enabled': 'Sync settings between devices',
    'sync.settings.enabled.desc':
        'Merges settings field by field instead of letting the last device to save overwrite everything.',
    'sync.settings.pollSeconds': 'Check for changes every',
    'sync.settings.pollSeconds.desc':
        'How often to look at the other devices. Also checked whenever the window regains focus.',
    'sync.settings.deviceGroup': 'This device',
    'sync.settings.whatSyncs': 'What travels',
    'sync.settings.open': 'Open sync',
    'sync.settings.whatSyncs.desc':
        'Folders, trackers, content types, which features are on, location, prayer and weather preferences and the running timer. Layout, density, active modules and where you left off stay on each device.',
    'status.complete': 'Mark as done',
    'status.reopen': 'Open again',
    'status.menuHint': 'right-click for every status',
    'tasks.search.kw.overdue': 'overdue',
    'tasks.search.kw.today': 'today',
    'tasks.search.kw.week': 'week',
    'tasks.search.kw.nodate': 'no date',
    'tasks.menu.today': 'Move to today',
    'tasks.menu.tomorrow': 'Move to tomorrow',
    'tasks.menu.nodate': 'Remove the date',
    'tasks.undo': 'undo',
    'tasks.undo.label': 'Undo closing “{name}”',
    'tasks.undo.failed': 'The note has changed since — nothing was undone.',
    'tasks.swipe.done': 'Done',
    'tasks.swipe.tomorrow': 'Tomorrow',
    'tasks.subtasks.progress': '{done} of {total} subtasks',
    'tasks.subtasks.write': 'Write a subtask…',
    'tasks.subtasks.rename': 'Rename “{name}”',
    'tasks.subtasks.openInList': 'Open in Tasks',
    'tasks.tally.goals.one': '{count} goal',
    'tasks.tally.goals.other': '{count} goals',
    'tasks.goals.empty': 'No goals yet.',
    'tasks.goals.emptyHint': 'A goal is a task with {tag}. Write one above, or make any task a goal from its menu.',
    'tasks.goals.newPlaceholder': 'Write a goal…',
    'tasks.goals.stepPlaceholder': 'The next step…',
    'tasks.goals.addStep': 'Add a step',
    'tasks.goals.link': 'Tie a task under it…',
    'tasks.goals.unlink': 'Untie from the step above',
    'tasks.goals.menu': 'More',
    'tasks.goals.fold': 'Fold',
    'tasks.goals.unfold': 'Unfold',
    'tasks.goals.next': 'next',
    'tasks.goals.nextIs': 'next: {name}',
    'tasks.goals.done': 'Done · {count}',
    'tasks.goals.moved': 'Moved to goals',
    'tasks.goals.stepOf': 'A step of “{name}”',
    'tasks.goals.week': '{done}/{target} h this week',
    'tasks.goals.weekCount': '{done}/{target} times this week',
    'tasks.goals.move': 'Move under…',
    'tasks.goals.all': 'All goals',
    'tasks.goals.moveTitle': 'Move “{name}” under',
    'tasks.goals.moveSearch': 'Find a goal or a step',
    'tasks.goals.moveNone': 'Nothing by that name.',
    'tasks.goals.make': 'Make it a goal',
    'tasks.goals.unmake': 'No longer a goal',
    'tasks.goals.linkTitle': 'Tie under “{name}”',
    'tasks.goals.linkSearch': 'Find a task',
    'tasks.goals.linkNone': 'No open task by that name.',
    'tasks.goals.linkProject': 'Tie a project…',
    'tasks.goals.projectTitle': 'A project for “{name}”',
    'tasks.goals.projectSearch': 'Find a project',
    'tasks.goals.projectNone': 'No project under way by that name.',
    'tasks.goals.projectTally': '{done}/{total} tasks',
    'tasks.goals.quiet.one': 'quiet for {count} week',
    'tasks.goals.quiet.other': 'quiet for {count} weeks',
    'settings.tasksGoalTag': 'Goal tag',
    'settings.tasksGoalTag.desc': 'A task with this tag is a goal, and so is one with a tag under it, like goal/health.',
    'settings.tasksGoalsNote': 'Goals note',
    'settings.tasksGoalsNote.desc': 'The note in the tasks folder where a new goal is written. Empty means Goals.',
    'tasks.repeats': 'Repeats: {rule}',
    'tasks.group.tomorrow': 'Tomorrow',
    'tasks.group.week': 'Next seven days',
    'tasks.group.nodate': 'No date',
    'tasks.group.show': 'show',
    'tasks.drop.tomorrow': 'Drop to schedule for tomorrow',
    'tasks.drop.week': 'Drop to have it done within the week',
    'tasks.quick.placeholder': 'Write a task…',
    'tasks.quick.label': 'New task',
    'tasks.quick.hint': '↵ add · ⇧↵ more',
    'tasks.quick.more': 'More options',
    'tasks.quick.literal': 'Not a date — keep these words in the title',
    'tasks.tally.active.one': '{count} active',
    'tasks.tally.active.other': '{count} active',
    'tasks.tally.doing': '{count} in progress',
    'tasks.tally.done': '{count} done',
    'tasks.tally.all': 'Show everything',
    'tasks.searchOpen': 'Search',
    'tasks.searchHint': 'Words, #tag, !high, overdue, no date',
    'tasks.view.menu': 'View',
    'tasks.view.sort': 'Order',
    'tasks.view.group': 'Groups',
    'tasks.view.reorder': 'Put in order by hand',
    'tasks.view.reorderDone': 'Finish putting in order',
    'tasks.empty.fresh': 'A clean page.',
    'tasks.empty.freshHint': 'Write the first task on the line above.',
    'tasks.empty.none': 'Nothing here.',
    'tasks.empty.noneHint': 'Clear the search to see every task.',
    'tasks.empty.doneNone': 'Nothing finished yet.',
    'tasks.widget.say.overdue.one': '{count} overdue',
    'tasks.widget.say.overdue.other': '{count} overdue',
    'tasks.widget.say.today.one': '{count} for today',
    'tasks.widget.say.today.other': '{count} for today',
    'tasks.widget.say.ahead.one': '{count} task ahead',
    'tasks.widget.say.ahead.other': '{count} tasks ahead',
    'tasks.widget.dayProgress': '{done} of {total} done today',
    'tasks.stats.report.closed': '{period}, {done} of {total} closed — {progress}%.',
    'tasks.stats.report.period.week': 'In the past week',
    'tasks.stats.report.period.month': 'In the past month',
    'tasks.stats.report.period.year': 'In the past year',
    'tasks.stats.report.period.all': 'Altogether',
    'tasks.stats.report.doing': '{count} in progress',
    'tasks.stats.report.overdue': '{count} overdue',
    'tasks.editor.discardTitle': 'Discard the changes?',
    'tasks.editor.discardBody': 'What you changed in this task has not been saved.',
    'tasks.editor.discard': 'Discard',
    'tasks.editor.keepEditing': 'Keep editing',
    'tasks.editor.add.due': 'due',
    'tasks.editor.add.priority': 'priority',
    'tasks.editor.add.repeat': 'repeat',
    'tasks.editor.add.project': 'project',
    'tasks.editor.add.start': 'start',
    'tasks.editor.add.scheduled': 'scheduled',
    'tasks.editor.add.timer': 'timer',
    'tasks.editor.add.hours': 'hours or times',
    'tasks.editor.hours': 'Hours',
    'tasks.editor.hoursPlaceholder': '20, or 1h30',
    'tasks.editor.count': 'Times',
    'tasks.editor.countPlaceholder': '12',
    'tasks.editor.unitHours': 'hours',
    'tasks.editor.unitCount': 'times',
    'tasks.editor.countChip.weekly.one': '{count} time a week',
    'tasks.editor.countChip.weekly.other': '{count} times a week',
    'tasks.editor.countChip.total.one': '{count} time',
    'tasks.editor.countChip.total.other': '{count} times',
    'tasks.editor.hoursWeekly': 'a week',
    'tasks.editor.hoursTotal': 'in all',
    'tasks.editor.hoursChip.weekly': '{hours} h a week',
    'tasks.editor.hoursChip.total': '{hours} h',
    'tasks.hours.tally': '{done}/{target} h',
    'tasks.hours.tallyWeek': '{done}/{target} h/wk',
    'tasks.hours.add': 'Add time',
    'tasks.hours.placeholder': '1.5 or 1h30 · −1 takes off',
    'tasks.hours.weekLine': 'this week {hours} h',
    'tasks.hours.beforeLine': 'before: {list}',
    'tasks.hours.allLine': '{done} of {target} h in all',
    'tasks.hours.thisWeek': 'This week',
    'tasks.hours.before': 'Weeks before: {list}',
    'tasks.hours.inAll': 'In all',
    'tasks.hours.chart': 'The last eight weeks',
    'tasks.count.tally': '{done}/{target}',
    'tasks.count.tallyWeek': '{done}/{target} ×/wk',
    'tasks.count.addOne': 'One more',
    'tasks.count.add': 'Change the count',
    'tasks.count.placeholder': '3 adds three · −1 takes one off',
    'tasks.count.weekLine': 'this week {count}',
    'tasks.count.allLine': '{done} of {target} in all',
    'tasks.editor.startOn': 'starts {date}',
    'tasks.editor.scheduledOn': 'scheduled {date}',
    'tasks.editor.inAWeek': 'In a week',
    'tasks.editor.repeat.day': 'Every day',
    'tasks.editor.repeat.week': 'Every week',
    'tasks.editor.repeat.month': 'Every month',
    'tasks.editor.repeat.year': 'Every year',
    'tasks.editor.repeat.none': 'Don’t repeat',
    'tasks.editor.properties': 'Properties',
    'tasks.editor.saveKeys': 'Ctrl+Enter to save',
    'tasks.editor.removeTag': 'Remove #{name}',
    'tasks.editor.tagMore': 'another tag…',
};

const RU: Dict = {
    'settings.title': 'Zenith',
    'settings.general': 'Основные',
    'settings.general.desc': 'Базовые настройки и вид по умолчанию',
    'settings.storage': 'Пути хранения',
    'settings.storage.desc': 'Расположение задач и контента',
    'settings.pluginSettings': 'Настройки плагина',
    'settings.moduleSettings': 'Настройки модулей',
    'settings.modules': 'Активные модули',
    'settings.modules.desc': 'Включение и отключение возможностей плагина',
    'settings.appearance': 'Оформление',
    'settings.appearance.desc': 'Акцентный цвет и виджеты дашборда',
    'settings.weather': 'Погода',
    'settings.weather.desc': 'Локация, единицы и прогноз для виджета погоды',
    'settings.vault': 'Хранилище',
    'settings.vault.desc': 'Структура папок и иконки в проводнике',

    'settings.defaultView': 'Вид по умолчанию',
    'settings.defaultView.desc': 'Какой модуль открывается по клику на иконке в ленте.',
    'settings.language': 'Язык',
    'settings.language.auto': 'Автоматически (Obsidian)',
    'settings.location': 'Местоположение',
    'settings.location.desc':
        'Место один раз на весь плагин — его читают и погода, и намаз. Вводить можно на любом языке. Пусто — спросим устройство.',

    'settings.tasksFolder': 'Папка задач',
    'settings.taskImages': 'Вложенные картинки',
    'settings.taskImageAlign': 'Положение картинок',
    'settings.align.left': 'Слева',
    'settings.align.center': 'По центру',
    'settings.align.right': 'Справа',
    'settings.taskImageSize': 'Размер картинок',
    'settings.contentFolder': 'Папка контента',
    'settings.projectsFolder': 'Папка проектов',
    'settings.projectsMoveAll': 'Проекты папками',
    'settings.projectsMoveAll.desc':
        'Дать каждому проекту, который пока одна заметка, свою папку: Имя.md станет Имя/Имя.md. Ссылки сохранятся. Новые проекты создаются папками сразу.',
    'settings.projectsMoveAll.button': 'Перенести все',
    'projects.card.notes.one': '{count} заметка',
    'projects.card.notes.few': '{count} заметки',
    'projects.card.notes.many': '{count} заметок',
    'projects.card.files.one': '{count} файл',
    'projects.card.files.few': '{count} файла',
    'projects.card.files.many': '{count} файлов',
    'projects.notice.movedAll.one': '{count} проект перенесён в свою папку.',
    'projects.notice.movedAll.few': '{count} проекта перенесены в свои папки.',
    'projects.notice.movedAll.many': '{count} проектов перенесены в свои папки.',
    'settings.folderMissing': 'Эта папка ещё не существует.',
    'settings.createFolder': 'Создать',

    'settings.accentColor': 'Акцентный цвет',
    'settings.accentColor.desc': 'Переопределяет акцент Zenith. Пусто — как в Obsidian.',
    'settings.hint.aria': 'Что стоит знать об этой настройке',
    'settings.section.attention': 'Требует внимания',
    'settings.secret.reveal': 'Показать значение',
    'settings.secret.hide': 'Скрыть значение',
    'settings.reset': 'Сбросить',
    'settings.widgets': 'Виджеты дашборда',
    'settings.widgets.desc':
        'Раскладка настраивается прямо на дашборде: откройте его и нажмите «Правка» (или удерживайте виджет). Там можно перетаскивать, менять размер S/M/L, добавлять и убирать.',
    'settings.widgets.reset': 'Сбросить раскладку',
    'settings.widgets.reset.desc':
        'Вернуть все виджеты на дашборд в положение и размер по умолчанию.',

    'settings.weatherPlace': 'Место для погоды',
    'settings.weatherPlace.desc':
        'Только если погода нужна не там, где вы. Пусто — берётся место из «Основных».',
    'settings.place.search': 'Поиск города…',
    'settings.place.searching': 'Ищем…',
    'settings.place.none': 'Ничего не найдено.',
    'settings.place.failed': 'Поиск мест недоступен — проверьте подключение.',
    'settings.place.people': '{count} жителей',
    'settings.place.detect': 'Определить',
    'settings.place.locating': 'Спрашиваем устройство…',
    'settings.place.denied': 'Устройство не сообщило местоположение. Найдите город вручную.',
    'settings.place.auto': 'Автоматически',
    'settings.place.clear': 'Определять автоматически',
    'settings.place.here': 'Текущее место',
    'settings.place.fromGlobal': 'из «Основных»',
    'settings.place.useGlobal': 'Брать место из «Основных»',
    'settings.weatherIpLookup': 'Запасной вариант — по IP',
    'settings.weatherIpLookup.desc':
        'Если устройство не сообщает местоположение, спросить ipapi.co.',
    // Медиа
    'settings.mediaBanner': 'Изображение баннера',
    'settings.mediaBanner.desc': 'Показывается над деревом папок. Сохранено: {count}.',
    'settings.mediaChoose': 'Выбрать изображение',
    'settings.mediaChange': 'Заменить изображение',

    // Оформление
    'settings.density': 'Плотность',
    'settings.density.compact': 'Компактно',
    'settings.density.comfortable': 'Обычно',
    'settings.density.spacious': 'Просторно',
    'settings.animations': 'Анимации',
    'settings.animations.desc':
        'Выключите, чтобы убрать переходы и движение диалогов. Решает только этот переключатель, а не системная настройка движения.',

    // Дашборд
    'settings.dashBgGroup': 'Фон',
    'settings.dashBgGroup.desc':
        'Картинка за доской. Карточки над ней остаются читаемыми — для этого и нужно затемнение.',
    'settings.dashBgSource': 'Картинка',
    'settings.dashBgUrl': 'Адрес',
    'settings.dashBgUrl.note':
        'Доска тянет её с чужого сервера при каждом открытии — сервер видит ваш адрес.',
    'settings.dashBgPath': 'Файл',
    'settings.dashBgPath.desc': 'Картинка из хранилища. Работает оффлайн и ездит с ним.',
    'settings.dashBgFit': 'Заполнение',
    'settings.dashBgDim': 'Затемнение',
    'settings.dashBgDim.desc': 'Чёрный поверх картинки. Мало — и подписи в ней тонут.',
    'settings.dashBgBlur': 'Размытие',
    'settings.dashCardOpacity': 'Плотность карточек',
    'settings.dashCardOpacity.desc':
        'Сколько картинки карточки пропускают сквозь себя. Сто — непрозрачны, и фон виден только между ними.',
    'settings.dashBgMobile': 'Показывать на телефоне',
    'settings.dashBgMobile.desc': 'Выключено — тяжёлая картинка не грузится на мобильном трафике.',
    'settings.percentUnit': '%',
    'settings.pxUnit': 'px',
    'settings.phone': 'Телефон',
    'settings.mobileInsets': 'Края экрана',
    'settings.mobileInsets.desc':
        'Виды не заезжают под камеру вверху экрана и под кнопки Obsidian внизу. «Автоматически» измеряет обе полосы. «Вручную» — вы задаёте высоту каждой полосы от края экрана, и вид отступает ровно настолько, насколько под неё заходит. Ручные значения действуют в портретном режиме и только на этом устройстве.',
    'settings.mobileInsets.auto': 'Автоматически',
    'settings.mobileInsets.manual': 'Вручную',
    'settings.mobileInsetTop': 'Полоса сверху (камера)',
    'settings.mobileInsetBottom': 'Полоса снизу (кнопки)',
    'settings.mobileInsets.now': 'Сейчас',
    'settings.mobileInsets.applied': 'сверху {top} px · снизу {bottom} px',
    'settings.mobileInsets.measured':
        'Измерено: система держит {top} px сверху и {bottom} px снизу, кнопки Obsidian занимают {navbar} px.',
    'dashboard.bg.source.none': 'Нет',
    'dashboard.bg.source.url': 'Ссылка',
    'dashboard.bg.source.vault': 'Хранилище',
    'dashboard.bg.source.pixel': 'Пиксели',
    'dashboard.bg.fit.cover': 'Заполнить',
    'dashboard.bg.fit.contain': 'Целиком',
    'dashboard.bg.fit.tile': 'Плиткой',

    // Выбор картинки из хранилища — общий для всех настроек, где она нужна.
    'settings.vaultImage.placeholder': 'Attachments/wallpaper.jpg',
    'settings.vaultImage.pick': 'Выбрать',
    'settings.vaultImage.search': 'Поиск картинок в хранилище…',
    'settings.vaultImage.missing': 'Такого файла в хранилище нет.',
    'settings.vaultImage.notImage': 'Этот файл не картинка.',

    // Виджет «Картинка». У каждой карточки картинка своя, поэтому это
    // слова с оборота карточки, а не со страницы настроек.
    'picture.source': 'Откуда',
    'picture.source.url': 'Ссылка',
    'picture.source.vault': 'Хранилище',
    'picture.fit': 'Заполнение',
    'picture.fit.cover': 'Заполнить',
    'picture.fit.contain': 'Целиком',
    'picture.url.placeholder': 'https://…',
    'picture.path.placeholder': 'Attachments/photo.jpg',
    'picture.empty': 'Картинки пока нет. Нажмите ⋯ в шапке карточки, чтобы настроить.',
    'picture.unusable': 'Это не та картинка, которую можно показать.',
    'picture.failed': 'Картинку не удалось загрузить.',
    'settings.dashHeading': 'Заголовок',
    'settings.dashHeading.none': 'Нет',
    'settings.dashHeading.greeting': 'Приветствие',
    'settings.dashHeading.custom': 'Свой',
    'settings.dashHeadingText': 'Ваш заголовок',
    'settings.dashHeadingText.desc':
        'Если оставить пустым, дашборд откроется вообще без заголовка.',

    // Намаз
    'settings.prayerPlace': 'Место для намаза',
    'settings.prayerPlace.desc':
        'Только если намаз не там, где вы. Пусто — берётся место из «Основных».',
    'settings.prayerCalcGroup': 'Расчёт',
    'settings.prayerCalcGroup.desc':
        'Откуда берутся времена и — для расчёта — то, в чём мнения расходятся: углы сумерек и начало аср-намаза.',
    'settings.prayerSource': 'Времена',
    'settings.prayerSource.desc':
        'Из готового календаря или расчётом на устройстве. Без сети в обоих случаях отвечает расчёт.',
    'settings.prayerApiMidnight': 'Середина ночи',
    'settings.prayerApiMidnight.desc':
        'До чего сервис считает полночь и последнюю треть. Локальный расчёт всегда делит от заката до фаджра.',
    'settings.prayerApiRefresh': 'Готовые времена',
    'settings.prayerApiRefresh.desc':
        'Загружаются на год вперёд и хранятся на этом устройстве. Обновите, если опубликованную таблицу поправили.',
    'settings.prayerApiRefresh.button': 'Обновить',
    'settings.prayerMethod': 'Метод',
    'settings.prayerMethod.desc': 'Задаёт углы для фаджра и иши.',
    'settings.prayerFajrAngle': 'Угол фаджра',
    'settings.prayerFajrAngle.desc': 'Насколько солнце ниже горизонта во время фаджра.',
    'settings.prayerIshaAngle': 'Угол иши',
    'settings.prayerIshaAngle.desc': 'Насколько солнце ниже горизонта во время иши.',
    'settings.prayerAsr': 'Аср',
    'settings.prayerAsr.desc':
        'Длина тени, с которой начинается аср: своя длина предмета или двойная.',
    'settings.prayerHighLat': 'Высокие широты',
    'settings.prayerHighLat.desc':
        'Что делать летом, когда солнце не опускается достаточно низко и фаджр с ишей не наступают.',
    'settings.prayerAdjust': 'Поправки',
    'settings.prayerAdjust.desc':
        'Минуты, прибавляемые к каждому времени. Чтобы сойтись с вашей мечетью.',
    'settings.prayerDisplayGroup': 'Что показывать',
    'settings.prayerExtras': 'Дополнительные намазы',
    'settings.prayerExtras.desc': 'Отметки рядом с пятью обязательными.',
    'settings.prayerHijri': 'Сдвиг даты по хиджре',
    'settings.prayerHijri.desc':
        'Сдвинуть исламскую дату на день-два — по тому, как месяц начинают в вашей общине.',
    'settings.prayerRemindGroup': 'Напоминания',
    'settings.prayerNotify.note':
        'Только пока Obsidian открыт — это плагин, а не будильник, и азан он не проигрывает.',
    'settings.prayerNotifyBefore': 'Предупреждать за',
    'settings.prayerNotifyBefore.desc': 'За сколько минут. Ноль — ровно во время намаза.',
    'settings.degreesUnit': '°',
    'settings.minutesUnit': 'мин',
    'settings.secondsUnit': 'с',

    // Навигация
    'settings.navPanel': 'Боковая панель',
    'settings.navPanel.desc':
        'Вкладка в правой панели: кнопки команд, под ними разделы Zenith. Карандаш наверху настраивает и то, и другое.',
    'settings.navPanelOpen': 'Открыть панель',
    'settings.navPanelOpen.desc': 'Вернёт её, если вкладку закрыли.',
    'settings.navPanelOpen.button': 'Открыть',
    'settings.navPanelReset': 'Кнопки по умолчанию',
    'settings.navPanelReset.desc':
        'Заменяет кнопки панели теми, с которых она начиналась.',
    'settings.navPanelReset.button': 'Сбросить',
    'settings.navWidget': 'Карточка на дашборде',
    'settings.navLayout': 'Раскладка',
    'settings.navLayout.grid': 'Сетка',
    'settings.navLayout.list': 'Список',
    'settings.navLabels': 'Подписи кнопок',
    'settings.navButtons': 'Кнопки',
    'settings.navButtons.desc':
        'Каждый активный модуль добавляет свою. Отметьте те, которые не нужны.',
    'settings.navHidden': 'Скрытые кнопки',

    // Календарь задач
    'settings.calendarGridGroup': 'Сетка часов',
    'settings.calendarSlot': 'Длительность по умолчанию',
    'settings.calendarSlot.desc':
        'Для задачи с началом, но без конца. У таких блоков пунктирный край.',
    'settings.calendarWidgetGroup': 'Виджет «Неделя вперёд»',
    'settings.calendarRowLabel': 'Подпись строки',
    'settings.calendarRowLabel.countdown': 'Сколько осталось',
    'settings.calendarRowLabel.note': 'Имя заметки',
    'settings.calendarRowLabel.both': 'И то, и другое',
    'settings.calendarRowLabel.none': 'Ничего',
    'settings.calendarHorizon': 'Дней на оси',
    'settings.calendarSpanColors': 'Цвет многодневных задач',
    'settings.calendarSpanColors.desc':
        'Давать каждой многодневной задаче свой цвет, чтобы пересекающиеся не сливались.',

    'settings.weatherUnitsGroup': 'Единицы',
    'settings.weatherSectionsGroup': 'Что показывать',
    'settings.weatherUnit': 'Единицы температуры',
    'settings.weatherForecast': 'Прогноз на несколько дней',
    'settings.weatherForecast.desc': 'Сколько дней показывать или скрыть секцию.',
    'settings.weatherForecast.off': 'Выкл',
    'settings.daysUnit': 'дней',
    'settings.weatherPrivacy':
        'Прогноз берётся с Open-Meteo: аккаунт не нужен, передаются только координаты. ' +
        'Определение по IP, если его включить, отправляет ваш адрес на ipapi.co.',


    // ── Модули ──────────────────────────────────────
    'modules.startFailed':
        'Zenith: модуль «{id}» не запустился. Подробности — в его строке настроек.',

    // Почему модуль не работает. Показывается в его строке настроек.
    'modules.problem.onloadError': 'Модуль упал при запуске: {error}',
    'settings.moduleNoSettings': 'У этого модуля нет настраиваемых параметров.',

    // ── Структура хранилища ─────────────────────────
    'scaffold.title': 'Создать структуру хранилища',
    'scaffold.intro': 'В корне хранилища будут созданы эти папки, каждая со своей иконкой:',
    'scaffold.willArchive.one':
        '{count} существующий элемент верхнего уровня переедет в «50 Archive».',
    'scaffold.willArchive.few':
        '{count} существующих элемента верхнего уровня переедут в «50 Archive».',
    'scaffold.willArchive.many':
        '{count} существующих элементов верхнего уровня переедут в «50 Archive».',
    'scaffold.willArchive.desc':
        'Ничего не удаляется — элементы переносятся в подпапку с датой, внутренние ссылки обновляются.',
    'scaffold.empty': 'Хранилище пустое — переносить нечего.',
    'scaffold.cancel': 'Отмена',
    'scaffold.create': 'Создать структуру',
    'scaffold.createAndArchive': 'Создать и заархивировать',
    'scaffold.working': 'Работаем…',
    'scaffold.done.created.one': 'создана {count} папка',
    'scaffold.done.created.few': 'создано {count} папки',
    'scaffold.done.created.many': 'создано {count} папок',
    'scaffold.done.iconed.one': 'назначена {count} иконка',
    'scaffold.done.iconed.few': 'назначено {count} иконки',
    'scaffold.done.iconed.many': 'назначено {count} иконок',
    'scaffold.done.archived.one': 'заархивирован {count} элемент',
    'scaffold.done.archived.few': 'заархивировано {count} элемента',
    'scaffold.done.archived.many': 'заархивировано {count} элементов',
    'scaffold.done': 'Zenith: {parts}.',
    'scaffold.failed': 'Zenith: не удалось создать структуру хранилища.',

    // ── Уведомления ─────────────────────────────────
    'notice.folderCreated': 'Zenith: создана папка «{path}».',
    'notice.folderFailed': 'Zenith: не удалось создать папку.',
    'notice.bannerUpdated': 'Zenith: баннер обновлён.',
    'notice.dropboxFailed': 'Zenith: не удалось подключиться к Dropbox — {error}',
    'notice.dropboxConnected': 'Zenith: Dropbox подключён.',
    'notice.syncOff': 'Zenith: синхронизация выключена на этом устройстве.',
    'notice.taskUpdateFailed': 'Zenith: не удалось обновить задачу.',
    'notice.taskTitleRequired': 'Zenith: у задачи должно быть название.',
    'notice.taskAdded': 'Zenith: задача добавлена.',
    'notice.taskAddFailed': 'Zenith: не удалось добавить задачу. Проверьте путь к папке задач.',
    'notice.noActiveModules': 'Zenith: нет включённых модулей. Включите хотя бы один в настройках.',
    'notice.defaultModuleInactive':
        'Zenith: модуль по умолчанию «{id}» выключен — открываем «{name}».',

    'checkboxCard.settings': 'Настройки: {name}',

    // ── Инструменты отладки ─────────────────────────
    'settings.about.debug': 'Инструменты отладки',
    'settings.about.debug.desc': 'Все контролы, состояние, реестр модулей и словарь.',
    'debug.title': 'Инструменты отладки',
    'debug.tab.components': 'Компоненты',
    'debug.tab.modals': 'Модалки',
    'debug.tab.inputs': 'Инпуты',
    'debug.tab.state': 'Состояние',
    'debug.tab.modules': 'Модули',
    'debug.tab.strings': 'Строки',
    'debug.tab.code': 'Код',
    'debug.tab.widgets': 'Виджеты',
    'debug.widgets.all': 'Все модули',
    'debug.widgets.board': 'Доска',
    'debug.widgets.phone': 'Телефон',
    'debug.widgets.fit': 'В масштабе',
    'debug.widgets.width': 'Ширина',
    'debug.widgets.height': 'Высота',
    'debug.widgets.preset': 'пресет',
    'debug.widgets.count': 'Виджетов: {widgets} · размеров: {variants}',
    'debug.widgets.none': 'Виджетов нет: все модули, у которых они есть, выключены.',
    'debug.code.switches': 'Переключатели',
    'debug.code.blocks': 'Блоки',
    'debug.code.styled': 'Языки с иконкой · {count}',
    'debug.code.plain': 'Известные без иконки · {count}',
    'debug.copy': 'Копировать',
    'debug.copied': 'Скопировано',
    'debug.filter': 'Фильтр…',
    'debug.refresh': 'Обновить',
    'debug.empty': 'Пусто.',

    'debug.gallery.buttons': 'Кнопки',
    'debug.gallery.toggles': 'Чекбоксы и плитки',
    'debug.gallery.choice': 'Выбор',
    'debug.gallery.numeric': 'Числа',
    'debug.gallery.text': 'Текстовые поля',
    'debug.gallery.rows': 'Строки настроек',
    'debug.gallery.feedback': 'Подсказки и пустые состояния',
    'debug.gallery.menu': 'Строки меню',
    'debug.gallery.badges': 'Бейджи, полосы и карточки',
    'debug.gallery.rich': 'Оценка, диаграммы, вкладки, модалка',
    'debug.gallery.icons': 'Иконки',

    'debug.state.settings': 'Настройки',
    'debug.state.discovered': 'Найденные модули',
    'debug.state.showSecrets': 'Показывать секреты',
    'debug.state.masked':
        'Токены и пароли скрыты. Всё, что скопировано отсюда при показанных секретах, унесёт их с собой.',

    'debug.modules.registry': 'Реестр',
    'debug.modules.problems': 'Проблемы',
    'debug.modules.noProblems': 'Проблем нет.',
    'debug.modules.contributed': 'Добавлено модулями',
    'debug.modules.active': 'включён',
    'debug.modules.loaded': 'загружен',
    'debug.modules.notLoaded': 'не загружен',
    'debug.modules.widgets': 'Виджеты дашборда',
    'debug.modules.navActions': 'Кнопки навигации',
    'debug.modules.iconSources': 'Источники иконок',

    'debug.strings.lookup': 'Найти ключ',
    'debug.strings.notFound': 'Такой ключ никто не определяет.',
    'debug.strings.resolved': 'Отрисуется',
    'debug.strings.fromZenith': 'zenith',
    'debug.strings.core': 'Словарь Zenith',
    'debug.strings.active': 'Текущая локаль',
    'debug.strings.keys.one': '{count} ключ',
    'debug.strings.keys.few': '{count} ключа',
    'debug.strings.keys.many': '{count} ключей',
    'debug.strings.contributed': 'Чанки от модулей',
    'debug.strings.noChunks': 'Ни один модуль не добавил строк.',
    'debug.strings.gaps': 'Ключи без одного из языков',
    'debug.strings.noGaps': 'Все добавленные ключи отвечают на обоих языках.',

    'debug.modals.intro':
        '«Превью» рисует окно прямо здесь, как картинку: в нём ничего нельзя нажать, поэтому ничего и не сработает. «Открыть» показывает настоящее окно, даже если его модуль выключен, — и там каждая кнопка делает то, что на ней написано.',
    'debug.modals.preview': 'Превью',
    'debug.modals.hide': 'Скрыть',
    'debug.modals.open': 'Открыть',
    'debug.modals.core': 'Ядро Zenith',
    'debug.modals.writes': 'меняет данные',
    'debug.modals.sample': 'пример данных',
    'debug.modals.moduleOff': 'модуль выключен',
    'debug.modals.result': 'Ответ {name}: {value}',
    'debug.modals.failed': 'Не открылось: {error}',
    'debug.modals.desc.prompt':
        'Просит одну строку текста: имя пресета раскладки, задачу для проекта, ссылку для вложения.',
    'debug.modals.desc.iconPicker':
        'Все иконки, которые умеет рисовать Zenith. Открывается из иконок папок, проектов, типов контента и трекеров журнала.',
    'debug.modals.desc.imagePicker':
        'Картинки из хранилища, свежие сверху. Открывается из настроек картинки и полей с изображением.',
    'debug.modals.desc.filePicker':
        'Заметки или файлы из хранилища, свежие сверху. Открывается с оборота карточек текста, ссылок и быстрой записи.',
    'debug.modals.desc.scaffold':
        'Создаёт структуру папок хранилища и переносит всё, что лежит в корне, в архив.',
    'debug.modals.desc.quickAddTask':
        'Быстро записывает задачу из палитры команд, не открывая вид задач.',
    'debug.modals.desc.taskEditor':
        'Полный редактор задачи — таким его открывает вид задач для новой задачи.',
    'debug.modals.desc.subtaskEditor': 'Время, таймер, заметки и вложения одной подзадачи.',
    'debug.modals.desc.taskLinkPicker':
        'Выбор задачи или подзадачи для связи — поиск по названиям, родительским шагам, тегам и заметкам.',
    'debug.modals.desc.lightbox':
        'Прикреплённая картинка в полный размер — здесь самая свежая из хранилища.',
    'debug.modals.desc.contentDetail':
        'Одна запись библиотеки: постер, метаданные, оценка, статус и прогресс.',
    'debug.modals.desc.contentForm': 'Добавление записи в библиотеку.',
    'debug.modals.desc.contentImport':
        'Импорт библиотеки, выгруженной из MyAnimeList, Goodreads, Letterboxd или Anixart.',
    'debug.modals.desc.contentSeries': 'Одна серия: сколько пройдено и её части по порядку.',
    'debug.modals.desc.contentSeriesFind': 'Серии, которые есть в библиотеке, но не названы, — до того как их собрать.',
    'debug.modals.desc.projectForm': 'Создание проекта.',
    'debug.modals.desc.prayer':
        'Полный трекер намазов — так его открывают виджет, лаунчер и команда.',
    'debug.modals.desc.syncQuick': 'Синхронизация хранилища: её состояние и запуск по запросу.',
    'debug.modals.desc.mediaPicker': 'Баннер над проводником файлов.',
    'debug.modals.desc.weather': 'Погода целиком — так её открывает клик по карточке.',

    'debug.inputs.intro':
        'Все поля ввода Zenith. Сначала сам набор — в нём нет ни одного нативного контрола, поэтому на любой платформе он выглядит одинаково, — затем он же там, где используется, сгруппированный по окружающим стилям. Подпись называет класс или компонент, а имя после неё — откуда поле взято. Значения здесь принадлежат только этой странице и никуда не уходят — лишь кнопка, которая сама действует в хранилище, вроде «Создать папку», по-прежнему делает то, что на ней написано.',
    'debug.inputs.kit': 'Набор полей',
    'debug.inputs.settings': 'Поля настроек',
    'debug.inputs.dialog': 'Формы в диалогах',
    'debug.inputs.search': 'Поиск и фильтры',
    'debug.inputs.inline': 'Правка на месте',
    'debug.inputs.obsidian': 'Внутри окон Obsidian',

    // ── Поля ввода ──────────────────────────────────
    'fields.date.placeholder': 'Выбрать дату',
    'fields.date.today': 'Сегодня',
    'fields.date.prevMonth': 'Предыдущий месяц',
    'fields.date.nextMonth': 'Следующий месяц',
    'fields.time.pick': 'Выбрать время',
    'fields.time.hours': 'Часы',
    'fields.time.minutes': 'Минуты',
    'fields.color.pick': 'Выбрать цвет',
    'fields.color.hex': 'Код цвета',
    'fields.color.area': 'Насыщенность и яркость',
    'fields.color.hue': 'Оттенок',
    'fields.color.eyedropper': 'Взять цвет с экрана',
    'fields.select.placeholder': 'Выбрать…',

    // ── Что зачитает экранный диктор ────────────────
    'a11y.changeIcon': 'Сменить иконку',
    'a11y.removeIcon': 'Убрать иконку',
    'a11y.close': 'Закрыть',
    'command.open-content': 'Открыть библиотеку',
    'command.open-dashboard': 'Открыть дашборд',
    'command.open-journal': 'Открыть дневник',
    'command.open-media-picker': 'Выбрать картинку баннера',
    'command.open-prayer': 'Открыть намазы',
    'command.open-projects': 'Открыть проекты',
    'command.open-side-panel': 'Открыть боковую панель',
    'command.open-study': 'Открыть расписание',
    'command.open-sync': 'Открыть синхронизацию',
    'command.open-tasks': 'Открыть задачи',
    'command.open-goals': 'Открыть цели',
    'command.open-tasks-calendar': 'Открыть календарь задач',
    'command.open-today-note': 'Открыть заметку дня',
    'command.search': 'Поиск',
    'notice.dropboxDenied': 'Zenith: Dropbox не разрешил доступ этому устройству — {error}',
    'notice.dropboxMismatch': 'Zenith: эта ссылка Dropbox не относится к подключению, начатому здесь. Нажмите «Подключить» ещё раз.',
    'notice.settingsSynced': 'Zenith: настройки синхронизированы.',
    'notice.settingsSyncFailed': 'Zenith: синхронизация не удалась — {error}',
    'icons.picker.title': 'Иконка',
    'icons.picker.search': 'Найти иконку…',
    'icons.picker.builtIn': 'Встроенные',
    'icons.picker.empty': 'Нет иконки с названием «{query}».',
    'icons.picker.more': 'и ещё {count} — их найдёт поиск',
    'icons.menu.setFolder': 'Задать иконку папки',
    'icons.menu.changeFolder': 'Сменить иконку папки',
    'icons.menu.setFile': 'Задать иконку файла',
    'icons.menu.changeFile': 'Сменить иконку файла',
    'icons.menu.remove': 'Убрать иконку',
    'a11y.clearRating': 'Сбросить оценку',
    'a11y.rating': 'Оценка',
    'a11y.ratingValue': '{value} из {max}',
    'common.noData': 'Нет данных',

    // ── Типы контента ───────────────────────────────
    'ctypes.hint': 'Типы задают вкладки библиотеки и набор полей у элементов.',
    'ctypes.typeName': 'Название типа',
    'ctypes.colour': 'Цвет',
    'ctypes.removeType': 'Удалить тип',
    'ctypes.creatorLabel': 'Название поля «автор»',
    'ctypes.progressUnit': 'Единица прогресса',
    'ctypes.shownFields': 'Показывать поля',
    'ctypes.addType': 'Добавить тип',
    'ctypes.newType': 'Новый тип',
    'ctypes.defaultCreator': 'Автор',
    'ctypes.defaultUnit': 'единиц',
    'ctypes.unitExample': 'серий',
    'content.field.year': 'Год',
    'content.field.creator': 'Автор',
    'content.field.genres': 'Жанры',
    'content.field.rating': 'Оценка',
    'content.field.progress': 'Прогресс',
    'content.field.tags': 'Теги',
    'content.field.description': 'Описание',
    'journal.templatePlaceholder': 'например 40 Resources/Templates/Daily.md',

    // Settings — vault
    'settings.scaffold': 'Структура хранилища',
    'settings.scaffold.desc':
        'Создать стандартную структуру папок. Существующие файлы в корне сначала переносятся в архив.',
    'settings.scaffold.button': 'Создать структуру…',
    'settings.folderIcons': 'Иконки папок и файлов',
    'settings.folderIcons.desc':
        'Кликните правой кнопкой по файлу или папке в проводнике, чтобы задать иконку. Назначенные иконки перечислены здесь.',
    'settings.folderIcons.empty':
        'Иконки ещё не назначены. Кликните правой кнопкой по файлу или папке.',
    'settings.iconPacks': 'Паки иконок',
    'settings.iconPacks.desc':
        'Положите папку с .svg в папку «icons» внутри плагина — иконки появятся во всех выборах иконки. Добавьте pack.json с полем «name», чтобы дать паку название. Модули тоже могут привозить свои иконки.',
    'settings.iconPacks.empty': 'Паки иконок не установлены.',
    'settings.iconPacks.reload': 'Перечитать паки иконок',
    'settings.iconPacks.reload.desc': 'Подхватить иконки, добавленные после запуска Obsidian.',
    'settings.iconPacks.icons.one': '{count} иконка',
    'settings.iconPacks.icons.few': '{count} иконки',
    'settings.iconPacks.icons.many': '{count} иконок',

    // Settings — about
    'settings.about': 'О плагине',
    'settings.about.desc': 'Версия, автор и сведения о плагине',
    'settings.about.author': 'Автор',
    'settings.about.version': 'Версия',
    'update.available': 'Вышел Zenith {version}',
    'update.open': 'Обновить',
    'settings.about.minApp': 'Мин. Obsidian',
    'settings.about.modules': 'Встроенные модули',
    'settings.about.note':
        'Все ваши данные хранятся как обычный Markdown в хранилище — Zenith не использует скрытую базу данных.',

    // ── Общее ───────────────────────────────────────
    'common.items.one': '{count} элемент',
    'common.items.few': '{count} элемента',
    'common.items.many': '{count} элементов',
    'common.itemsNoun.one': 'элемент',
    'common.itemsNoun.few': 'элемента',
    'common.itemsNoun.many': 'элементов',
    'common.cancel': 'Отмена',
    'common.save': 'Сохранить',
    'common.create': 'Создать',
    'common.delete': 'Удалить',
    'common.edit': 'Изменить',
    'common.close': 'Закрыть',
    'common.refresh': 'Обновить',
    'common.search': 'Поиск',
    'common.clear': 'Очистить',
    'common.clearFilters': 'Сбросить фильтры',
    'common.statistics': 'Статистика',
    'common.add': 'Добавить',
    'common.remove': 'Убрать',
    'common.openNote': 'Открыть заметку',
    'common.openInFile': 'Открыть в файле',
    'common.tryAgain': 'Повторить',
    'common.all': 'Все',
    'common.none': 'Нет',
    'common.of': 'из',
    'common.more': 'ещё {count}',
    'common.showMore': 'Показать полностью',
    'common.showLess': 'Свернуть',

    // ── Статусы ─────────────────────────────────────
    'status.menu': 'Статус',
    'status.todo': 'К выполнению',
    'status.inProgress': 'В работе',
    'status.done': 'Готово',
    'status.cancelled': 'Отменено',

    // ── Приоритет ───────────────────────────────────
    'priority.none': 'Без приоритета',
    'priority.low': 'Низкий',
    'priority.medium': 'Средний',
    'priority.high': 'Высокий',
    'priority.urgent': 'Срочный',

    // ── Даты ────────────────────────────────────────
    'date.today': 'Сегодня',
    'date.tomorrow': 'Завтра',
    'date.yesterday': 'Вчера',
    'date.inDays': 'Через {count} дн.',
    'date.daysAgo': '{count} дн. назад',

    // Обратный отсчёт до дедлайна. Намеренно короткий — строка плотная,
    // а сокращения единиц не склоняются, так что формы множественного не нужны.
    'date.left.days': '{count} д',
    'date.left.hours': '{count} ч',
    'date.left.minutes': '{count} мин',
    'date.left.overdue': '−{count} д',
    'date.due.in': 'Дедлайн {date}',
    'date.due.today': 'Дедлайн сегодня, {date}',
    'date.due.overdue': 'Дедлайн был {date} — просрочено',

    // ── Погода ──────────────────────────────────────
    'weather.now': 'Сейчас',
    'weather.today': 'Сегодня',
    'weather.loading': 'Загружаем погоду…',
    'weather.unavailable': 'Погода недоступна',
    'weather.retry': 'Повторить',
    'weather.refresh': 'Обновить погоду',
    'weather.openDetails': 'Открыть подробности',
    'weather.detailsTitle': 'Подробно о погоде',
    'weather.noData': 'Нет данных за этот период.',
    'weather.forecastDays': 'Прогноз на {count} дн.',
    'weather.rainChance': 'осадки {pct}%',
    'weather.spark.aria': 'Ближайшие {hours} ч: от {low}° до {high}°',
    'weather.code.clear': 'Ясно',
    'weather.code.mainlyClear': 'Малооблачно',
    'weather.code.partlyCloudy': 'Переменная облачность',
    'weather.code.overcast': 'Пасмурно',
    'weather.code.fog': 'Туман',
    'weather.code.drizzle': 'Морось',
    'weather.code.rain': 'Дождь',
    'weather.code.snow': 'Снег',
    'weather.code.showers': 'Ливень',
    'weather.code.snowShowers': 'Снегопад',
    'weather.code.thunderstorm': 'Гроза',
    'weather.code.unknown': 'Погода',
    'weather.sunrise': 'Восход',
    'weather.sunset': 'Закат',
    'common.hourShort': ' ч',
    'common.minShort': ' мин',

    'weather.tab.now': 'Сейчас',
    'weather.tab.hourly': 'По часам',
    'weather.tab.daily': 'По дням',
    'weather.tab.sun': 'Солнце',
    'weather.tab.air': 'Воздух',

    'weather.feelsLike': 'Ощущается',
    'weather.humidity': 'Влажность',
    'weather.dewPoint': 'Точка росы',
    'weather.wind': 'Ветер',
    'weather.gusts': 'порывы',
    'weather.pressure': 'Давление',
    'weather.pressure.rising': 'Растёт в ближайшие часы',
    'weather.pressure.steady': 'Без изменений в ближайшие часы',
    'weather.pressure.falling': 'Падает в ближайшие часы',
    'weather.cloudCover': 'Облачность',
    'weather.visibility': 'Видимость',
    'weather.precipNow': 'Осадки',
    'weather.uv': 'УФ',
    'weather.uv.low': 'Низкий',
    'weather.uv.moderate': 'Умеренный',
    'weather.uv.high': 'Высокий',
    'weather.uv.veryHigh': 'Очень высокий',
    'weather.uv.extreme': 'Экстремальный',

    'weather.sunPath': 'Путь солнца за сегодня',
    'weather.untilSunset': 'до заката {time}',
    'weather.untilSunrise': 'до восхода {time}',
    'weather.dayLength': 'Длина дня',
    'weather.sunshine': 'Солнце',
    'weather.sunshineOf': '{pct}% светового дня',
    'weather.solarNoon': 'Полдень',
    'weather.tomorrow': 'Завтра',
    'weather.dayLonger': 'длиннее',
    'weather.dayShorter': 'короче',
    'weather.daySame': 'как сегодня',
    'weather.moon.new': 'Новолуние',
    'weather.moon.waxingCrescent': 'Растущий серп',
    'weather.moon.firstQuarter': 'Первая четверть',
    'weather.moon.waxingGibbous': 'Растущая луна',
    'weather.moon.full': 'Полнолуние',
    'weather.moon.waningGibbous': 'Убывающая луна',
    'weather.moon.lastQuarter': 'Последняя четверть',
    'weather.moon.waningCrescent': 'Убывающий серп',
    'weather.moon.illuminated': 'освещено {pct}%',
    'weather.moon.age': '{days}-й день лунного месяца',
    'weather.moon.lunation': 'Лунный месяц',
    'weather.moon.untilFull': 'До полнолуния',
    'weather.moon.untilNew': 'До новолуния',
    'weather.moon.today': 'сегодня',
    'weather.moon.days.one': '{count} день',
    'weather.moon.days.few': '{count} дня',
    'weather.moon.days.many': '{count} дней',
    'weather.moon.note':
        'Фаза считается локально. Восход и заход луны не показаны: провайдер не даёт ' +
        'лунных времён, а из одной фазы их вывести нельзя.',

    'weather.aqi.european': 'Европейский AQI',
    'weather.aqi.us': 'AQI США',
    'weather.aqi.good': 'Хорошо',
    'weather.aqi.fair': 'Нормально',
    'weather.aqi.moderate': 'Умеренно',
    'weather.aqi.poor': 'Плохо',
    'weather.aqi.veryPoor': 'Очень плохо',
    'weather.aqi.extreme': 'Крайне плохо',
    'weather.air.none': 'Качество воздуха ещё не загрузилось.',
    'weather.air.noCoverage': 'Для этого места нет данных о качестве воздуха.',
    'weather.air.source': 'Качество воздуха и пыльца — модель CAMS через Open-Meteo.',
    'weather.pollen': 'Пыльца',
    'weather.pollen.alder': 'Ольха',
    'weather.pollen.birch': 'Берёза',
    'weather.pollen.grass': 'Злаки',
    'weather.pollen.mugwort': 'Полынь',
    'weather.pollen.olive': 'Олива',
    'weather.pollen.ragweed': 'Амброзия',

    // ── Дашборд ─────────────────────────────────────
    'dashboard.editLayout': 'Настроить раскладку',
    'dashboard.doneEditing': 'Готово',
    'dashboard.empty': 'На дашборде нет виджетов. Нажмите «Настроить раскладку», чтобы добавить.',
    'dashboard.noWidgets': 'Ни один виджет не включён. Активируйте модули в настройках Zenith.',
    'dashboard.grid': 'Сетка',
    'dashboard.goodNight': 'Доброй ночи',
    'dashboard.goodMorning': 'Доброе утро',
    'dashboard.goodAfternoon': 'Добрый день',
    'dashboard.goodEvening': 'Добрый вечер',
    'dashboard.presets': 'Лайауты',
    'dashboard.presets.save': 'Сохранить текущий',
    'dashboard.presets.saveAs': 'Сохранить лайаут',
    'dashboard.presets.saveHint': 'Запомнить эту раскладку вместе с настройками сетки',
    'dashboard.presets.defaultName': 'Мой лайаут',
    'dashboard.presets.namePlaceholder': 'Название лайаута',
    'dashboard.presets.empty': 'Сохранённых лайаутов пока нет',
    'dashboard.presets.applyHint': 'Переключиться на «{name}»',
    'dashboard.presets.rename': 'Переименовать',
    'dashboard.presets.delete': 'Удалить',
    'dashboard.presets.update': 'Перезаписать текущей раскладкой',
    'dashboard.presets.updateNamed': 'Обновить «{name}»',
    'dashboard.presets.modified': 'Изменён после сохранения',
    'dashboard.presets.full': 'Достигнут предел в {count} лайаутов',
    'dashboard.grid.columns': 'Колонки',
    'dashboard.grid.rowHeight': 'Высота ряда',
    'dashboard.grid.gap': 'Отступ',
    'dashboard.grid.canvas': 'Полотно',
    'dashboard.grid.full': 'Всё',
    'dashboard.grid.reset': 'Сбросить',
    'dashboard.grid.resetHint': 'Вернуть сетку по умолчанию',
    'dashboard.grid.columnsHint': 'На сколько колонок делится сетка',
    'dashboard.grid.stackedHint': 'Панель слишком узкая для сетки — виджеты идут в одну колонку',
    'dashboard.grid.rowHeightHint': 'Высота одного ряда — размер любого виджета кратен ей',
    'dashboard.grid.gapHint': 'Расстояние между карточками',
    'dashboard.grid.canvasHint':
        'Насколько широким может стать дашборд — «Всё» растягивает до краёв панели',
    'dashboard.widgets': 'Виджеты',
    'dashboard.widgets.available': 'доступно: {count}',
    'dashboard.widgets.allAdded': 'все добавлены',
    'dashboard.widgets.searchPlaceholder': 'Поиск виджетов…',
    'dashboard.widgets.noneRegistered': 'Ни одного виджета не зарегистрировано.',
    'dashboard.widgets.enableModules': 'Включите модули в настройках Zenith, чтобы они появились.',
    'dashboard.widgets.noMatch': 'Ничего не найдено по запросу «{query}».',
    'dashboard.widgets.startsAt': 'Размер по умолчанию: {size}',
    'dashboard.widget.narrower': 'Уже',
    'dashboard.widget.wider': 'Шире',
    'dashboard.widget.widthHint': 'Ширина в колонках',
    'dashboard.widget.shorter': 'Ниже',
    'dashboard.widget.taller': 'Выше',
    'dashboard.widget.heightHint': 'Высота в рядах',
    'dashboard.widget.removeFromDashboard': 'Убрать с дашборда',
    'dashboard.widget.arrangeHint': '{name} — двигайте стрелками',
    'dashboard.widget.settings': 'Настройки: {name}',
    'dashboard.widget.settingsDone': 'Вернуться к виджету',
    'dashboard.widget.preset': 'Размер',
    'dashboard.widget.width': 'Ширина',
    'dashboard.widget.height': 'Высота',
    'dashboard.widget.rows.one': '{count} ряд',
    'dashboard.widget.rows.few': '{count} ряда',
    'dashboard.widget.rows.many': '{count} рядов',

    // Навигация
    'nav.dashboard': 'Дашборд',
    'nav.dashboard.desc': 'Все виджеты на одном экране',
    'nav.tasks': 'Задачи',
    'nav.tasks.desc': 'Всё, что нужно сделать',
    'nav.calendar': 'Календарь',
    'nav.calendar.desc': 'Задачи по месяцам, неделям, дням и спискам',
    'widget.content': 'Библиотека',
    'widget.clock': 'Часы',
    'widget.nav': 'Навигация',
    'widget.picture': 'Картинка',
    'widget.prayer': 'Намаз',
    'widget.tasks': 'Задачи',
    'widget.goals': 'Цели',
    'widget.goals.desc': 'Каждая цель: насколько продвинулась, что дальше, часы недели.',
    'widget.projects': 'Проекты',
    'widget.week': 'Неделя',
    'widget.weather': 'Погода',
    'widget.checkin': 'Отметка дня',
    'widget.today': 'Сегодня',
    'widget.today.desc': 'Трекеры, строка для записи и вход в ритуал.',
    'today.placeholder.note': 'Записать заметку…',
    'today.placeholder.highlight': 'Что было главным…',
    'today.placeholder.task': 'Записать задачу…',
    'today.kind.note': 'Заметка',
    'today.kind.highlight': 'Главное',
    'today.kind.task': 'Задача',
    'today.into': 'Куда записать',
    'today.records.one': '{count} запись',
    'today.records.few': '{count} записи',
    'today.records.many': '{count} записей',
    'today.failed': 'Не получилось записать.',
    'widget.journalStats': 'Дневник',
    'nav.projects': 'Проекты',
    'nav.projects.desc': 'Прогресс, задачи и дедлайны',
    'nav.content': 'Контент',
    'nav.content.desc': 'Книги, фильмы, игры и сериалы',
    'nav.journal': 'Дневник',
    'nav.journal.desc': 'Год день за днём',
    'nav.today': 'Заметка дня',
    'nav.today.desc': 'Сразу в сегодняшнюю заметку — создастся, если её нет',
    'nav.sync': 'Синхронизация',
    'nav.sync.desc': 'Устройства, столкновения и история',
    'nav.media': 'Выбор изображения',
    'nav.media.desc': 'Баннер над деревом файлов',
    'nav.alreadyOpen': 'уже открыто',
    'nav.empty': 'Переходить пока некуда.',
    'nav.emptyHint': 'Включите модули в настройках Zenith, и здесь появятся кнопки.',
    'nav.prayer': 'Намаз',
    'nav.prayer.desc': 'Времена на сегодня и что совершено',

    // ── Намаз ──
    'prayer.fajr': 'Фаджр',
    'prayer.dhuhr': 'Зухр',
    'prayer.asr': 'Аср',
    'prayer.maghrib': 'Магриб',
    'prayer.isha': 'Иша',
    'prayer.sunrise': 'Восход',
    'prayer.sunset': 'Закат',
    'prayer.midnight': 'Полночь',
    'prayer.lastThird': 'Последняя треть',
    'prayer.extra.witr': 'Витр',
    'prayer.extra.tahajjud': 'Тахаджуд',
    'prayer.extra.duha': 'Духа',

    'prayer.status.ontime': 'Вовремя',
    'prayer.status.late': 'Позже',
    'prayer.status.missed': 'Пропущен',
    'prayer.status.clear': 'Не отмечено',
    'prayer.status.none': 'Пока не отмечено',

    'prayer.source.api': 'Календарь',
    'prayer.source.local': 'Расчёт',
    'prayer.midnight.toFajr': 'От заката до фаджра',
    'prayer.midnight.toSunrise': 'От заката до восхода',
    'prayer.api.refreshed': 'Времена намаза обновлены.',
    'prayer.api.unreachable': 'Сервис времён недоступен — показан локальный расчёт.',
    'prayer.api.fallback': 'Посчитано на устройстве: сервис времён недоступен.',
    'prayer.madhab.standard': 'Обычный',
    'prayer.madhab.hanafi': 'Ханафи',
    'prayer.highLat.none': 'Не заменять',
    'prayer.highLat.middleOfNight': 'Середина ночи',
    'prayer.highLat.seventhOfNight': 'Седьмая часть ночи',
    'prayer.highLat.angleBased': 'По углу',

    'prayer.method.russia': 'Россия — ДУМ (16°/15°)',
    'prayer.method.mwl': 'Всемирная мусульманская лига (18°/17°)',
    'prayer.method.isna': 'Северная Америка, ISNA (15°/15°)',
    'prayer.method.egypt': 'Египетское управление (19,5°/17,5°)',
    'prayer.method.makkah': 'Умм аль-Кура, Мекка (18,5°/90 мин)',
    'prayer.method.karachi': 'Карачи (18°/18°)',
    'prayer.method.dubai': 'Дубай (18,2°/18,2°)',
    'prayer.method.kuwait': 'Кувейт (18°/17,5°)',
    'prayer.method.qatar': 'Катар (18°/90 мин)',
    'prayer.method.singapore': 'Сингапур (20°/18°)',
    'prayer.method.turkey': 'Турция, Диянет (18°/17°)',
    'prayer.method.tehran': 'Тегеран (17,7°/14°)',
    'prayer.method.jafari': 'Джафаритский (16°/14°)',
    'prayer.method.custom': 'Свои углы',

    'prayer.next': 'Следующий',
    'prayer.in': 'через {time}',
    'prayer.today': 'Сегодня',
    'prayer.tomorrow': 'завтра',
    'prayer.prevDay': 'Предыдущий день',
    'prayer.nextDay': 'Следующий день',
    'prayer.pickDay': 'Клик по дню открывает его выше',
    'prayer.openFull': 'Открыть полный трекер',
    'prayer.mark': 'Отметить',
    'prayer.doneMarked': '{done} из {total} отмечено',
    'prayer.band': 'Лента дня',
    'prayer.times': 'Времена',
    'prayer.week': 'Последние семь дней',
    'prayer.extrasTitle': 'Дополнительные',
    'prayer.absent': 'нет времени',
    'prayer.sunriseEnds': 'конец времени фаджра',
    'prayer.midnightNote': 'середина ночи',
    'prayer.lastThirdNote': 'начало тахаджуда',
    'prayer.performedOf': 'совершено из {total}',
    'prayer.streak': 'Подряд',
    'prayer.streakDays.one': '{count} день',
    'prayer.streakDays.few': '{count} дня',
    'prayer.streakDays.many': '{count} дней',
    'prayer.done': '{done} из {total}',
    'prayer.notEntered': 'Время ещё не наступило',
    'prayer.markHint': 'Клик — отметить · правый клик — выбрать',
    'prayer.noPlace': 'Укажите, где вы',
    'prayer.noPlaceHint':
        'Для расчёта нужны координаты. Выберите город в настройках или дайте определить устройству.',
    'prayer.useDevice': 'Определить по устройству',
    'prayer.locating': 'Спрашиваем устройство…',
    'prayer.denied': 'Устройство не ответило. Выберите город в настройках.',
    'prayer.noTimes': 'Сегодня здесь фаджр и иша не наступают.',
    'prayer.noTimesHint': 'Выберите в настройках правило для высоких широт.',
    'prayer.openNote': 'Заметка дня',
    'prayer.openDayNote': 'Открыть заметку этого дня',
    'prayer.method': 'Метод',
    'prayer.stats.window': 'За {count} дней',
    'prayer.stats.punctuality': 'Вовремя',
    'prayer.stats.late': 'Позже',
    'prayer.stats.missed': 'Пропущено',
    'prayer.stats.complete': 'Полных дней',
    'prayer.stats.best': 'лучший ряд полных дней',
    'prayer.notice.soon': '{prayer} через {count} мин — {time}',
    'prayer.notice.now': 'Время намаза: {prayer} — {time}',

    'hijri.month.1': 'Мухаррам',
    'hijri.month.2': 'Сафар',
    'hijri.month.3': 'Раби аль-авваль',
    'hijri.month.4': 'Раби ас-сани',
    'hijri.month.5': 'Джумада аль-уля',
    'hijri.month.6': 'Джумада аль-ахира',
    'hijri.month.7': 'Раджаб',
    'hijri.month.8': 'Шаабан',
    'hijri.month.9': 'Рамадан',
    'hijri.month.10': 'Шавваль',
    'hijri.month.11': 'Зуль-каада',
    'hijri.month.12': 'Зуль-хиджа',

    // ── Связки виджетов ─────────────────────────────
    'dashboard.bundle.role': 'Связка виджетов',
    'dashboard.bundle.count.one': 'Связка · {count}',
    'dashboard.bundle.count.few': 'Связка · {count}',
    'dashboard.bundle.count.many': 'Связка · {count}',
    'dashboard.bundle.extract': 'Вынуть виджет в свою ячейку',
    'dashboard.bundle.moveUp': 'Сдвинуть раньше в связке',
    'dashboard.bundle.moveDown': 'Сдвинуть позже в связке',
    'dashboard.bundle.name': 'Имя связки',
    'dashboard.bundle.namePlaceholder': 'имя (необязательно)',
    'dashboard.bundle.mergeHint': 'Объединить в связку',
    'dashboard.bundle.dissolved': 'Zenith: связка распущена — остался один виджет.',

    // ── Задачи ──────────────────────────────────────
    'tasks.title': 'Задачи',
    'tasks.addTask': 'Добавить задачу',
    'tasks.quickAdd.title': 'Быстрая задача',
    'tasks.quickAdd.tagsPlaceholder': 'работа, срочно',
    'tasks.openTasks': 'Открыть задачи',
    'tasks.openCalendar': 'Открыть календарь задач',
    'tasks.searchPlaceholder': 'Поиск задач…',
    'tasks.loading': 'Загрузка задач…',
    'tasks.group.overdue': 'Просрочено',
    'tasks.group.today': 'Сегодня',
    'tasks.group.later': 'Позже',
    'tasks.group.done': 'Готово',
    'tasks.group.cancelled': 'Отменено',
    'tasks.drop.today': 'Отпустите, чтобы запланировать на сегодня',
    'tasks.drop.nodate': 'Отпустите, чтобы снять срок',
    'tasks.drop.done': 'Отпустите, чтобы завершить',
    'tasks.drop.cancelled': 'Отпустите, чтобы отменить',
    'tasks.drop.moveTo': 'Перенести в «{name}»',
    'tasks.drop.here': 'Отпустите здесь',
    'tasks.reorder': 'Переместить: {name}',
    'tasks.reorderHint': 'Перетащите (или наведите фокус и жмите ↑/↓)',
    'tasks.reorderUnavailable': 'Переключите сортировку на «Вручную», чтобы менять порядок',
    'tasks.subtask.add': 'Добавить подзадачу',
    'tasks.subtask.placeholder': 'Подзадача…',
    'tasks.filter.sort': 'Сортировка',
    'tasks.sort.manual': 'Вручную (перетаскивание)',
    'tasks.sort.created': 'По созданию',
    'tasks.sort.dueDate': 'По сроку',
    'tasks.sort.priority': 'По приоритету',
    'tasks.group.smart': 'Умная',
    'tasks.group.file': 'По файлам',
    'tasks.group.none': 'Без группировки',
    'tasks.editor.newTask': 'Новая задача',
    'tasks.editor.editTask': 'Изменить задачу',
    'tasks.editor.description': 'Описание',
    'tasks.editor.descriptionPlaceholder': 'Что нужно сделать?',
    'tasks.editor.status': 'Статус',
    'tasks.editor.priority': 'Приоритет',
    'tasks.editor.project.none': 'Без проекта',
    'tasks.editor.tags': 'Теги',
    'tasks.editor.tagPlaceholder': 'Добавить тег…',
    'tasks.editor.due': 'Срок',
    'tasks.editor.start': 'Начало',
    'tasks.editor.scheduled': 'Запланировано',
    'tasks.editor.recurrence': 'Повтор',
    'tasks.editor.recurrencePlaceholder': 'daily, weekly, monthly, every 3 days…',
    'tasks.editor.recurrenceUnread':
        'Zenith не понимает это правило, и при выполнении здесь задача не повторится.',
    'tasks.recurrence.unread':
        'Выполнено. Правило повтора «{rule}» Zenith не понимает, поэтому следующее повторение не добавлено.',
    'tasks.editor.notes': 'Описание',
    'tasks.editor.editSubtask': 'Правка подзадачи',
    'tasks.image.openLink': 'Открыть ссылку',
    'tasks.image.openInVault': 'Открыть в хранилище',
    'tasks.editor.notesPlaceholder': 'Что стоит помнить об этой задаче…',
    'tasks.editor.dueTime': 'Во сколько',
    'tasks.editor.dueTimeHint': 'Сначала выберите дату',
    'tasks.editor.dueEndTime': 'До',
    'tasks.editor.dueEndTimeHint': 'Сначала укажите начало',
    'tasks.editor.timer': 'Таймер',
    'tasks.editor.timerPlaceholder': '25m, 1h30m',
    'tasks.editor.attachments': 'Вложения',
    'tasks.attach.kind.image': 'Картинка',
    'tasks.attach.kind.note': 'Заметка',
    'tasks.attach.kind.task': 'Задача',
    'tasks.attach.kind.link': 'Ссылка',
    'tasks.attach.add.image': 'Прикрепить картинку',
    'tasks.attach.add.note': 'Прикрепить заметку',
    'tasks.attach.add.task': 'Связать с задачей',
    'tasks.attach.add.link': 'Прикрепить ссылку',
    'tasks.attach.placeholder.image': 'Путь в хранилище или https://…',
    'tasks.attach.placeholder.note': 'Название или путь заметки',
    'tasks.attach.placeholder.task': 'Заметка#Заголовок задачи',
    'tasks.attach.placeholder.link': 'https://…',
    'tasks.linkPicker.search': 'Найти задачу, подзадачу, #тег или заметку…',
    'tasks.linkPicker.titleFor': 'Связать «{name}» с задачей',
    'tasks.linkPicker.filterLabel': 'Фильтр задач',
    'tasks.linkPicker.active': 'Активные',
    'tasks.linkPicker.all': 'Все',
    'tasks.linkPicker.none': 'Подходящих задач и подзадач нет.',
    'tasks.linkPicker.showClosed': 'Показать завершённые ({count})',
    'tasks.linkPicker.manual': 'Связать «{target}» как написано',
    'tasks.linkPicker.keys': '↑↓ выбор · Enter связать · Esc закрыть',
    'tasks.spent': 'потрачено {time}',
    'tasks.timer.start': 'Запустить таймер',
    'tasks.timer.stop': 'Остановить таймер',
    'tasks.timer.running': 'Идёт — осталось {time}',
    'tasks.timer.over': 'Просрочено на {time}',
    'tasks.timer.done': '{name} — время вышло',
    'tasks.editor.subtasks': 'Подзадачи',
    'tasks.editor.saving': 'Сохранение…',
    'tasks.editor.creating': 'Создание…',
    'tasks.error.update': 'Zenith: не удалось обновить задачу в файле.',
    'tasks.error.moveIntoGoal': 'Задача становится частью цели из самой цели — откройте цель и добавьте её шагом.',
    'tasks.timer.lost': 'Zenith: задачи «{title}» больше нет на прежнем месте — {minutes} мин не записаны.',
    'tasks.error.save': 'Zenith: не удалось сохранить изменение.',
    'tasks.error.delete': 'Zenith: не удалось удалить задачу.',
    'tasks.delete.withSubtasks.one': 'Удалить «{name}» и {count} подзадачу под ней? Отменить это нельзя.',
    'tasks.delete.withSubtasks.few': 'Удалить «{name}» и {count} подзадачи под ней? Отменить это нельзя.',
    'tasks.delete.withSubtasks.many': 'Удалить «{name}» и {count} подзадач под ней? Отменить это нельзя.',
    'tasks.error.move': 'Zenith: не удалось переместить задачу.',
    'tasks.error.moveSubtask': 'Zenith: сюда подзадачу перенести нельзя.',
    'tasks.error.titleRequired': 'Zenith: нужно описание задачи.',

    // ── Контент ─────────────────────────────────────
    'content.title': 'Библиотека',
    'content.addItem': 'Добавить',
    'content.galleryView': 'Галерея',
    'content.searchPlaceholder': 'Поиск по названию, автору, тегу или жанру…',
    'content.allStatuses': 'Все статусы',
    'content.filterByType': 'Тип',
    'content.sortBy': 'Сортировка: {name}',
    'content.sort.title': 'Название',
    'content.sort.added': 'Недавно добавленные',
    'content.sort.updated': 'Недавно изменённые',
    'content.sort.rating': 'Рейтинг',
    'content.sort.year': 'Год',
    'content.sort.progress': 'Прогресс',
    'content.sort.status': 'Статус',
    'content.sortAscending': 'По возрастанию',
    'content.sortDescending': 'По убыванию',
    'content.continue': 'Продолжить',
    'content.library': 'Библиотека',
    'content.summary.inProgress': 'в процессе: {count}',
    'content.summary.completed': 'завершено: {count}',
    'content.shown': '{shown} из {total}',
    'content.empty': 'В библиотеке пока пусто.',
    'content.emptyHint': 'Нажмите «Добавить», чтобы найти и добавить запись.',
    'content.noMatch': 'Под эти фильтры ничего не подходит.',
    'content.allClear': 'Это всё — в библиотеке больше ничего нет.',
    'content.form.newItem': 'Новая запись',
    'content.form.titleLabel': 'Название',
    'content.form.cover': 'Обложка (ссылка или путь в хранилище)',
    'content.form.coverPlaceholder': 'https://… или covers/poster.jpg',
    'content.form.coverBroken': 'Не грузится',
    'content.form.coverPick': 'Из хранилища',
    'content.form.status': 'Статус',
    'content.form.year': 'Год',
    'content.form.rating': 'Рейтинг',
    'content.form.progress': 'Прогресс',
    'content.form.genres': 'Жанры',
    'content.form.genresPlaceholder': 'боевик, драма (через запятую)',
    'content.form.tags': 'Теги',
    'content.form.tagsPlaceholder': 'любимое, перечитать (через запятую)',
    'content.form.description': 'Описание',
    'content.form.descriptionPlaceholder': 'Синопсис или свои заметки — станет телом заметки.',
    'content.form.adding': 'Добавление…',
    'content.progress.less': 'На один меньше ({unit})',
    'content.progress.more': 'На один больше ({unit})',
    'content.progress.finished': 'Завершить',
    'content.progress.edit': 'Прогресс — {title}',
    'content.progress.done': 'пройдено ({unit})',
    'content.progress.total': 'всего ({unit})',
    'content.detail.delete': 'Удалить запись',
    'content.detail.deleteConfirm': 'Удалить «{title}»? Заметка отправится в корзину хранилища.',
    'content.detail.openDetails': 'Открыть карточку',
    'content.detail.started': 'Начато {date}',
    'content.detail.finished': 'Завершено {date}',
    'content.detail.tookDays.one': 'заняло {count} день',
    'content.detail.tookDays.few': 'заняло {count} дня',
    'content.detail.tookDays.many': 'заняло {count} дней',
    'content.filterByGenre': 'Показать всё в жанре «{genre}»',
    'content.card.plusOne': '+1 {unit}',
    'content.card.minusOne': '−1 {unit}',
    'content.bulk.select': 'Выбрать несколько',
    'content.bulk.selected.one': 'выбран {count}',
    'content.bulk.selected.few': 'выбрано {count}',
    'content.bulk.selected.many': 'выбрано {count}',
    'content.bulk.all': 'Выбрать все',
    'content.bulk.none': 'Снять выделение',
    'content.bulk.setStatus': 'Сменить статус…',
    'content.bulk.deleteConfirm.one': 'Удалить {count} элемент? Заметки уйдут в корзину хранилища.',
    'content.bulk.deleteConfirm.few':
        'Удалить {count} элемента? Заметки уйдут в корзину хранилища.',
    'content.bulk.deleteConfirm.many':
        'Удалить {count} элементов? Заметки уйдут в корзину хранилища.',
    'content.form.duplicateExact': 'Уже есть в библиотеке:',
    'content.form.duplicateSimilar': 'Похожее уже есть:',
    'content.import.title': 'Импорт библиотеки',
    'content.import.intro':
        'Перенесите список из MyAnimeList (XML), Goodreads, Letterboxd или Anixart (CSV). Выгрузите файл в сервисе и выберите его здесь. Более новая выгрузка потом обновит статусы, а не добавит всё заново.',
    'content.import.choose': 'Выбрать файл выгрузки…',
    'content.import.unrecognised':
        'Это не похоже на выгрузку MyAnimeList, Goodreads, Letterboxd или Anixart.',
    'content.import.unreadable': 'Не удалось прочитать файл.',
    'content.import.found.one': '{count} запись',
    'content.import.found.few': '{count} записи',
    'content.import.found.many': '{count} записей',
    'content.import.skippedRows.one': '{count} строка без названия',
    'content.import.skippedRows.few': '{count} строки без названия',
    'content.import.skippedRows.many': '{count} строк без названия',
    'content.import.skipExisting': 'Пропустить то, что уже есть в библиотеке',
    'content.import.action.one': 'Импортировать {count} элемент',
    'content.import.action.few': 'Импортировать {count} элемента',
    'content.import.action.many': 'Импортировать {count} элементов',
    'content.import.working': 'Импорт {done} / {total}…',
    'content.import.done.one': 'Импортирован {count} элемент',
    'content.import.done.few': 'Импортировано {count} элемента',
    'content.import.done.many': 'Импортировано {count} элементов',
    'content.import.partial': 'Импортировано {created} из {total} — остальное в консоли.',
    'content.import.coversNote':
        'Обложек и описаний в этих выгрузках нет, и в сети ничего не ищется. Обложку можно добавить элементу в любой момент.',
    'content.rating.clear': 'Сбросить оценку',
    'content.rating.set': 'Поставить оценку {value}',
    'content.error.create': 'Zenith: не удалось создать запись. Проверьте путь к папке контента.',
    'content.error.rating': 'Zenith: не удалось сохранить оценку.',
    'content.error.status': 'Zenith: не удалось сохранить статус.',
    'content.error.progress': 'Zenith: не удалось сохранить прогресс.',
    'content.error.delete': 'Zenith: не удалось удалить запись.',
    'content.added': 'Zenith: запись добавлена.',
    'content.stats.avgRating': 'Средняя оценка',
    'content.stats.stalled': 'Заброшено',
    'content.stats.stalledHint': 'В процессе, но больше месяца никто не трогал.',
    'content.stats.daysIdle.one': '{count} день',
    'content.stats.daysIdle.few': '{count} дня',
    'content.stats.daysIdle.many': '{count} дней',
    'content.stats.topGenres': 'Частые жанры',
    'content.stats.byStatus': 'По статусу',
    'content.stats.byType': 'По типу',
    'content.widget.noContent': 'Пока ничего не отслеживается',
    'content.widget.openLibrary': 'Открыть библиотеку',
    'content.widget.upNext': 'Что дальше',
    'content.widget.bump': 'Добавить один ({unit}) — {title}',
    'content.widget.stalled': 'без движения: {count}',

    'tasks.widget.noTasks': 'Задач нет',
    'tasks.widget.noActive': 'Активных задач нет',
    'tasks.widget.allTasks': 'Все задачи →',
    'tasks.widget.allShort': 'Все →',
    'tasks.widget.moreN': '+{count} ещё →',
    'tasks.widget.moreInList': '+{count} в списке →',
    'tasks.widget.group.today': 'Сегодня',
    'tasks.widget.group.doing': 'В работе',
    'tasks.widget.group.next': 'Дальше',
    'tasks.stats.range': 'Период',
    'tasks.stats.byStatus': 'По статусу',
    'tasks.stats.byTag': 'По тегам',
    'tasks.stats.activity': 'Активность (за год)',
    'settings.contentTypes': 'Типы контента',
    'clock.prevMonth': 'Предыдущий месяц',
    'clock.nextMonth': 'Следующий месяц',
    'clock.thisMonth': 'К текущему месяцу',
    'clock.showCalendar': 'Показать календарь',
    'clock.showClock': 'Показать часы',
    'clock.dayElapsed': '{percent}% дня',
    'clock.dayLeft.h': 'осталось {hours} ч',
    'clock.dayLeft.hm': 'осталось {hours} ч {minutes} мин',
    'clock.dayLeft.m': 'осталось {minutes} мин',
    'clock.dayLabel': 'Прошло {percent}% дня',
    'clock.openDay': 'Открыть заметку за {date}',

    // ── Журнал ──────────────────────────────────────
    'journal.title': 'Журнал',
    'journal.today': 'Сегодня',
    'journal.goToday': 'К сегодняшнему дню',
    'journal.noNote': 'Заметки пока нет',
    'journal.openNote': 'Открыть заметку',
    'journal.createNote': 'Создать заметку',
    'journal.prevDay': 'Предыдущий день',
    'journal.nextDay': 'Следующий день',
    // Подвал календаря и цифры дня
    'journal.cal.written': '{count} из {days} дней с записями',
    'journal.cal.bestRun': 'лучшая серия {count}',
    'journal.cal.ring': 'привычки за день',
    'journal.cal.ringHint': 'Кольцо вокруг дня — сколько его привычек дошло до цели.',
    'journal.keptOn': '{kept} из {total} привычек',
    'journal.dayClosed': 'день закрыт',
    'journal.writeInvite': 'Под «Заметки» пока пусто — нажмите, чтобы написать',
    'journal.tracker.mark': 'Отметить',
    'journal.tracker.marked': 'Отмечено',
    'journal.tracker.unset': 'не задано',

    'journal.trackers': 'Отметки дня',
    'journal.noTrackers': 'Отметок нет. Добавьте их в Настройках → Журнал.',
    // Колода: по одной отметке за раз, остальные — стрелками.
    'journal.clearValue': 'Сбросить: {name}',
    'journal.kind.check': 'Галочка',
    'journal.kind.scale': 'Шкала 1–5',
    'journal.kind.number': 'Число',
    'journal.dayTasks': 'Задачи дня',
    'journal.noTasks': 'Ничего не запланировано и не записано.',
    'journal.preview': 'Заметка',
    'journal.words.one': '{count} слово',
    'journal.words.few': '{count} слова',
    'journal.words.many': '{count} слов',
    'journal.widget.checkIn': 'Отметка за сегодня',
    'journal.widget.blank': 'Ещё не заполнено',
    'journal.widget.lastDays': 'Последние {days} дней',
    'journal.widget.entriesOf': 'заполнено дней: {count} из {days}',
    'journal.widget.coverage': '{count} из {days} дней',
    'journal.widget.openJournal': 'Открыть журнал',
    'journal.widget.habitsAria': 'Отметки за последние {days} дней',
    'journal.widget.todayOpen': 'сегодня, ещё не отмечено',

    // ── Tasks calendar ──────────────────────────────
    'calendar.view.month': 'Месяц',
    'calendar.view.week': 'Неделя',
    'calendar.view.day': 'День',
    'calendar.view.list': 'Повестка',
    'calendar.viewMode': 'Вид календаря',
    'calendar.prev': 'Назад',
    'calendar.next': 'Вперёд',
    'calendar.today': 'К сегодняшнему дню',
    'calendar.columns': 'Дней в ширину',
    'calendar.weekTitle': '{week}-я нед. · {month}',
    'calendar.options': 'Параметры',
    'calendar.option.hideDone': 'Скрыть выполненные и отменённые',
    'calendar.option.spanDays': 'Тянуть от старта до срока',
    'calendar.option.dailyNotes': 'Задачи из ежедневных заметок',
    'calendar.option.allHours': 'Показывать все 24 часа',
    'calendar.allDay': 'Весь день',
    'calendar.now': 'Сейчас',
    'calendar.openEnded': 'Конец не указан — показана длительность по умолчанию',
    'calendar.stats': 'выполнено {percent}%',
    'calendar.clearFocus': 'Показать всё',
    'calendar.openWeek': 'Открыть эту неделю',
    'calendar.openDailyNote': 'Открыть заметку дня',
    'calendar.overdueBy': '{days} д',
    'calendar.more': 'ещё {count}',
    'calendar.empty': 'В этом месяце в календаре пусто.',
    'calendar.error.status': 'Zenith: не удалось обновить задачу.',

    'calendar.kind.overdue': 'Просрочено',
    'calendar.kind.due': 'Срок',
    'calendar.kind.recurrence': 'Повторяется',
    'calendar.kind.start': 'Начало',
    'calendar.kind.scheduled': 'Запланировано',
    'calendar.kind.process': 'В работе',
    'calendar.kind.dailyNote': 'Заметка дня',
    'calendar.kind.done': 'Выполнено',
    'calendar.kind.cancelled': 'Отменено',

    'calendar.widget.overdue': '{count} просрочено',
    'calendar.widget.clearWeek': 'Свободно все семь дней',
    'calendar.widget.moreOpen': '+ ещё {count} — открыть задачи',
    'calendar.widget.taskCount.one': '{count} задача',
    'calendar.widget.taskCount.few': '{count} задачи',
    'calendar.widget.taskCount.many': '{count} задач',
    'calendar.widget.multiDayCount.one': '{count} многодневная',
    'calendar.widget.multiDayCount.few': '{count} многодневные',
    'calendar.widget.multiDayCount.many': '{count} многодневных',
    'calendar.widget.nextDue': 'след. срок {day}',
    'calendar.widget.noDue': 'сроков нет',
    'calendar.widget.nothing': 'нет задач на 7 дней',

    'journal.stats.streak': 'Серия',
    'journal.stats.longest': 'Рекорд: {count}',
    'journal.stats.entries': 'Записей',
    'journal.stats.allTime': 'всего {count}',
    'journal.stats.words': 'Слов',
    'journal.stats.overDays': 'за {days} дней',
    'journal.stats.onDays': 'дней с отметкой: {count}',
    'journal.tally.days': '{count} из последних {days} дней',
    'journal.tally.streak': 'серия {count}, рекорд {best}',
    'journal.tally.last': 'последняя запись {when}',
    'journal.tally.none': 'записей пока нет',
    'journal.stats.streakShort': 'серия',
    'journal.stats.streakBest': 'серия · рекорд {count}',
    'journal.stats.wordsInWindow': 'слов за окно',
    'journal.stats.lastEntry': 'последняя запись',
    'journal.stats.today': 'сегодня',
    'journal.stats.never': 'нет',
    'journal.stats.dayShort': 'дн.',
    'journal.stats.basisAvg': 'средн.',
    'journal.stats.noEntry': 'нет записи',
    'journal.stats.coverageDays': '{count} из {days} дней',
    'journal.stats.lastMark': 'последняя отметка',
    'journal.stats.avgPerDay': 'за день с записью',
    'journal.stats.daysAgo': '{count} д назад',
    'journal.stats.legend':
        'Виды трекеров считаются по-разному: шкала — среднее по записанным дням, число — сумма за окно, отметка — частота. Между собой они не сравниваются.',

    // Сетка привычек
    'habits.title': 'Привычки',
    'habits.done': 'выполнено',
    'habits.notDone': 'не выполнено',
    'habits.dayTotal': '{count} из {total} в этот день',
    'habits.best': 'Лучшая привычка',
    'habits.worst': 'Худшая привычка',
    'habits.only': 'Ваша привычка',
    'habits.average': 'В среднем выполнено',
    'habits.longestStreak': 'Самая длинная серия — {count} дн.',
    'habits.totalDone.one': 'Привычка выполнена {count} раз',
    'habits.totalDone.few': 'Привычки выполнены {count} раза',
    'habits.totalDone.many': 'Привычки выполнены {count} раз',
    'habits.explain': 'Что считается выполненным',
    'habits.pickGoal': 'Цель · {value}',
    'habits.pickClear': 'Убрать',
    'habits.legend':
        'День засчитан, когда он дошёл до цели трекера: отметка проставлена, число дотянуло до целевого значения, оценка — до нужного балла. Проценты считаются от прошедших дней месяца, а не от всего месяца.',

    'journal.template.highlights': 'Главное за день',
    'journal.template.tasks': 'Задачи',
    'journal.template.notes': 'Заметки',

    'journal.error.write': 'Zenith: не удалось обновить заметку дня.',
    'journal.error.create': 'Zenith: не удалось создать заметку дня. Проверьте папку журнала.',
    'journal.error.capture':
        'Zenith: не удалось открыть заметку за сегодня — задача сохранена во входящие.',

    'settings.journalFolder': 'Папка журнала',
    'settings.journalFolder.desc': 'Путь относительно хранилища, где лежат ежедневные заметки.',
    'settings.journalFormat': 'Шаблон имени файла',
    'settings.journalFormat.desc':
        'Токены: YYYY, YY, MMMM, MMM, MM, M, DD, D, dddd, ddd. Символ «/» создаёт подпапки.',
    'settings.journalFormat.preview': 'Заметка за сегодня: {path}',
    'settings.journalTemplate': 'Шаблон',
    'settings.journalTemplate.desc':
        'Путь к заметке-шаблону для новых дней. Поддерживает {{date}}, {{date:FORMAT}}, {{time}} и {{title}}. Пусто — короткий встроенный шаблон.',
    'settings.journalTemplate.block':
        'Добавьте в шаблон блок кода ```zenith-daily``` (во встроенном он уже есть), чтобы отметки и переход по дням были прямо внутри заметки.',
    'settings.journalWeekStart': 'Неделя начинается с',
    'settings.journalWeekStart.desc': 'Первый столбец календаря.',
    'settings.journalWeekStart.mon': 'Понедельника',
    'settings.journalWeekStart.sun': 'Воскресенья',
    'settings.journalCapture': 'Новые задачи — в заметку дня',
    'settings.journalCapture.desc':
        'Созданные задачи пишутся в сегодняшнюю заметку, а не во входящие. Папка журнала при этом тоже сканируется на задачи, поэтому они остаются видны в модуле Задач.',
    'settings.journalTaskHeading': 'Заголовок для задач',
    'settings.journalTaskHeading.desc':
        'Под каким заголовком внутри заметки дня собирать задачи (только текст, без #). Пусто — заголовок «Задачи» из шаблона либо конец заметки.',
    'settings.journalTrackers': 'Что фиксирует каждый день',
    'settings.journalTrackers.desc':
        'Галочки, шкалы 1–5 и обычные числа. Каждая отметка хранится под своим ключом во frontmatter заметки, поэтому день читается как обычные свойства Obsidian.',
    'settings.journalTrackers.empty':
        'Отметок нет — журнал остаётся чисто текстовым. Добавьте отметку ниже, чтобы начать собирать данные.',
    'settings.journalTrackers.name': 'Название',
    'settings.journalTrackers.kind': 'Тип',
    'settings.journalTrackers.key': 'Свойство',
    'settings.journalTrackers.key.empty': 'Нужно имя свойства.',
    'settings.journalTrackers.key.reserved': 'Это имя занято Obsidian или самим журналом.',
    'settings.journalTrackers.key.duplicate': 'Такое свойство уже использует другая отметка.',
    'settings.journalTrackers.key.charset': 'Только строчные латинские буквы, цифры и дефис.',
    'settings.journalTrackers.unit': 'Единица',
    'settings.journalTrackers.step': 'Шаг',
    'settings.journalTrackers.target': 'Цель',
    'settings.journalTrackers.goal': 'Засчитывать от',
    'settings.journalTrackers.disable': 'Перестать вести',
    'settings.journalTrackers.enable': 'Вести снова',
    'settings.journalTrackers.goal.desc': 'Оценка, с которой день идёт в сетку привычек.',
    'settings.journalTrackers.reset': 'Вернуть стандартные',
    'settings.journalConflict':
        'Встроенный плагин «Ежедневные заметки» включён и пишет в «{folder}» по шаблону «{format}». Zenith пишет в другое место, поэтому получится два набора заметок — приведите настройки к одному виду или отключите одно из двух.',
    'settings.journalConflict.rootFolder': 'корень хранилища',

    // Синхронизация
    'sync.title': 'Синхронизация',
    'sync.desc': 'Держит настройки Zenith согласованными на всех ваших устройствах.',
    'sync.status.on': 'Работает',
    'sync.status.off': 'Остановлена',
    'sync.thisDevice': 'Это устройство',
    'sync.rename': 'Переименовать',
    'sync.deviceName': 'Имя устройства',
    'sync.deviceName.desc': 'Как это устройство видно с других. Само имя никуда не уезжает.',
    'sync.lastPublish': 'Отправлено',
    'sync.lastPull': 'Получено',
    'sync.never': 'ни разу',
    'sync.peers': 'Другие устройства',
    'sync.peers.empty':
        'Пока никто больше не отметился. Откройте Zenith на другом устройстве — оно появится здесь.',
    'sync.peers.lastSeen': 'был(о) {when}',
    'sync.result.alone': 'Настройки опубликованы. Других устройств пока не видно, сливать нечего.',
    'sync.result.agreed': 'Настройки опубликованы. Другие устройства уже согласны — менять нечего.',
    'sync.result.received.one': 'Получена {count} настройка с других устройств.',
    'sync.result.received.few': 'Получено {count} настройки с других устройств.',
    'sync.result.received.many': 'Получено {count} настроек с других устройств.',
    'sync.syncNow': 'Синхронизировать настройки',
    'sync.conflicts': 'Недавние столкновения',
    'sync.conflicts.empty': 'Столкновений не было.',
    'sync.conflicts.kept': 'оставлено: {winner}',
    'sync.conflicts.local': 'это устройство',
    'sync.conflicts.remote': 'другое устройство',
    'sync.devices': 'Устройства',
    'sync.thisDeviceTag': 'это устройство',
    'sync.history': 'История',
    'sync.history.empty': 'Пока ничего не отправлялось и не получалось.',
    'sync.history.repeat': '×{count}',
    'sync.history.all': 'Все {count}',
    'sync.history.less': 'Свернуть',
    'sync.progress.title': 'Синхронизация файлов',
    'sync.progress.done': 'Синхронизация завершена',
    'sync.progress.failed': 'Синхронизация остановлена',
    'sync.progress.stored': 'Занято в хранилище',
    'sync.progress.rate': '{rate}/с',
    'sync.progress.eta': 'осталось {time}',
    'sync.progress.files': 'файлов: {count}',
    'sync.unit.kb': 'КБ',
    'sync.unit.mb': 'МБ',
    'sync.unit.gb': 'ГБ',
    'sync.unit.seconds': 'с',
    'sync.history.publish': 'отправлено: {count}',
    'sync.history.merge': 'получено: {count}',
    'sync.history.conflict': 'разрешено: {count}',
    'sync.history.rollback': 'откат: {count}',
    'sync.undo': 'Откатить',
    'sync.undone': 'Изменение откачено.',
    'sync.auto.held': 'Синхронизация ждёт вас',
    'sync.auto.held.open': 'Открыть синхронизацию',
    'sync.auto.held.first_run_requires_review':
        'С этим сервером ещё ничего не синхронизировалось, поэтому первый прогон — {count} файлов — вам стоит просмотреть.',
    'sync.auto.held.too_many_changes':
        'Этот прогон удалил бы больше, чем разрешает предохранитель. Ждут {count} изменений.',
    'sync.auto.held.forced_overwrite':
        'Принудительная перезапись ждёт подтверждения. Ждут {count} изменений.',
    'sync.auto.held.conflict_discards_a_version':
        'Файл изменился в двух местах, и ваше правило столкновений выбросило бы одну из версий. Ждут {count} изменений.',
    'sync.quick.title': 'Синхронизация хранилища',
    'sync.quick.willMove': 'перенести: {count}',
    'sync.quick.willDelete': 'удалить: {count}',
    'sync.quick.noDeletions': 'Ничего не будет удалено.',
    'sync.quick.showAll': 'Показать все {count}',
    'sync.quick.confirm': 'Подтвердить',
    'sync.quick.running': 'Синхронизация…',
    'sync.quick.retry': 'Повторить',
    'sync.quick.setUp': 'Подключить сервер',
    'sync.quick.sent': 'Отправлено',
    'sync.quick.received': 'Получено',
    'sync.quick.deleted': 'Удалено',
    'sync.quick.conflicts': 'Конфликты',
    'sync.quick.stored': 'На сервере',
    'sync.quick.auto': 'Автоматически',
    'sync.quick.auto.desc': 'При запуске, каждые {minutes} мин и после правок.',
    'sync.quick.devices': 'Устройства',
    'sync.quick.devices.none': 'Пока только это.',
    'sync.quick.more': 'Ещё',
    'sync.quick.preview': 'Что изменится',
    'sync.quick.preview.desc': 'Сначала сравнить с сервером, потом решить.',
    'sync.quick.settings': 'Настройки синхронизации',
    'sync.quick.apply': 'Синхронизировать',
    'sync.quick.review.preview': 'Что изменится',
    'sync.quick.state.off': 'Сервер не подключён',
    'sync.quick.state.off.sub': 'Dropbox, OneDrive, S3 или WebDAV — в настройках синхронизации.',
    'sync.quick.state.busy': 'Синхронизация',
    'sync.quick.state.comparing': 'Сравниваю с сервером…',
    'sync.quick.state.error': 'Синхронизация не завершилась',
    'sync.quick.state.partial': 'Часть файлов не перенеслась',
    'sync.quick.state.partial.sub': '{count} — попробую снова при следующем запуске.',
    'sync.quick.state.never': 'Ещё не синхронизировалось',
    'sync.quick.state.ok': 'Всё синхронизировано',
    'sync.quick.review.first_run_requires_review': 'Первый прогон с этим сервером',
    'sync.quick.review.too_many_changes': 'Удалений больше, чем разрешено',
    'sync.quick.review.forced_overwrite': 'Принудительная перезапись',
    'sync.bar.synced': 'Хранилище синхронизировано {when}',
    'sync.bar.checking': 'Проверка изменений…',
    'sync.bar.notYet': 'В этом сеансе ещё не синхронизировалось',
    'sync.bar.held': 'Ждёт проверки',
    'sync.bar.error': 'Ошибка',
    'sync.bar.failed': 'Не удалось: {count}',
    'sync.bar.failedTip': 'Часть файлов не синхронизировалась. Первый: {key} — {error}',
    'sync.bar.offline': 'Нет сети — синхронизация продолжится, когда связь вернётся',
    'sync.settings.oauthFolder.hint': 'корень аккаунта',
    'sync.settings.localRoot.hint': 'весь волт',
    'sync.settings.s3Prefix.hint': 'весь бакет',
    'sync.error': 'Проблема синхронизации',
    'sync.disabled': 'Синхронизация выключена на этом устройстве. Включите её в настройках.',
    'sync.time.justNow': 'только что',
    'sync.time.minutes.one': '{count} мин назад',
    'sync.time.minutes.few': '{count} мин назад',
    'sync.time.minutes.many': '{count} мин назад',
    'sync.time.hours.one': '{count} час назад',
    'sync.time.hours.few': '{count} часа назад',
    'sync.time.hours.many': '{count} часов назад',
    'sync.time.days.one': '{count} день назад',
    'sync.time.days.few': '{count} дня назад',
    'sync.time.days.many': '{count} дней назад',
    // Синхронизация — инбокс конфликтов
    'inbox.title': 'Оставшиеся конфликтные копии',
    'inbox.desc':
        'Вторые файлы, оставленные синхронизатором, который не смог свести заметку. Больше их нигде не видно.',
    'inbox.empty': 'Не найдено.',
    'inbox.rescan': 'Проверить снова',
    'inbox.reconcile': 'Свести',
    'inbox.keepCopy': 'Оставить копию',
    'inbox.discardCopy': 'Удалить копию',
    'inbox.pairedWith': 'от {name}',
    'inbox.orphan': 'оригинал отсутствует',
    'inbox.reconciled': 'Сведено в {name}.',
    'inbox.keptOriginal': 'Копия удалена, {name} осталась как была.',
    'inbox.keptCopy': 'Теперь {name} — это копия.',
    'inbox.unmergeable.prose_diverged':
        'В версиях разный текст, поэтому ничего не изменено — откройте и решите сами.',
    'inbox.unmergeable.not_markdown': 'Это не заметка, свести нельзя.',
    'inbox.unmergeable.not_canvas': 'Один из двух холстов не открылся, поэтому сохранены оба.',
    'inbox.unmergeable.not_text': 'Одна из двух версий — не текст, поэтому сохранены обе.',
    'inbox.unmergeable.the original is gone': 'Оригинала нет, сводить не с чем.',
    'inbox.source.zenith': 'оставлено Zenith',
    'inbox.source.remotely-save': 'оставлено Remotely Save',
    'inbox.source.syncthing': 'оставлено Syncthing',
    'inbox.source.copy': 'дубликат',

    // Синхронизация — настройки файлового движка
    'sync.settings.stateGroup': 'Настройки Zenith',
    'sync.settings.statusGroup': 'Состояние',
    'sync.settings.statusGroup.desc':
        'Что синхронизация делает сейчас и что сделала в прошлый раз.',
    'sync.settings.openTab': 'Устройства и история',
    'sync.settings.openTab.desc': 'Это устройство, остальные и что когда синхронизировалось.',
    'sync.settings.filesGroup': 'Хранилище заметок',
    'sync.settings.filesGroup.desc':
        'Синхронизация самого волта с хранилищем, которым вы управляете. Отдельно от настроек и выключена, пока не попросите.',
    'sync.settings.auto': 'Держать в синхроне самостоятельно',
    'sync.settings.auto.desc':
        'Запускается по таймеру, при возврате в окно и вскоре после того, как вы перестали править.',
    'sync.settings.auto.note':
        'Прогон, который удалил бы больше разрешённого предохранителем, или первый прогон с этим сервером, всё равно остановится и дождётся, пока вы на него посмотрите.',
    'sync.settings.autoInterval': 'Проверять сервер каждые',
    'sync.settings.minutesUnit': 'мин',
    'sync.settings.files': 'Синхронизировать файлы заметок',
    'sync.settings.files.note':
        'Если волт уже ведёт другой синхронизатор, оставьте выключенным — два движка на одних файлах будут мешать друг другу.',
    'sync.settings.kind': 'Backend',
    'sync.settings.kind.dropbox': 'Dropbox',
    'sync.settings.kind.onedrive': 'OneDrive',
    'sync.settings.dropboxClientId': 'App key приложения Dropbox',
    'sync.settings.dropboxClientId.desc':
        'App key приложения, созданного на dropbox.com/developers — scoped access, папка приложения или полный доступ. Выдайте ему account_info.read, files.metadata.read, files.content.read и files.content.write.',
    'sync.settings.onedriveClientId': 'Application (client) ID',
    'sync.settings.onedriveClientId.desc':
        'Из регистрации приложения в портале Azure. Зарегистрируйте как public client и разрешите device code flow.',
    'sync.settings.dropboxClientId.optional':
        'Оставьте пустым, чтобы использовать приложение, поставляемое с Zenith. Чтобы поставить своё: создайте его на dropbox.com/developers со scoped access, добавьте obsidian://zenith-dropbox в его redirect URIs и выдайте account_info.read, files.metadata.read, files.content.read и files.content.write.',
    'sync.settings.onedriveClientId.optional':
        'Оставьте пустым, чтобы использовать приложение, поставляемое с Zenith. Чтобы поставить своё: зарегистрируйте его в портале Azure как public client и разрешите device code flow.',
    'sync.settings.ownApp.optional':
        'Своя регистрация даёт собственные лимиты и своё имя на экране согласия, и вас не заденет, если поставляемое приложение когда-нибудь затроттлят. Изменение разрешений приложения не меняет уже выданную авторизацию: после правки отключитесь и подключитесь заново.',
    'sync.settings.ownApp.note':
        'Ваша собственная регистрация, а не поставляемая с Zenith — плагин не может распространять чужую идентичность приложения. Изменение разрешений приложения не меняет уже выданную авторизацию: после правки отключитесь и подключитесь заново.',
    'sync.settings.oauthFolder': 'Папка в аккаунте',
    'auth.connect': 'Подключить',
    'auth.connected': 'Это устройство подключено.',
    'auth.disconnect': 'Отключить это устройство',
    'auth.needClientId': 'Сначала укажите id приложения в настройках.',
    'auth.redirect.waiting': 'Подтвердите в браузере — Dropbox вернёт всё прямо в Obsidian.',
    'auth.redirect.stuck': 'Браузер не вернул меня обратно',
    'auth.openPage': 'Браузер не открылся? Открыть страницу входа',
    'auth.cancel': 'Отмена',
    'auth.paste': 'Код авторизации',
    'auth.paste.placeholder': 'Вставьте код из браузера',
    'auth.finish': 'Готово',
    'auth.expired': 'Код истёк до подтверждения. Попробуйте снова.',
    'auth.device.instructions': 'Откройте страницу ниже и введите этот код:',
    'auth.device.waiting': 'Жду подтверждения…',
    'sync.settings.kind.desc':
        'Dropbox и OneDrive авторизуются через браузер. S3 покрывает также MinIO, B2, R2 и Wasabi.',
    'sync.settings.server': 'Сервер',
    'sync.settings.server.desc': 'Куда уезжает волт. Показаны только поля выбранного бэкенда.',
    'sync.settings.kind.webdav': 'WebDAV',
    'sync.settings.kind.s3': 'S3',
    'sync.settings.s3Endpoint': 'Адрес сервиса',
    'sync.settings.s3Endpoint.desc': 'Адрес сервиса, без имени бакета.',
    'sync.settings.s3Bucket': 'Бакет',
    'sync.settings.s3Region': 'Регион',
    'sync.settings.s3Region.desc':
        'Пусто — будет us-east-1: его принимают и те серверы, которые регион игнорируют.',
    'sync.settings.s3Access': 'Access key ID',
    'sync.settings.s3Secret': 'Secret access key',
    'sync.settings.s3Prefix': 'Папка в бакете',
    'sync.settings.s3PathStyle': 'Адресация путём',
    'sync.settings.s3PathStyle.desc':
        'Слать запросы на endpoint/bucket, а не bucket.endpoint. Нужно почти всем S3-совместимым серверам кроме AWS.',
    'sync.settings.url': 'Адрес сервера',
    'sync.settings.url.desc': 'Точка входа WebDAV, без слеша на конце.',
    'sync.settings.user': 'Пользователь',
    'sync.settings.password': 'Пароль',
    'sync.settings.password.note':
        'В Obsidian 1.11.4 и новее хранится в защищённом хранилище приложения на этом устройстве, а не в хранилище заметок. В более старых версиях — открытым текстом в файле данных плагина. В любом случае заведите отдельный пароль приложения, не основной.',
    'sync.settings.plainHttp':
        'Это адрес по открытому http в интернет: пароль, а без шифрования и заметки, передаются незашифрованными. Используйте https.',
    'sync.settings.remoteDir': 'Папка на сервере',
    'sync.settings.remoteDir.desc':
        'Где на сервере лежит этот волт. Создаётся при первой загрузке.',
    'sync.settings.encryption': 'Шифрование',
    'sync.settings.encrypt': 'Шифровать всё перед отправкой',
    'sync.settings.encrypt.desc':
        'И содержимое, и имена файлов. На сервере лежит шифротекст и нечитаемые имена, пароль туда не попадает никогда.',
    'sync.settings.encrypt.note':
        'Нужна отдельная папка: зашифрованные и обычные файлы не уживаются в одной, поэтому включение для папки, где уже лежат заметки, будет отклонено, а не смешано. Первый запуск после включения — с обязательным просмотром плана.',
    'sync.settings.encryptPassword': 'Пароль шифрования',
    'sync.settings.encryptPassword.desc':
        'Одинаковый на всех устройствах этого хранилища. Сверяется с удалённой папкой, так что опечатка вскроется до того, как что-то будет загружено.',
    'sync.settings.encryptPassword.required':
        'Шифрование включено, но пароль не задан — пока его нет, ничего синхронизироваться не будет.',
    'sync.settings.encryptPassword.note':
        'Хранится в защищённом хранилище Obsidian на этом устройстве (с версии 1.11.4), на более старых версиях — в data.json открытым текстом. В отличие от остальных паролей, копии этого нет больше нигде: потеряете — заметки на сервере не прочитает никто, включая вас.',
    'sync.settings.scope': 'Что синхронизируется',
    'sync.settings.localRoot': 'Папка для синхронизации',
    'sync.settings.includeConfig': 'Возить и настройки Obsidian',
    'sync.settings.includeConfig.desc': 'Темы, другие плагины и раскладка рабочего пространства.',
    'sync.settings.includeConfig.note':
        'Собственные настройки Zenith этим путём не поедут — ими ведает слияние настроек выше.',
    'sync.settings.safety': 'Предохранители',
    'sync.settings.safety.desc':
        'Движок умеет удалять файлы. Здесь задаётся, чего он не сделает, не спросив.',
    'sync.settings.conflict': 'Если файл изменён с двух сторон',
    'sync.settings.conflict.desc':
        '«Свести» и «Оба» не теряют ни одной версии. «Новее» и «Больше» — теряют.',
    'sync.settings.conflict.smart': 'Свести',
    'sync.settings.conflict.newer': 'Новее',
    'sync.settings.conflict.larger': 'Больше',
    'sync.settings.conflict.both': 'Оба',
    'sync.settings.conflict.note':
        '«Новее» и «Больше» выбрасывают одну из двух версий, поэтому автоматический прогон, наткнувшись на столкновение, останавливается и спрашивает. «Свести» и «Оба» ничего не выбрасывают и проходят без вас.',
    'sync.settings.protect': 'Не удалять больше',
    'sync.settings.protect.desc':
        'Прогон, который удалил бы больше этой доли известных файлов, остановится и спросит.',
    'sync.settings.percentUnit': '%',
    'sync.settings.maxFile': 'Пропускать файлы больше',
    'sync.settings.maxFile.desc':
        '0 — без ограничения. Пропущенные файлы не трогаются ни с одной стороны.',
    'sync.settings.mbUnit': 'МБ',
    'sync.settings.concurrency': 'Параллельных передач',
    'sync.settings.concurrency.desc': 'Уменьшите, если сервер отклоняет запросы.',

    // Синхронизация — интерфейс файлового движка
    'sync.files.title': 'Статус подключения',
    'sync.files.off':
        'Синхронизация файлов выключена. Включите её в настройках, чтобы указать сервер.',
    'sync.files.notConfigured': 'Сервер ещё не настроен.',
    'sync.files.syncNow': 'Синхронизировать сейчас',
    'sync.files.autoOn':
        'Работает сама — каждые {minutes} мин, при возврате в окно и после того, как вы перестали править.',
    'sync.files.autoOff':
        'Автоматическая синхронизация выключена, файлы поедут только по этой кнопке.',
    'sync.files.test': 'Проверить связь',
    'sync.files.testOk': 'Сервер ответил.',
    'sync.files.preview': 'Показать изменения',
    'sync.files.apply': 'Применить',
    'sync.files.applyAnyway': 'Всё равно применить',
    'sync.files.discard': 'Отменить',
    'sync.files.forget': 'Забыть историю синхронизации',
    'sync.files.forgetDone': 'История забыта. Следующий прогон будет показан заново.',
    'sync.files.working': 'Работаю…',
    'sync.files.progress': '{done} из {total}',
    'sync.files.nothing': 'Делать нечего — обе стороны уже согласны.',
    'sync.files.summary':
        'Вверх {push} · вниз {pull} · удалить здесь {deleteLocal} · удалить там {deleteRemote} · конфликтов {conflict}',
    'sync.files.skipped': 'пропущено: {count}',
    'sync.files.force': 'Принудительно',
    'sync.files.force.desc':
        'На случай, когда стороны разошлись слишком далеко, чтобы их сводить, или когда одна из них просто та, которая вам нужна. Обе сначала покажут полный список, включая то, что будет удалено; ничего не поедет, пока вы не подтвердите.',
    'sync.files.force.push': 'Отправить всё',
    'sync.files.force.push.hint':
        'Привести сервер к виду этого устройства: загрузить все файлы, а то, чего здесь нет, — с сервера удалить.',
    'sync.files.force.pull': 'Забрать всё',
    'sync.files.force.pull.hint':
        'Привести это устройство к виду сервера: скачать все файлы, а то, чего нет на сервере, — отсюда удалить.',
    'sync.files.blocked.forced_overwrite':
        'Вы попросили перезаписать одну сторону другой, так что вот все файлы, которых это коснётся — {actionable} из {known}. Прочитайте удаления, прежде чем разрешать.',
    'sync.files.blocked.first_run_requires_review':
        'С этим сервером ещё ничего не синхронизировалось, поэтому первый прогон показан для проверки — пока ничего не перемещено.',
    'sync.files.blocked.too_many_changes':
        'Этот прогон удалил бы {actionable} из {known} известных файлов, это больше предела в {limit}%. Прочитайте список, прежде чем разрешать.',
    'sync.files.lastRun': 'Последний прогон',
    'sync.files.applied': 'выполнено: {count}',
    'sync.files.failedCount': 'с ошибкой: {count}',
    'sync.files.more': 'и ещё {count}',
    'sync.files.merged': 'сведено: {count}',
    'sync.files.keptBoth': 'оставлено двумя копиями: {count}',

    // Синхронизация — решения, как они видны в плане
    'sync.decision.equal': 'без изменений',
    'sync.decision.local_is_created_then_push': 'загрузить (новый)',
    'sync.decision.local_is_modified_then_push': 'загрузить',
    'sync.decision.local_is_deleted_thus_also_delete_remote': 'удалить на сервере',
    'sync.decision.remote_is_created_then_pull': 'скачать (новый)',
    'sync.decision.remote_is_modified_then_pull': 'скачать',
    'sync.decision.remote_is_deleted_thus_also_delete_local': 'удалить здесь',
    'sync.decision.conflict_created_then_keep_local': 'конфликт — оставить это устройство',
    'sync.decision.conflict_created_then_keep_remote': 'конфликт — оставить сервер',
    'sync.decision.conflict_created_then_keep_both': 'конфликт — оставить оба',
    'sync.decision.conflict_created_then_smart_merge': 'конфликт — свести',
    'sync.decision.skipped_too_large': 'пропущен, слишком большой',
    'sync.decision.skipped_excluded': 'пропущен, вне области',
    'sync.decision.skipped_name_too_long': 'пропущен, имя слишком длинное для шифрования',
    'sync.files.namesTooLong':
        'Не синхронизируются, имя слишком длинное после шифрования ({count}): {names}. Сократите названия, чтобы вернуть их в синхронизацию.',
    'sync.settings.enabled': 'Синхронизировать настройки между устройствами',
    'sync.settings.enabled.desc':
        'Сливает настройки по полям вместо того, чтобы последнее сохранившее устройство затирало всё разом.',
    'sync.settings.pollSeconds': 'Проверять изменения каждые',
    'sync.settings.pollSeconds.desc':
        'Как часто заглядывать к другим устройствам. Также проверяется при возврате фокуса в окно.',
    'sync.settings.deviceGroup': 'Это устройство',
    'sync.settings.whatSyncs': 'Что уезжает',
    'sync.settings.open': 'Открыть синхронизацию',
    'sync.settings.whatSyncs.desc':
        'Папки, трекеры, типы контента, включённые функции, локация, настройки намаза и погоды и запущенный таймер. Раскладка, плотность, активные модули и место, где вы остановились, остаются на каждом устройстве своими.',
    'status.complete': 'Отметить выполненной',
    'status.reopen': 'Вернуть в работу',
    'status.menuHint': 'правый клик — все статусы',
    'tasks.search.kw.overdue': 'просрочено',
    'tasks.search.kw.today': 'сегодня',
    'tasks.search.kw.week': 'неделя',
    'tasks.search.kw.nodate': 'без даты',
    'tasks.menu.today': 'На сегодня',
    'tasks.menu.tomorrow': 'На завтра',
    'tasks.menu.nodate': 'Убрать дату',
    'tasks.undo': 'вернуть',
    'tasks.undo.label': 'Вернуть «{name}»',
    'tasks.undo.failed': 'Заметка уже изменилась — вернуть не получилось.',
    'tasks.swipe.done': 'Готово',
    'tasks.swipe.tomorrow': 'Завтра',
    'tasks.subtasks.progress': '{done} из {total} подзадач',
    'tasks.subtasks.write': 'Записать подзадачу…',
    'tasks.subtasks.rename': 'Переименовать «{name}»',
    'tasks.subtasks.openInList': 'Открыть в Задачах',
    'tasks.tally.goals.one': '{count} цель',
    'tasks.tally.goals.few': '{count} цели',
    'tasks.tally.goals.many': '{count} целей',
    'tasks.goals.empty': 'Целей пока нет.',
    'tasks.goals.emptyHint': 'Цель — это задача с {tag}. Запишите её выше или сделайте целью любую задачу из её меню.',
    'tasks.goals.newPlaceholder': 'Записать цель…',
    'tasks.goals.stepPlaceholder': 'Следующий шаг…',
    'tasks.goals.addStep': 'Добавить шаг',
    'tasks.goals.link': 'Привязать задачу…',
    'tasks.goals.unlink': 'Отвязать от шага выше',
    'tasks.goals.menu': 'Ещё',
    'tasks.goals.fold': 'Свернуть',
    'tasks.goals.unfold': 'Развернуть',
    'tasks.goals.next': 'дальше',
    'tasks.goals.nextIs': 'дальше: {name}',
    'tasks.goals.done': 'Выполнено · {count}',
    'tasks.goals.moved': 'Перенесено в цели',
    'tasks.goals.stepOf': 'Шаг цели «{name}»',
    'tasks.goals.week': '{done}/{target} ч за неделю',
    'tasks.goals.weekCount': '{done}/{target} раз за неделю',
    'tasks.goals.move': 'Перенести под…',
    'tasks.goals.all': 'Все цели',
    'tasks.goals.moveTitle': 'Перенести «{name}» под',
    'tasks.goals.moveSearch': 'Найти цель или шаг',
    'tasks.goals.moveNone': 'Ничего с таким названием.',
    'tasks.goals.make': 'Сделать целью',
    'tasks.goals.unmake': 'Больше не цель',
    'tasks.goals.linkTitle': 'Привязать к «{name}»',
    'tasks.goals.linkSearch': 'Найти задачу',
    'tasks.goals.linkNone': 'Открытых задач с таким названием нет.',
    'tasks.goals.linkProject': 'Привязать проект…',
    'tasks.goals.projectTitle': 'Проект для «{name}»',
    'tasks.goals.projectSearch': 'Найти проект',
    'tasks.goals.projectNone': 'Проектов в работе с таким названием нет.',
    'tasks.goals.projectTally': '{done}/{total} задач',
    'tasks.goals.quiet.one': 'тихо {count} неделю',
    'tasks.goals.quiet.few': 'тихо {count} недели',
    'tasks.goals.quiet.many': 'тихо {count} недель',
    'settings.tasksGoalTag': 'Тег цели',
    'settings.tasksGoalTag.desc': 'Задача с этим тегом — цель; с вложенным тегом, например goal/health, — тоже.',
    'settings.tasksGoalsNote': 'Заметка целей',
    'settings.tasksGoalsNote.desc': 'Заметка в папке задач, куда записываются новые цели. Пусто — Goals.',
    'tasks.repeats': 'Повтор: {rule}',
    'tasks.group.tomorrow': 'Завтра',
    'tasks.group.week': 'Ближайшая неделя',
    'tasks.group.nodate': 'Без срока',
    'tasks.group.show': 'показать',
    'tasks.drop.tomorrow': 'Отпустите, чтобы запланировать на завтра',
    'tasks.drop.week': 'Отпустите, чтобы сделать за неделю',
    'tasks.quick.placeholder': 'Записать задачу…',
    'tasks.quick.label': 'Новая задача',
    'tasks.quick.hint': '↵ записать · ⇧↵ подробнее',
    'tasks.quick.more': 'Подробнее',
    'tasks.quick.literal': 'Это не дата — оставить слова в названии',
    'tasks.tally.active.one': '{count} активная',
    'tasks.tally.active.few': '{count} активные',
    'tasks.tally.active.many': '{count} активных',
    'tasks.tally.active.other': '{count} активных',
    'tasks.tally.doing': '{count} в работе',
    'tasks.tally.done': '{count} готово',
    'tasks.tally.all': 'Показать всё',
    'tasks.searchOpen': 'Поиск',
    'tasks.searchHint': 'Слова, #тег, !высокий, просрочено, без даты',
    'tasks.view.menu': 'Вид',
    'tasks.view.sort': 'Порядок',
    'tasks.view.group': 'Группы',
    'tasks.view.reorder': 'Упорядочить вручную',
    'tasks.view.reorderDone': 'Закончить упорядочивание',
    'tasks.empty.fresh': 'Чистый лист.',
    'tasks.empty.freshHint': 'Запишите первую задачу строкой выше.',
    'tasks.empty.none': 'Здесь пусто.',
    'tasks.empty.noneHint': 'Очистите поиск, чтобы увидеть все задачи.',
    'tasks.empty.doneNone': 'Пока ничего не закрыто.',
    'tasks.widget.say.overdue.one': '{count} просрочена',
    'tasks.widget.say.overdue.few': '{count} просрочены',
    'tasks.widget.say.overdue.many': '{count} просрочено',
    'tasks.widget.say.today.one': '{count} на сегодня',
    'tasks.widget.say.today.few': '{count} на сегодня',
    'tasks.widget.say.today.many': '{count} на сегодня',
    'tasks.widget.say.ahead.one': 'впереди {count} задача',
    'tasks.widget.say.ahead.few': 'впереди {count} задачи',
    'tasks.widget.say.ahead.many': 'впереди {count} задач',
    'tasks.widget.dayProgress': '{done} из {total} за сегодня',
    'tasks.stats.report.closed': '{period} закрыто {done} из {total} — {progress}%.',
    'tasks.stats.report.period.week': 'За неделю',
    'tasks.stats.report.period.month': 'За месяц',
    'tasks.stats.report.period.year': 'За год',
    'tasks.stats.report.period.all': 'За всё время',
    'tasks.stats.report.doing': '{count} в работе',
    'tasks.stats.report.overdue': '{count} просрочено',
    'tasks.editor.discardTitle': 'Отбросить изменения?',
    'tasks.editor.discardBody': 'То, что вы изменили в задаче, ещё не сохранено.',
    'tasks.editor.discard': 'Отбросить',
    'tasks.editor.keepEditing': 'Продолжить',
    'tasks.editor.add.due': 'срок',
    'tasks.editor.add.priority': 'приоритет',
    'tasks.editor.add.repeat': 'повтор',
    'tasks.editor.add.project': 'проект',
    'tasks.editor.add.start': 'начало',
    'tasks.editor.add.scheduled': 'запланировать',
    'tasks.editor.add.timer': 'таймер',
    'tasks.editor.add.hours': 'часы или разы',
    'tasks.editor.hours': 'Часы',
    'tasks.editor.hoursPlaceholder': '20 или 1ч30',
    'tasks.editor.count': 'Разы',
    'tasks.editor.countPlaceholder': '12',
    'tasks.editor.unitHours': 'часы',
    'tasks.editor.unitCount': 'разы',
    'tasks.editor.countChip.weekly.one': '{count} раз в неделю',
    'tasks.editor.countChip.weekly.few': '{count} раза в неделю',
    'tasks.editor.countChip.weekly.many': '{count} раз в неделю',
    'tasks.editor.countChip.total.one': '{count} раз',
    'tasks.editor.countChip.total.few': '{count} раза',
    'tasks.editor.countChip.total.many': '{count} раз',
    'tasks.editor.hoursWeekly': 'в неделю',
    'tasks.editor.hoursTotal': 'всего',
    'tasks.editor.hoursChip.weekly': '{hours} ч в неделю',
    'tasks.editor.hoursChip.total': '{hours} ч',
    'tasks.hours.tally': '{done}/{target} ч',
    'tasks.hours.tallyWeek': '{done}/{target} ч/нед',
    'tasks.hours.add': 'Добавить время',
    'tasks.hours.placeholder': '1,5 или 1ч30 · −1 отнимет',
    'tasks.hours.weekLine': 'на этой неделе {hours} ч',
    'tasks.hours.beforeLine': 'до этого: {list}',
    'tasks.hours.allLine': '{done} из {target} ч всего',
    'tasks.hours.thisWeek': 'Эта неделя',
    'tasks.hours.before': 'Прошлые недели: {list}',
    'tasks.hours.inAll': 'Всего',
    'tasks.hours.chart': 'Последние восемь недель',
    'tasks.count.tally': '{done}/{target}',
    'tasks.count.tallyWeek': '{done}/{target} раз/нед',
    'tasks.count.addOne': 'Ещё раз',
    'tasks.count.add': 'Изменить счёт',
    'tasks.count.placeholder': '3 прибавит три · −1 отнимет',
    'tasks.count.weekLine': 'на этой неделе {count}',
    'tasks.count.allLine': '{done} из {target} всего',
    'tasks.editor.startOn': 'начало {date}',
    'tasks.editor.scheduledOn': 'запланировано на {date}',
    'tasks.editor.inAWeek': 'Через неделю',
    'tasks.editor.repeat.day': 'Каждый день',
    'tasks.editor.repeat.week': 'Каждую неделю',
    'tasks.editor.repeat.month': 'Каждый месяц',
    'tasks.editor.repeat.year': 'Каждый год',
    'tasks.editor.repeat.none': 'Не повторять',
    'tasks.editor.properties': 'Свойства',
    'tasks.editor.saveKeys': 'Ctrl+Enter — сохранить',
    'tasks.editor.removeTag': 'Убрать #{name}',
    'tasks.editor.tagMore': 'ещё тег…',
};

/**
 * Exported so tests can assert coverage directly. `translate` falls back to
 * English before giving up, which is right at runtime but hides a missing
 * Russian string — the only way to catch one is to look in the dictionary.
 */
export const DICTS: Record<Locale, Dict> = {
    en: {
        ...EN,
        ...FEATURE_STRINGS.en,
        ...NOTIFY_STRINGS.en,
        ...PROFILE_STRINGS.en,
        ...FEEDBACK_STRINGS.en,
        ...PRAYER_STRINGS.en,
        ...TASK_STRINGS.en,
        ...JOURNAL_STRINGS.en,
        ...CONTENT_STRINGS.en,
        ...DASHBOARD_STRINGS.en,
        ...STUDY_STRINGS.en,
        ...SEARCH_STRINGS.en,
        ...EDITOR_STRINGS.en,
        ...UTILITIES_STRINGS.en,
    },
    ru: {
        ...RU,
        ...FEATURE_STRINGS.ru,
        ...NOTIFY_STRINGS.ru,
        ...PROFILE_STRINGS.ru,
        ...FEEDBACK_STRINGS.ru,
        ...PRAYER_STRINGS.ru,
        ...TASK_STRINGS.ru,
        ...JOURNAL_STRINGS.ru,
        ...CONTENT_STRINGS.ru,
        ...DASHBOARD_STRINGS.ru,
        ...STUDY_STRINGS.ru,
        ...SEARCH_STRINGS.ru,
        ...EDITOR_STRINGS.ru,
        ...UTILITIES_STRINGS.ru,
    },
    zh: {
        ...ZH,
        ...FEEDBACK_STRINGS.zh,
    },
    // Arabic translations override the English base dictionary. Any strings not
    // translated yet remain readable in English rather than falling back to raw keys.
    ar: {
        ...EN,
        ...FEATURE_STRINGS.en,
        ...NOTIFY_STRINGS.en,
        ...PROFILE_STRINGS.en,
        ...FEEDBACK_STRINGS.en,
        ...PRAYER_STRINGS.en,
        ...TASK_STRINGS.en,
        ...JOURNAL_STRINGS.en,
        ...CONTENT_STRINGS.en,
        ...DASHBOARD_STRINGS.en,
        ...STUDY_STRINGS.en,
        ...SEARCH_STRINGS.en,
        ...EDITOR_STRINGS.en,
        ...UTILITIES_STRINGS.en,
        ...AR,
    },
};

// ── Contributed dictionaries ────────────────────────────────────────────────

/** A chunk of strings a module brings with it, keyed by locale. */
export type TranslationTable = Partial<Record<Locale, Dict>>;

/**
 * Where a chunk came from. A module can supply strings twice over: its
 * `manifest.json` is read at DISCOVERY, before any of its code runs, which is
 * the only chance to translate the name and description of a module the user
 * has not switched on — and its `getTranslations()` is read once an instance
 * exists. Both are kept, so loading a module does not drop what its manifest
 * already said.
 */
export type TranslationChannel = 'manifest' | 'module';

const CONTRIBUTED = new Map<string, TranslationTable>();
const listeners = new Set<() => void>();
let revision = 0;

function announce(): void {
    revision += 1;
    for (const listener of listeners) listener();
}

/** Subscribe to registrations, so anything already rendered can catch up. */
export function subscribeTranslations(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function translationsRevision(): number {
    return revision;
}

/**
 * Whether `key` is one `moduleId` is allowed to define.
 *
 * A module may only speak for itself: one that could define any key could
 * quietly redefine `settings.title`, or another module's strings.
 */
export function ownsTranslationKey(moduleId: string, key: string): boolean {
    return key.startsWith(`${moduleId}.`) || key.startsWith(`module.${moduleId}.`);
}

/**
 * Add a module's strings to the dictionary. Returns a function that removes
 * them again — held by the module ledger, so an unloaded module's strings go
 * with it.
 *
 * Registering the same module and channel twice replaces the earlier chunk,
 * which is what makes a hot reload land.
 */
export function registerTranslations(
    moduleId: string,
    table: TranslationTable,
    channel: TranslationChannel = 'module'
): () => void {
    const kept: TranslationTable = {};
    const rejected: string[] = [];

    for (const locale of LOCALES) {
        const chunk = table[locale];
        if (!chunk) continue;
        for (const [key, value] of Object.entries(chunk)) {
            if (typeof value !== 'string') continue;
            if (!ownsTranslationKey(moduleId, key)) {
                rejected.push(key);
                continue;
            }
            (kept[locale] ??= {})[key] = value;
        }
    }

    if (rejected.length > 0) {
        console.warn(
            `Zenith: module "${moduleId}" tried to define strings outside its own namespace — ` +
                `ignored ${rejected.join(', ')}. Prefix keys with "${moduleId}." or ` +
                `"module.${moduleId}.".`
        );
    }

    const handle = `${moduleId}:${channel}`;
    CONTRIBUTED.set(handle, kept);
    announce();

    return () => {
        if (CONTRIBUTED.get(handle) !== kept) return;
        CONTRIBUTED.delete(handle);
        announce();
    };
}

/** Drop everything a module contributed, on either channel. */
export function clearTranslations(moduleId: string): void {
    let removed = false;
    for (const handle of Array.from(CONTRIBUTED.keys())) {
        if (handle === `${moduleId}:manifest` || handle === `${moduleId}:module`) {
            CONTRIBUTED.delete(handle);
            removed = true;
        }
    }
    if (removed) announce();
}

/** Exported for tests; nothing else should need the whole set. */
export function contributedTranslations(): ReadonlyMap<string, TranslationTable> {
    return CONTRIBUTED;
}

function contributedString(locale: Locale, key: string): string | undefined {
    for (const table of CONTRIBUTED.values()) {
        const hit = table[locale]?.[key];
        if (hit !== undefined) return hit;
    }
    return undefined;
}

/**
 * The one place the layers are ordered. Zenith's own string for the locale wins
 * — a module cannot take a key the plugin already answers in that language —
 * but a module CAN supply the Russian for a key Zenith only has in English,
 * because falling back to English before asking would make that impossible.
 */
function lookup(locale: Locale, key: string): string | undefined {
    return (
        DICTS[locale][key] ??
        contributedString(locale, key) ??
        DICTS.en[key] ??
        contributedString('en', key)
    );
}

/** Whether anything answers `key` — for falling back to untranslated text. */
export function hasTranslation(locale: Locale, key: string): boolean {
    return lookup(locale, key) !== undefined;
}

/** Resolve the effective locale from an explicit language + Obsidian's setting. */
export function resolveLocale(language: ZenithLanguage): Locale {
    if (language === 'en' || language === 'ru' || language === 'zh' || language === 'ar') return language;
    // 'auto' → follow Obsidian's own language. Obsidian's Chinese is `zh` and
    // its Traditional one `zh-TW`; the Simplified strings serve both better
    // than English does.
    const obsidian = getLanguage();
    if (obsidian.startsWith('ru')) return 'ru';
    if (obsidian.startsWith('zh')) return 'zh';
    if (obsidian.startsWith('ar')) return 'ar';
    return 'en';
}

/**
 * The BCP 47 tag for `Intl` and `toLocale…String` — dates and numbers in the
 * interface language. English defaults to US conventions; a view that wants
 * day-before-month English passes its own.
 */
export function intlLocale(locale: Locale, english = 'en-US'): string {
    if (locale === 'ru') return 'ru-RU';
    if (locale === 'zh') return 'zh-CN';
    if (locale === 'ar') return 'ar';
    return english;
}

/** Values substituted into `{placeholders}` in a string. */
export type TParams = Record<string, string | number>;

function interpolate(text: string, params?: TParams): string {
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
        name in params ? String(params[name]) : whole
    );
}

/**
 * Which plural form a count takes.
 *
 * English has two forms, Russian has three, and Arabic has six cardinal forms
 * (zero, one, two, few, many, other). Counts go through this function rather
 * than being concatenated into strings.
 */
export function pluralForm(
    locale: Locale,
    count: number
): 'one' | 'few' | 'many' | 'other' | 'zero' | 'two' {
    // Chinese does not inflect for number: "1 个" and "5 个" are the same word.
    if (locale === 'zh') return 'other';
    const n = Math.abs(Math.round(count));
    if (locale === 'ar') {
        if (n === 0) return 'zero';
        if (n === 1) return 'one';
        if (n === 2) return 'two';
        const mod100 = n % 100;
        if (mod100 >= 3 && mod100 <= 10) return 'few';
        if (mod100 >= 11 && mod100 <= 99) return 'many';
        return 'other';
    }
    if (locale === 'ru') {
        const mod10 = n % 10;
        const mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return 'one';
        if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'few';
        return 'many';
    }
    return n === 1 ? 'one' : 'other';
}

/** Translate a key for a locale, falling back to English then the key itself. */
export function translate(locale: Locale, key: string, params?: TParams): string {
    return interpolate(lookup(locale, key) ?? key, params);
}

/**
 * Translate a counted noun: looks up `<key>.<form>` and passes `count` through
 * as a placeholder, so a string can read "{count} items" / "{count} элемента".
 */
export function translatePlural(
    locale: Locale,
    key: string,
    count: number,
    params?: TParams
): string {
    const form = pluralForm(locale, count);
    const candidate = `${key}.${form}`;
    // `other` is the English catch-all; Russian keys that only define `many`
    // still resolve through the English fallback inside `translate`.
    const resolved = hasTranslation(locale, candidate) ? candidate : `${key}.other`;
    return translate(locale, resolved, { count, ...params });
}

/**
 * `t()` for code that runs far from React — modals, services, the loader.
 *
 * Resolves the language on every call rather than capturing it, because these
 * live as long as the plugin does and the user can change language underneath
 * them. Components use `useTranslation`, which also re-renders.
 */
export function translateNow(key: string, params?: TParams): string {
    return translate(currentLocale(), key, params);
}

/** The locale in force right now, for the same code that uses `translateNow`. */
export function currentLocale(): Locale {
    return resolveLocale(useZenithStore.getState().settings.language);
}

/** The counted-noun form of `translateNow`. */
export function translateNowPlural(key: string, count: number, params?: TParams): string {
    return translatePlural(currentLocale(), key, count, params);
}

export interface Translator {
    (key: string, params?: TParams): string;
    /** Counted noun — picks the right plural form for the locale. */
    plural: (key: string, count: number, params?: TParams) => string;
    /**
     * Whether anything defines the key. For text with a perfectly good
     * untranslated original to fall back on — a module's own name, say — where
     * rendering the key itself would be worse than rendering English.
     */
    has: (key: string) => boolean;
    locale: Locale;
}

/**
 * A `t()` bound to one language, for code that is not a component.
 *
 * The hook below is this plus a re-render. Kept as its own function because the
 * places that need a translator outside React — a notice that outlives the view
 * that started it, a service reporting a result — were each writing their own
 * four-line copy of it, and a copy that forgets `plural` fails only in the
 * languages the author does not speak.
 */
export function translatorFor(locale: Locale): Translator {
    const t = ((key: string, params?: TParams) => translate(locale, key, params)) as Translator;
    t.plural = (key, count, params) => translatePlural(locale, key, count, params);
    t.has = (key) => hasTranslation(locale, key);
    t.locale = locale;
    return t;
}

/** The same, for whichever language is in force right now. */
export function translatorNow(): Translator {
    return translatorFor(currentLocale());
}

/**
 * React hook returning a `t()` bound to the current language. Re-renders when
 * the user changes the language in settings.
 */
export function useTranslation(): Translator {
    const language = useZenithStore((s) => s.settings.language);
    // A module registering its strings has to reach what is already on screen:
    // the settings page is open when a module is switched on, and its row is
    // exactly what the new strings are for.
    const revision = useSyncExternalStore(
        subscribeTranslations,
        translationsRevision,
        translationsRevision
    );
    const locale = resolveLocale(language);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `revision` is not read by `translatorFor`; it changes when a module registers strings, which is exactly when this must be recomputed.
    return useMemo(() => translatorFor(locale), [locale, revision]);
}
