import type { WorkspaceLeaf } from 'obsidian';
import { createRoot, Root } from 'react-dom/client';
import { createElement } from 'react';
import { VIEW_TYPE_PRAYER } from '../../core/constants';
import { SectionBoundary } from '../../components/shared/SectionBoundary';
import { AppContext } from '../../context/AppContext';
import { PrayerApp } from './components/PrayerApp';
import type ZenithPlugin from '../../main';
import { translateNow } from '../../core/i18n';
import { ZenithItemView } from '../../core/viewMenu';

/**
 * PrayerView — the tracker as a page of its own, beside the journal and the
 * tasks.
 *
 * It was a modal for a while, on the reasoning that it is opened to answer
 * one question and closed. The owner asked for the page back (2026-12-06): a
 * modal over the dashboard could not be kept open beside a note, split, or
 * reached like every other part of Zenith, and it was the one screen that
 * looked like a dialog among pages.
 */
export class PrayerView extends ZenithItemView {
    private root: Root | null = null;

    constructor(
        leaf: WorkspaceLeaf,
        private readonly plugin: ZenithPlugin
    ) {
        super(leaf);
    }

    getViewType(): string {
        return VIEW_TYPE_PRAYER;
    }

    getDisplayText(): string {
        return translateNow('module.prayer.name');
    }

    getIcon(): string {
        return 'moon-star';
    }

    onOpen(): Promise<void> {
        const container = this.containerEl.children[1] as HTMLElement;
        container.empty();
        container.addClass('zenith-root');

        const mountPoint = container.createDiv();
        this.root = createRoot(mountPoint);

        this.root.render(
            createElement(
                AppContext.Provider,
                { value: { app: this.app, plugin: this.plugin, menu: this.zenithMenu } },
                createElement(
                    SectionBoundary,
                    { name: this.getDisplayText() },
                    createElement(PrayerApp)
                )
            )
        );
        return Promise.resolve();
    }

    onClose(): Promise<void> {
        this.root?.unmount();
        this.root = null;
        return Promise.resolve();
    }
}
