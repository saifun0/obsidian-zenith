import type { Translator } from '../core/i18n';
import { localizeModules } from '../core/moduleLabels';
import { CORE_MODULE, featureEnabled, getFeature, type FeatureId } from '../core/features';
import type { ZenithSettings } from '../store/settingsSlice';
import type { SettingsCategory, SettingsPlace } from './openSettings';
import type { ModuleMenuEntry } from './moduleMenu';
import { appearanceSchema, generalSchema, notificationsSchema } from './schema/coreSchemas';
import { featureOnlySchema, withFeatureGroup } from './schema/featureGroup';
import type { SettingField, SettingsBag, SettingsSchema } from './schema/types';

/**
 * What Obsidian's own settings search knows about Zenith's settings.
 *
 * Read off the same schemas the pages are drawn from, so a setting added to a
 * module is found without being listed a second time. Only the rows no schema
 * describes — the journal's page, the vault's — are named here by hand, and
 * `tests/settingsSearch.test.ts` checks that their pages still draw them.
 */

export interface SearchRow {
    /** What the search lists: the row's own label, then its page. */
    name: string;
    desc?: string;
    place: SettingsPlace;
    /** The label as drawn, to find the row by. Absent for a whole page. */
    label?: string;
    /** Whether the row is on its page right now. Asked on every search. */
    visible: (settings: ZenithSettings) => boolean;
}

interface HandDrawnRow {
    labelKey: string;
    descKey?: string;
    feature?: FeatureId;
}

export const JOURNAL_ROWS: readonly HandDrawnRow[] = [
    { labelKey: 'settings.journalFolder', descKey: 'settings.journalFolder.desc' },
    { labelKey: 'settings.journalFormat', descKey: 'settings.journalFormat.desc' },
    { labelKey: 'settings.journalTemplate', descKey: 'settings.journalTemplate.desc' },
    {
        labelKey: 'settings.journalPrompt',
        descKey: 'settings.journalPrompt.desc',
        feature: 'journal.dailyPrompt',
    },
    {
        labelKey: 'settings.ritual',
        descKey: 'settings.ritual.reminders.desc',
        feature: 'journal.rituals',
    },
    {
        labelKey: 'settings.reviews',
        descKey: 'settings.reviews.desc',
        feature: 'journal.reviews',
    },
    { labelKey: 'settings.journalWeekStart', descKey: 'settings.journalWeekStart.desc' },
    { labelKey: 'settings.journalTrackers', descKey: 'settings.journalTrackers.desc' },
];

export const VAULT_ROWS: readonly HandDrawnRow[] = [
    {
        labelKey: 'settings.scaffold',
        descKey: 'settings.scaffold.desc',
        feature: 'core.vaultScaffold',
    },
    {
        labelKey: 'settings.folderIcons',
        descKey: 'settings.folderIcons.desc',
        feature: 'core.folderIcons',
    },
];

export const APPEARANCE_ROWS: readonly HandDrawnRow[] = [
    { labelKey: 'settings.iconPacks', descKey: 'settings.iconPacks.desc' },
];

export interface SearchSources {
    t: Translator;
    modules: readonly ModuleMenuEntry[];
    /** The same question the settings menu asks — see `moduleHasSettings`. */
    hasSettings: (moduleId: string) => boolean;
    schemaOf: (moduleId: string) => SettingsSchema | undefined;
}

const always = () => true;

/** What a field is called on its page, or null when it has no name to look for. */
function fieldText(field: SettingField, t: Translator): { label: string; desc?: string } | null {
    if (field.type === 'heading') return null;
    if (field.type === 'feature' || (field.type === 'custom' && field.featureId)) {
        const def = getFeature(field.type === 'feature' ? field.key : (field.featureId ?? ''));
        if (!def) return null;
        return { label: t(def.labelKey), desc: t.has(def.descKey) ? t(def.descKey) : undefined };
    }
    const text = field.type === 'custom' ? field.search : field;
    if (!text) return null;
    return { label: t(text.labelKey), desc: text.descKey ? t(text.descKey) : undefined };
}

/** Every row Obsidian's search can land on, in the order of the settings menu. */
export function searchRows({ t, modules, hasSettings, schemaOf }: SearchSources): SearchRow[] {
    const rows: SearchRow[] = [];

    const page = (
        place: SettingsPlace,
        title: string,
        desc: string | undefined,
        shown: SearchRow['visible'],
        schema: SettingsSchema | undefined,
        handDrawn: readonly HandDrawnRow[] = []
    ) => {
        rows.push({ name: title, desc, place, visible: shown });
        // One line per name: two fields may share a label and take turns on
        // the page, and Obsidian wants the names in a list to differ.
        const byLabel = new Map<string, SearchRow>();
        const add = (label: string, about: string | undefined, visible: SearchRow['visible']) => {
            const twin = byLabel.get(label);
            if (twin) {
                const before = twin.visible;
                twin.visible = (s) => before(s) || (shown(s) && visible(s));
                return;
            }
            const row: SearchRow = {
                name: `${label} · ${title}`,
                desc: about,
                place,
                label,
                visible: (s) => shown(s) && visible(s),
            };
            byLabel.set(label, row);
            rows.push(row);
        };

        for (const group of schema ? withFeatureGroup(schema).groups : [])
            for (const field of group.fields) {
                const text = fieldText(field, t);
                if (!text) continue;
                add(text.label, text.desc, (s) => {
                    const values = s as unknown as SettingsBag;
                    return (group.showIf?.(values) ?? true) && (field.showIf?.(values) ?? true);
                });
            }
        for (const { labelKey, descKey, feature } of handDrawn)
            add(
                t(labelKey),
                descKey ? t(descKey) : undefined,
                feature ? (s) => featureEnabled(s, feature) : always
            );
    };

    const category = (
        id: SettingsCategory,
        schema?: SettingsSchema,
        handDrawn?: readonly HandDrawnRow[]
    ) =>
        page(
            { category: id, moduleId: null },
            t(`settings.${id}`),
            t(`settings.${id}.desc`),
            always,
            schema,
            handDrawn
        );

    category('general', generalSchema);
    category('appearance', appearanceSchema, APPEARANCE_ROWS);
    category('notifications', notificationsSchema);
    category('profiles');
    category('vault', featureOnlySchema(CORE_MODULE), VAULT_ROWS);
    category('modules');
    category('about');

    const modulesTitle = t('settings.modules');
    for (const module of localizeModules(t, modules)) {
        const on: SearchRow['visible'] = (s) => s.activeModuleIds.includes(module.id);
        const isJournal = module.id === 'journal';
        const schema = isJournal ? featureOnlySchema('journal') : schemaOf(module.id);
        const configurable = hasSettings(module.id);
        if (configurable)
            page(
                { category: null, moduleId: module.id },
                module.name,
                module.description,
                on,
                schema,
                isJournal ? JOURNAL_ROWS : []
            );
        // A module that is off, or has nothing to set, is found where it is
        // switched on.
        rows.push({
            name: `${module.name} · ${modulesTitle}`,
            desc: module.description,
            place: { category: 'modules', moduleId: null },
            visible: (s) => !configurable || !on(s),
        });
    }

    return rows;
}

/** An element's own words, without those of the hint button inside it. */
const ownText = (el: Element): string =>
    Array.from(el.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? '')
        .join('')
        .trim();

/** The row on the page under `label` — or the section, when that is what it names. */
export function findSearchRow(root: HTMLElement, label: string): HTMLElement | null {
    for (const selector of ['.zenith-settings__item-name', '.zenith-settings__section-label'])
        for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector)))
            if (ownText(el) === label.trim())
                return el.closest<HTMLElement>('.zenith-settings__item') ?? el;
    return null;
}
