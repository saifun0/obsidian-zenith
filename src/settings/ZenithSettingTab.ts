import {
    App,
    Platform,
    PluginSettingTab,
    requireApiVersion,
    type SettingDefinition,
    type SettingDefinitionItem,
} from 'obsidian';
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot, Root } from 'react-dom/client';
import ZenithPlugin from '../main';
import { AppContext } from '../context/AppContext';
import { subscribeTranslations, translatorNow } from '../core/i18n';
import { useZenithStore } from '../store';
import { SettingsApp } from './components/SettingsApp';
import { moduleHasSettings, type SettingsPlace } from './openSettings';
import { findSearchRow, searchRows, type SearchRow } from './searchRows';

/**
 * The settings tab: one React app, mounted into the pane.
 *
 * Obsidian 1.13 draws a tab from `getSettingDefinitions()` and reads its search
 * from the same list. The app is one definition there, a row that renders
 * itself, and the settings inside it are the others: named for the search,
 * never shown (`.zenith-settings-index`). Before 1.13 there is no such search,
 * and `display()` mounts the same app.
 */
export class ZenithSettingTab extends PluginSettingTab {
    plugin: ZenithPlugin;
    private reactRoot: Root | null = null;
    private host: HTMLElement | null = null;
    /** Stops measuring what the phone's header covers of this page. */
    private unwatch?: () => void;
    /** Goes up with every page opened from outside, so the app starts over on it. */
    private visit = 0;
    /** What the search can find, by the name it is listed under. */
    private rows = new Map<string, SearchRow>();

    constructor(app: App, plugin: ZenithPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    /** Keep the names in Obsidian's search in the language of the interface. */
    followLanguage(): () => void {
        const refresh = () => {
            if (requireApiVersion('1.13.0')) this.update();
        };
        const disposers = [
            useZenithStore.subscribe((state) => state.settings.language, refresh),
            subscribeTranslations(refresh),
        ];
        return () => disposers.forEach((dispose) => dispose());
    }

    getSettingDefinitions(): SettingDefinitionItem[] {
        const { moduleManager } = this.plugin;
        const rows = searchRows({
            t: translatorNow(),
            modules: moduleManager.getAvailableManifests(),
            hasSettings: (id) => moduleHasSettings(this.plugin, id),
            schemaOf: (id) => moduleManager.getSchema(id),
        });
        this.rows = new Map(rows.map((row) => [row.name, row]));
        return [
            {
                type: 'group',
                items: [
                    {
                        name: '',
                        searchable: false,
                        render: ({ settingEl, infoEl, controlEl }, { listEl }) => {
                            // Not a row in a card of Obsidian's, but the page.
                            settingEl.removeClass('setting-item');
                            listEl.removeClass('setting-items');
                            listEl.closest('.setting-group')?.removeClass('setting-group');
                            infoEl.hide();
                            controlEl.hide();
                            this.mount(settingEl);
                        },
                    },
                ],
            },
            {
                type: 'group',
                cls: 'zenith-settings-index',
                items: rows.map(({ name, desc, visible }) => ({
                    name,
                    desc,
                    visible: () => visible(useZenithStore.getState().settings),
                })),
            },
        ];
    }

    /**
     * Where a search result leads: Obsidian asks for the element to scroll to
     * and highlight. Not in the published typings; were it gone, a result would
     * open the settings at the front.
     */
    getElementForDefinition(definition: SettingDefinition): HTMLElement | undefined {
        const row = this.rows.get(definition.name);
        if (!row || !this.host) return undefined;
        // Drawn before it is asked for, not on React's next turn.
        flushSync(() => this.show(row.place));
        this.containerEl.scrollTop = 0;
        const el = row.label ? findSearchRow(this.host, row.label) : null;
        // The keyboard follows the search to the row.
        if (el) el.tabIndex = -1;
        return el ?? undefined;
    }

    display(): void {
        this.containerEl.empty();
        this.mount(this.containerEl);
    }

    /** Put the app into `parent` — the one already running, if there is one. */
    private mount(parent: HTMLElement): void {
        const { containerEl } = this;
        // Add specific class to override Obsidian's modal styles
        containerEl.addClass('zenith-custom-settings-container');

        // On mobile Obsidian floats the title and the back/close buttons over
        // this scroll area rather than above it, so the padding we zero out for
        // the desktop layout is exactly what was keeping the first row clear of
        // them. Flagged as a class rather than a width media query: a narrow
        // desktop window is not a phone and has none of that chrome.
        containerEl.toggleClass('is-mobile-settings', Platform.isMobile);

        if (this.host) {
            if (this.host.parentElement !== parent) parent.appendChild(this.host);
            return;
        }

        this.host = parent.createDiv('zenith-settings-wrapper zenith-surface');
        this.reactRoot = createRoot(this.host);
        this.show();

        this.unwatch = this.plugin.mobileInsets?.watchSettings(containerEl);
    }

    /**
     * Draw the app on a page. The Obsidian App and the plugin come through
     * context, so components never reach for the `window.app` global.
     */
    private show(start?: SettingsPlace): void {
        this.reactRoot?.render(
            React.createElement(
                AppContext.Provider,
                { value: { app: this.app, plugin: this.plugin } },
                React.createElement(SettingsApp, { key: ++this.visit, start })
            )
        );
    }

    hide(): void {
        this.reactRoot?.unmount();
        this.reactRoot = null;
        this.host = null;
        this.unwatch?.();
        this.unwatch = undefined;
        this.containerEl.removeClass('zenith-custom-settings-container');
        this.containerEl.removeClass('is-mobile-settings');
    }
}
