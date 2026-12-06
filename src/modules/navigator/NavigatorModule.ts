import { BaseModule } from '../../core/IModule';
import { VIEW_TYPE_DASHBOARD, VIEW_TYPE_NAV_PANEL } from '../../core/constants';
import { useZenithStore } from '../../store';
import { navigatorSettingsSchema } from './settings.schema';
import { LinksSettings, LinksWidget } from '../utilities/components/LinksWidget';
import { NavPanelView } from './NavPanelView';
import { openNavPanel } from './openNavPanel';
import type { SettingsSchema } from '../../settings/schema/types';
import type ZenithPlugin from '../../main';
import { navigatorTranslations } from './i18n';
import type { TranslationTable } from '../../core/i18n';
import { translateNow } from '../../core/i18n';

/**
 * NavigatorModule — the side panel: one button per Zenith view.
 *
 * Owns the panel, not the buttons. Each module registers its own nav action
 * (see `navigation.ts`), so it lists what is actually loaded and never has to
 * be edited when a module is added or removed.
 *
 * The launcher card it had is the links card now (`picture.links`), which
 * shows the same screens until it is set up. A launcher still on a board is
 * drawn as one, under its own id and settings, and is no longer offered.
 *
 * The panel lives in the sidebar, not the main area, so "activate" still opens
 * the dashboard.
 */
export class NavigatorModule extends BaseModule {
    readonly id = 'navigator';
    readonly name = 'Navigation';
    readonly description = 'A side panel with a button for every Zenith view.';
    readonly icon = 'compass';

    getTranslations(): TranslationTable {
        return navigatorTranslations;
    }

    private disposers: Array<() => void> = [];

    constructor(plugin: ZenithPlugin) {
        super(plugin);
    }

    onload(): Promise<void> {
        this.disposers.push(
            this.plugin.registerDashboardWidget({
                id: 'navigator.launcher',
                title: 'Navigation',
                titleKey: 'widget.nav',
                icon: 'compass',
                description: 'Jump to any Zenith view — and anywhere a module adds a button.',
                sizes: ['sm'],
                defaultSize: 'sm',
                rows: 4,
                autoHeight: true,
                order: 5,
                retired: true,
                settings: LinksSettings,
                component: LinksWidget,
            })
        );

        this.registerView(VIEW_TYPE_NAV_PANEL, (leaf) => new NavPanelView(leaf, this.plugin));
        this.addCommand({
            id: 'open-side-panel',
            name: translateNow('command.open-side-panel'),
            icon: 'compass',
            callback: () => void openNavPanel(this.plugin),
        });
        this.plugin.app.workspace.onLayoutReady(() => void this.placePanelOnce());
        return Promise.resolve();
    }

    /**
     * Put the panel in the right sidebar the first time Zenith runs with it,
     * without taking the focus. Once only: after that, where it sits — or that
     * it was closed — is the user's choice, and the command brings it back.
     */
    private async placePanelOnce(): Promise<void> {
        const { settings, updateSettings } = useZenithStore.getState();
        if (settings.navigatorPanelPlaced) return;
        updateSettings({ navigatorPanelPlaced: true });
        if (this.plugin.app.workspace.getLeavesOfType(VIEW_TYPE_NAV_PANEL).length > 0) return;
        await openNavPanel(this.plugin, false);
    }

    onunload(): Promise<void> {
        this.disposers.forEach((d) => d());
        this.disposers = [];
        return Promise.resolve();
    }

    async activateView(): Promise<void> {
        await this.openView(VIEW_TYPE_DASHBOARD);
    }

    getSettingsSchema(): SettingsSchema {
        return navigatorSettingsSchema;
    }
}
