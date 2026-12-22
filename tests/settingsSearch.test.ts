import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type ZenithSettings } from '../src/store/settingsSlice';
import { translatorFor, DICTS, type Locale } from '../src/core/i18n';
import { allFeatures, NOTIFICATIONS_MODULE } from '../src/core/features';
import { contentSettingsSchema } from '../src/modules/content/settings.schema';
import { dashboardSettingsSchema } from '../src/modules/dashboard/settings.schema';
import { editorSettingsSchema } from '../src/modules/editor/settings.schema';
import { mediaSettingsSchema } from '../src/modules/media/settings.schema';
import { navigatorSettingsSchema } from '../src/modules/navigator/settings.schema';
import { prayerSettingsSchema } from '../src/modules/prayer/settings.schema';
import { projectsSettingsSchema } from '../src/modules/projects/settings.schema';
import { searchSettingsSchema } from '../src/modules/search/settings.schema';
import { studySettingsSchema } from '../src/modules/study/settings.schema';
import { syncSettingsSchema } from '../src/modules/sync/settings.schema';
import { tasksCalendarSettingsSchema } from '../src/modules/tasks-calendar/settings.schema';
import { tasksSettingsSchema } from '../src/modules/tasks/settings.schema';
import { weatherSettingsSchema } from '../src/modules/weather/settings.schema';
import { APPEARANCE_ROWS, JOURNAL_ROWS, searchRows, VAULT_ROWS } from '../src/settings/searchRows';
import type { SettingsSchema } from '../src/settings/schema/types';

const SCHEMAS = new Map<string, SettingsSchema>(
    [
        contentSettingsSchema,
        dashboardSettingsSchema,
        editorSettingsSchema(true),
        mediaSettingsSchema,
        navigatorSettingsSchema,
        prayerSettingsSchema,
        projectsSettingsSchema,
        searchSettingsSchema,
        studySettingsSchema,
        syncSettingsSchema,
        tasksCalendarSettingsSchema,
        tasksSettingsSchema,
        weatherSettingsSchema,
    ].map((schema) => [schema.moduleId, schema as SettingsSchema])
);
const IDS = [...SCHEMAS.keys(), 'journal', 'utilities'];

const rowsIn = (locale: Locale) =>
    searchRows({
        t: translatorFor(locale),
        modules: IDS.map((id) => ({ id, name: id, description: '' })),
        hasSettings: (id) => id === 'journal' || SCHEMAS.has(id),
        schemaOf: (id) => SCHEMAS.get(id),
    });
const RU = rowsIn('ru');
const settings = (over: Partial<ZenithSettings> = {}): ZenithSettings => ({
    ...DEFAULT_SETTINGS,
    activeModuleIds: IDS,
    ...over,
});
const found = (label: string, over?: Partial<ZenithSettings>) =>
    RU.filter((r) => r.label === label && r.visible(settings(over)));

describe('settings in Obsidian’s search', () => {
    it.each(Object.keys(DICTS) as Locale[])('%s: every name is there, and once', (locale) => {
        const rows = rowsIn(locale);
        const names = rows.map((r) => r.name);
        expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
        expect(rows.filter((r) => /\b(settings|feature|module|sync)\.\w/.test(r.name))).toEqual([]);
    });

    it('lists every feature that has a page', () => {
        const t = translatorFor('ru');
        const labels = new Set(RU.map((r) => r.label));
        const pages = new Set([...IDS, 'core', NOTIFICATIONS_MODULE]);
        const missing = allFeatures()
            .filter((def) => pages.has(def.moduleId) && !labels.has(t(def.labelKey)))
            .map((def) => def.id);
        expect(missing).toEqual([]);
    });

    it('leads to the page the row is on', () => {
        expect(found('Привычки отмечаются сами')[0]).toMatchObject({
            name: 'Привычки отмечаются сами · journal',
            place: { category: null, moduleId: 'journal' },
        });
        expect(found('Структура хранилища')[0]?.place).toEqual({
            category: 'vault',
            moduleId: null,
        });
    });

    it('names only what is on the page now', () => {
        const auto = translatorFor('ru')('sync.settings.auto');
        expect(found(auto, { syncFilesEnabled: false })).toEqual([]);
        expect(found(auto, { syncFilesEnabled: true })).toHaveLength(1);
        expect(found('Обзоры', { features: { 'journal.reviews': true } }).length).toBeGreaterThan(
            0
        );
    });

    it('finds a module that is off where it is switched on', () => {
        const weather = (activeModuleIds: string[]) =>
            RU.filter(
                (r) =>
                    r.name.startsWith('weather') &&
                    !r.label &&
                    r.visible(settings({ activeModuleIds }))
            ).map((r) => r.place);
        expect(weather(IDS)).toEqual([{ category: null, moduleId: 'weather' }]);
        expect(weather([])).toEqual([{ category: 'modules', moduleId: null }]);
        expect(
            RU.filter(
                (r) => r.label && r.place.moduleId && r.visible(settings({ activeModuleIds: [] }))
            )
        ).toEqual([]);
    });

    // These rows are named by hand; a page that stopped drawing one would leave
    // the search with a name that leads nowhere.
    it.each([
        [
            'the journal',
            JOURNAL_ROWS,
            [
                'settings/components/JournalSettings.tsx',
                'modules/journal/components/ReviewNotesSettings.tsx',
            ],
        ],
        ['the vault', VAULT_ROWS, ['settings/components/SettingsApp.tsx']],
        ['appearance', APPEARANCE_ROWS, ['settings/components/IconPacksSettings.tsx']],
    ] as const)('%s still draws the rows named by hand', (_page, rows, files) => {
        const source = files
            .map((f) => readFileSync(join(__dirname, '../src', f), 'utf8'))
            .join('\n');
        expect(rows.filter((r) => !source.includes(`t('${r.labelKey}')`))).toEqual([]);
    });
});
