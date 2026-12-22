import React, { useMemo, useState } from 'react';
import {
    ChevronRight,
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
import { useTranslation } from '../../core/i18n';
import { localizeModules } from '../../core/moduleLabels';
import { CheckboxCard } from '../../components/ui/CheckboxCard';
import { DynamicIcon } from '../../components/shared/DynamicIcon';
import { ObsidianIcon } from '../../components/shared/ObsidianIcon';
import { VaultScaffoldModal } from '../../core/VaultScaffoldModal';
import { pickIcon } from '../../core/pickIcon';
import { JournalSettings } from './JournalSettings';
import { ProfilesSettings } from './ProfilesSettings';
import { IconPacksSettings } from './IconPacksSettings';
import { AboutPanel, ZenithMark } from './AboutPanel';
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
    const toggleModule = (moduleId: string, checked: boolean) => {
        const active = settings.activeModuleIds;
        const newIds = checked
            ? [...active, moduleId]
            : active.filter((id) => id !== moduleId);
        updateSettings({ activeModuleIds: newIds });
    };

    // ── Root menu ───────────────────────────────────────────────────────────

    const MENU: Array<{ id: SettingsCategory; icon: React.ReactNode; titleKey: string; descKey: string }> = [
        { id: 'general', icon: <Settings size={ICON.lg} />, titleKey: 'settings.general', descKey: 'settings.general.desc' },
        { id: 'appearance', icon: <Palette size={ICON.lg} />, titleKey: 'settings.appearance', descKey: 'settings.appearance.desc' },
        { id: 'notifications', icon: <Bell size={ICON.lg} />, titleKey: 'settings.notifications', descKey: 'settings.notifications.desc' },
        { id: 'profiles', icon: <Layers size={ICON.lg} />, titleKey: 'settings.profiles', descKey: 'settings.profiles.desc' },
        { id: 'vault', icon: <FolderTree size={ICON.lg} />, titleKey: 'settings.vault', descKey: 'settings.vault.desc' },
        { id: 'modules', icon: <LayoutGrid size={ICON.lg} />, titleKey: 'settings.modules', descKey: 'settings.modules.desc' },
        { id: 'about', icon: <Info size={ICON.lg} />, titleKey: 'settings.about', descKey: 'settings.about.desc' },
    ];

    const menuRow = (
        key: string,
        icon: React.ReactNode,
        title: string,
        desc: string,
        onClick: () => void
    ) => (
        // A button, so that Tab reaches it and Enter opens it: as a `div` the
        // whole of the settings was closed to anyone without a pointer.
        <button key={key} type="button" className="zenith-settings__menu-item" onClick={onClick}>
            <span className="zenith-settings__menu-icon">{icon}</span>
            <span className="zenith-settings__menu-text">
                <span className="zenith-settings__menu-title">{title}</span>
                <span className="zenith-settings__menu-desc">{desc}</span>
            </span>
            <ChevronRight size={ICON.lg} className="zenith-settings__menu-chevron" />
        </button>
    );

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
                {/* The module list below announces itself with a label; the
                    plugin's own settings sat above it unannounced, so the two
                    groups read as one list with a caption stuck in the middle.
                    Both are titled now, and the page is symmetric. */}
                <div className="zenith-settings__menu-divider">
                    {t('settings.pluginSettings')}
                </div>
                <div className="zenith-settings__menu">
                    {MENU.map((m) =>
                        menuRow(m.id, m.icon, t(m.titleKey), t(m.descKey), () =>
                            setActiveCategory(m.id)
                        )
                    )}
                    {menuRow(
                        'feedback',
                        <MessageSquarePlus size={ICON.lg} />,
                        t('settings.about.feedback'),
                        t('settings.about.feedback.desc'),
                        () => openFeedbackModal(plugin)
                    )}
                </div>

                {/* Every module's settings, one click from the front door.
                    They are also reachable through Active modules, which is
                    where you go to switch one on — but that is a different
                    errand from changing what an module you already use does,
                    and it was the only way to get here. */}
                {modules.length > 0 && (
                    <>
                        <div className="zenith-settings__menu-divider">
                            {t('settings.moduleSettings')}
                        </div>
                        <div className="zenith-settings__menu">
                            {modules.map((m) =>
                                menuRow(
                                    m.id,
                                    <DynamicIcon name={m.icon ?? ''} fallback={LayoutGrid} size={ICON.lg} />,
                                    m.name,
                                    m.description,
                                    () => setActiveModuleId(m.id)
                                )
                            )}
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
                <div className="zenith-settings__item zenith-settings__item--stack">
                    <div className="zenith-settings__item-info">
                        <span className="zenith-settings__item-name">{t('settings.scaffold')}</span>
                        <span className="zenith-settings__item-desc">{t('settings.scaffold.desc')}</span>
                    </div>
                    <div className="zenith-settings__item-control">
                        <button
                            className="zenith-btn zenith-btn--cta"
                            onClick={() => new VaultScaffoldModal(app).open()}
                        >
                            {t('settings.scaffold.button')}
                        </button>
                    </div>
                </div>
                )}

                {iconsOn && (
                <>
                <div className="zenith-settings__section-label">{t('settings.folderIcons')}</div>
                <div className="zenith-settings__item-desc zenith-settings__item-desc--block">
                    {t('settings.folderIcons.desc')}
                </div>

                {iconEntries.length === 0 ? (
                    <div className="zenith-settings__empty-note">{t('settings.folderIcons.empty')}</div>
                ) : (
                    <div className="zenith-settings__widget-list">
                        {iconEntries.map(([path, iconId]) => (
                            <div key={path} className="zenith-settings__widget-row">
                                <span className="zenith-settings__icon-row-left">
                                    <ObsidianIcon name={iconId} size={ICON.md} />
                                    <span className="zenith-settings__icon-row-path" title={path}>
                                        {path}
                                    </span>
                                </span>
                                <div className="zenith-settings__widget-actions">
                                    <button
                                        className="zenith-btn zenith-btn--outline zenith-btn--icon zenith-btn--md"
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
                                        className="zenith-btn zenith-btn--outline zenith-btn--icon zenith-btn--md"
                                        aria-label={t('a11y.removeIcon')}
                                        onClick={() => plugin.folderIconService.removeIcon(path)}
                                    >
                                        <X size={ICON.sm} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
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
                            onSettings={() => setActiveModuleId(module.id)}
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
            onOpenModuleSettings={(id) =>
                hasSettings(id) ? setActiveModuleId(id) : setActiveCategory('modules')
            }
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
