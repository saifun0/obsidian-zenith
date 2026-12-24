import React, { useMemo, useState } from 'react';
import {
    ArrowLeft,
    Settings,
    LayoutGrid,
    Palette,
    FolderTree,
    Pencil,
    X,
    Info,
    Bell,
    Layers,
    MessageSquarePlus,
} from 'lucide-react';
import { useZenithStore } from '../../store';
import { useApp } from '../../context/AppContext';
import { intlLocale, useTranslation, type Translator } from '../../core/i18n';
import { localizeModules } from '../../core/moduleLabels';
import { CheckboxCard } from '../../components/ui/CheckboxCard';
import { DynamicIcon } from '../../components/shared/DynamicIcon';
import { ObsidianIcon } from '../../components/shared/ObsidianIcon';
import { VaultScaffoldModal } from '../../core/VaultScaffoldModal';
import { pickIcon } from '../../core/pickIcon';
import { JournalSettings } from './JournalSettings';
import { ProfilesSettings } from './ProfilesSettings';
import { IconPacksSettings } from './IconPacksSettings';
import { AboutPanel } from './AboutPanel';
import { MenuRow } from './MenuRow';
import { ZenithMark } from './ZenithMark';
import { ActionButton, SettingRow } from '../controls';
import type { ZenithSettings } from '../../store/settingsSlice';
import { DebugPanel } from './debug/DebugPanel';
import { openFeedbackModal } from '../../core/feedback/FeedbackModal';
import { configurableModules } from '../moduleMenu';
import { CoreSettingsForm } from '../schema/CoreSettingsForm';
import { appearanceSchema, generalSchema, notificationsSchema } from '../schema/coreSchemas';
import { featureOnlySchema } from '../schema/featureGroup';
import { CORE_MODULE, featureEnabled } from '../../core/features';
import {
    moduleHasSettings,
    SETTINGS_FRONT,
    takeSettingsPlace,
    type SettingsCategory,
    type SettingsPlace,
} from '../openSettings';

import { ICON } from '../../components/shared/iconSize';
const CORE_FEATURES = featureOnlySchema(CORE_MODULE);

/** «Казань, русский»: the two things General is opened for. */
function generalSummary(settings: ZenithSettings, t: Translator): string {
    const locale = intlLocale(t.locale);
    let language: string | undefined;
    try {
        language = new Intl.DisplayNames([locale], { type: 'language' }).of(t.locale);
    } catch {
        // An old WebView without the names: the place alone will do.
    }
    return [settings.location?.name, language].filter(Boolean).join(', ');
}

/** When Zenith keeps quiet, if it does. */
function quietHours(settings: ZenithSettings, t: Translator): string | undefined {
    if (settings.notifyQuietFrom < 0) return undefined;
    const hour = (h: number) => `${h}:00`;
    return t('settings.notifications.quiet', {
        from: hour(settings.notifyQuietFrom),
        to: hour(settings.notifyQuietTo),
    });
}

export const SettingsApp: React.FC<{ start?: SettingsPlace }> = ({ start }) => {
    const { app, plugin } = useApp();
    const t = useTranslation();

    const settings = useZenithStore((state) => state.settings);
    // No `|| []` here. `availableModules` is typed as an array and starts as
    // one, and an array — empty or not — is truthy, so that fallback could
    // never run: it defended against a state the store cannot be in, while
    // making every static analyser assume a fresh array each render.
    const discovered = useZenithStore((state) => state.availableModules);
    const updateSettings = useZenithStore((state) => state.updateSettings);

    // Every list on this page reads the translated name, including the one that
    // sorts alphabetically — sorting on the English original would order the
    // rows by text nobody on screen can see.
    const availableModules = useMemo(
        () => localizeModules(t, discovered),
        [t, discovered]
    );

    // Opened onto the page the search or a link asked for, and at the front
    // otherwise. Taken here and not by the tab: on opening, Obsidian draws the
    // last tab and then the one asked for, and only the second gets this far.
    const [first] = useState(() => start ?? takeSettingsPlace() ?? SETTINGS_FRONT);
    const [activeCategory, setActiveCategory] = useState(first.category);
    const [activeModuleId, setActiveModuleId] = useState(first.moduleId);
    const iconCount = Object.keys(settings.folderIcons).length;
    const toggleModule = (moduleId: string, checked: boolean) => {
        const active = settings.activeModuleIds;
        const newIds = checked
            ? [...active, moduleId]
            : active.filter((id) => id !== moduleId);
        updateSettings({ activeModuleIds: newIds });
    };

    // ── Root menu ───────────────────────────────────────────────────────────

    const MENU: Array<{ id: SettingsCategory; icon: React.ReactNode; value?: React.ReactNode }> = [
        { id: 'general', icon: <Settings size={ICON.lg} />, value: generalSummary(settings, t) },
        {
            id: 'appearance',
            icon: <Palette size={ICON.lg} />,
            value: <span className="zenith-settings__accent" aria-hidden="true" />,
        },
        { id: 'notifications', icon: <Bell size={ICON.lg} />, value: quietHours(settings, t) },
        { id: 'profiles', icon: <Layers size={ICON.lg} />, value: settings.profileUndo?.name },
        {
            id: 'vault',
            icon: <FolderTree size={ICON.lg} />,
            value: iconCount ? t.plural('settings.iconPacks.icons', iconCount) : undefined,
        },
        {
            id: 'modules',
            icon: <LayoutGrid size={ICON.lg} />,
            value: t('settings.about.modulesCount', {
                active: availableModules.filter((m) => settings.activeModuleIds.includes(m.id))
                    .length,
                total: availableModules.length,
            }),
        },
        { id: 'about', icon: <Info size={ICON.lg} />, value: <bdi>{plugin.manifest.version}</bdi> },
    ];

    /**
     * Whether a module has anything to show on a settings page. It has to agree
     * with `renderModuleSettings`, or the list offers a row that opens nothing,
     * or hides one that would have worked — see `moduleHasSettings`.
     */
    const hasSettings = (id: string) => moduleHasSettings(plugin, id);

    const renderRootMenu = () => {
        const modules = configurableModules(
            availableModules,
            settings.activeModuleIds,
            hasSettings
        );

        return (
            <>
                <h3 className="zenith-settings__section-label">{t('settings.pluginSettings')}</h3>
                <div className="zenith-settings__menu">
                    {MENU.map((m) => (
                        <MenuRow
                            key={m.id}
                            icon={m.icon}
                            title={t(`settings.${m.id}`)}
                            value={m.value}
                            onClick={() => setActiveCategory(m.id)}
                        />
                    ))}
                    <MenuRow
                        icon={<MessageSquarePlus size={ICON.lg} />}
                        title={t('settings.about.feedback')}
                        onClick={() => openFeedbackModal(plugin)}
                    />
                </div>

                {/* Every module's settings, one click from the front door.
                    They are also reachable through Active modules, which is
                    where you go to switch one on — but that is a different
                    errand from changing what an module you already use does,
                    and it was the only way to get here. */}
                {modules.length > 0 && (
                    <>
                        <h3 className="zenith-settings__section-label">
                            {t('settings.moduleSettings')}
                        </h3>
                        <div className="zenith-settings__menu">
                            {modules.map((m) => (
                                <MenuRow
                                    key={m.id}
                                    icon={
                                        <DynamicIcon
                                            name={m.icon ?? ''}
                                            fallback={LayoutGrid}
                                            size={ICON.lg}
                                        />
                                    }
                                    title={m.name}
                                    onClick={() => setActiveModuleId(m.id)}
                                />
                            ))}
                        </div>
                    </>
                )}
            </>
        );
    };

    // ── General ─────────────────────────────────────────────────────────────

    const renderGeneral = () => (
        <div className="zenith-settings__content">
            <CoreSettingsForm schema={generalSchema} />
        </div>
    );

    const renderAppearance = () => (
        <div className="zenith-settings__content">
            <CoreSettingsForm schema={appearanceSchema} />
            <IconPacksSettings />
        </div>
    );

    // ── Vault (structure + folder icons) ────────────────────────────────────

    const renderVault = () => {
        const iconEntries = Object.entries(settings.folderIcons);
        const scaffoldOn = featureEnabled(settings, 'core.vaultScaffold');
        const iconsOn = featureEnabled(settings, 'core.folderIcons');

        return (
            <div className="zenith-settings__content">
                {/* What no module owns has its switches here, on the page of
                    the two things they switch. */}
                <CoreSettingsForm schema={CORE_FEATURES} />

                {scaffoldOn && (
                    <div className="zenith-settings__card">
                        <SettingRow
                            label={t('settings.scaffold')}
                            desc={t('settings.scaffold.desc')}
                            group
                            compact
                        >
                            <ActionButton
                                label={t('settings.scaffold.button')}
                                onClick={() => new VaultScaffoldModal(app).open()}
                            />
                        </SettingRow>
                    </div>
                )}

                {iconsOn && (
                    <>
                        <h3 className="zenith-settings__section-label">
                            {t('settings.folderIcons')}
                        </h3>
                        <p className="zenith-settings__item-desc zenith-settings__item-desc--block">
                            {t('settings.folderIcons.desc')}
                        </p>
                        <div className="zenith-settings__card">
                            {iconEntries.length === 0 && (
                                <div className="zenith-settings__empty-note">
                                    {t('settings.folderIcons.empty')}
                                </div>
                            )}
                            {iconEntries.map(([path, iconId]) => (
                                <div
                                    key={path}
                                    className="zenith-settings__item zenith-settings__item--compact"
                                >
                                    <span className="zenith-settings__icon-row-left">
                                        <ObsidianIcon name={iconId} size={ICON.md} />
                                        <span className="zenith-settings__icon-row-path" title={path}>
                                            {path}
                                        </span>
                                    </span>
                                    <div className="zenith-settings__widget-actions">
                                        <button
                                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                                            aria-label={t('a11y.changeIcon')}
                                            onClick={() =>
                                                pickIcon(plugin, iconId, (id) =>
                                                    plugin.folderIconService.setIcon(path, id)
                                                )
                                            }
                                        >
                                            <Pencil size={ICON.sm} />
                                        </button>
                                        <button
                                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                                            aria-label={t('a11y.removeIcon')}
                                            onClick={() => plugin.folderIconService.removeIcon(path)}
                                        >
                                            <X size={ICON.sm} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </div>
        );
    };

    // ── Per-module settings ─────────────────────────────────────────────────

    const renderModuleSettings = (id: string) => {
        // The journal brings its own page (habits editor, template, the core
        // Daily notes conflict check) rather than a handful of fields.
        if (id === 'journal') {
            return (
                <JournalSettings />
            );
        }

        // A module that describes its settings renders itself.
        const schema = plugin.moduleManager.get(id)?.getSettingsSchema?.();
        if (schema) {
            return (
                <div className="zenith-settings__content">
                    <CoreSettingsForm schema={schema} />
                </div>
            );
        }

        // Nothing left in the old hardcoded table: every built-in module now
        // publishes a schema, and anything without one genuinely has nothing to
        // configure.
        return (
            <div className="zenith-settings__content">
                <div className="zenith-settings__empty-note">{t('settings.moduleNoSettings')}</div>
            </div>
        );
    };

    // ── Modules ─────────────────────────────────────────────────────────────

    const renderModules = () => {
        return (
            <div className="zenith-settings__content">
                <div className="zenith-settings__module-grid">
                    {availableModules.map((module) => (
                        <CheckboxCard
                            key={module.id}
                            title={module.name}
                            description={module.description}
                            iconName={module.icon}
                            checked={settings.activeModuleIds.includes(module.id)}
                            onChange={(checked) => toggleModule(module.id, checked)}
                            onSettings={
                                settings.activeModuleIds.includes(module.id) && hasSettings(module.id)
                                    ? () => setActiveModuleId(module.id)
                                    : undefined
                            }
                        />
                    ))}
                </div>
            </div>
        );
    };

    // ── About ───────────────────────────────────────────────────────────────

    const renderAbout = () => (
        <AboutPanel
            availableModules={availableModules}
            activeModuleIds={settings.activeModuleIds}
            onOpenModules={() => setActiveCategory('modules')}
            onOpenDebug={() => setActiveCategory('debug')}
        />
    );

    // ── Shell ───────────────────────────────────────────────────────────────

    const CATEGORY_TITLE: Record<SettingsCategory, string> = {
        general: 'settings.general',
        appearance: 'settings.appearance',
        notifications: 'settings.notifications',
        profiles: 'settings.profiles',
        vault: 'settings.vault',
        modules: 'settings.modules',
        about: 'settings.about',
        debug: 'settings.about.debug',
    };

    return (
        <div className="zenith-settings" dir={t.locale === 'ar' ? 'rtl' : 'ltr'}>
            {/* A drill-down's header IS the page title, and nothing under it
                draws a line the way the root page's first group label does. */}
            <div
                className={`zenith-settings__header${
                    activeCategory || activeModuleId ? ' zenith-settings__header--nested' : ''
                }`}
            >
                {activeModuleId ? (
                    <button className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-settings__back-btn" onClick={() => setActiveModuleId(null)}>
                        <ArrowLeft size={ICON.md} />
                        <span className="zenith-settings__back-text">
                            {availableModules.find((m) => m.id === activeModuleId)?.name ?? t('settings.modules')}
                        </span>
                    </button>
                ) : activeCategory ? (
                    <button
                        className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-settings__back-btn"
                        // Debug is reached from About, so back goes there and
                        // not to the root — the way in is the way out.
                        onClick={() =>
                            setActiveCategory(activeCategory === 'debug' ? 'about' : null)
                        }
                    >
                        <ArrowLeft size={ICON.md} />
                        <span className="zenith-settings__back-text">{t(CATEGORY_TITLE[activeCategory])}</span>
                    </button>
                ) : (
                    <h2 className="zenith-settings__title">
                        <ZenithMark size={ICON.lg} className="zenith-settings__title-icon" />
                        {t('settings.title')}
                    </h2>
                )}
            </div>

            <div className="zenith-settings__body">
                {activeModuleId ? (
                    renderModuleSettings(activeModuleId)
                ) : (
                    <>
                        {!activeCategory && renderRootMenu()}
                        {activeCategory === 'general' && renderGeneral()}
                        {activeCategory === 'appearance' && renderAppearance()}
                        {activeCategory === 'profiles' && <ProfilesSettings />}
                        {activeCategory === 'notifications' && (
                            <div className="zenith-settings__content">
                                <CoreSettingsForm schema={notificationsSchema} />
                            </div>
                        )}
                        {activeCategory === 'vault' && renderVault()}
                        {activeCategory === 'modules' && renderModules()}
                        {activeCategory === 'about' && renderAbout()}
                        {activeCategory === 'debug' && <DebugPanel />}
                    </>
                )}
            </div>
        </div>
    );
};
