import type { WorkspaceLeaf } from 'obsidian';
import { createRoot, Root } from 'react-dom/client';
import { createElement } from 'react';
import { VIEW_TYPE_JOURNAL } from '../../core/constants';
import { SectionBoundary } from '../../components/shared/SectionBoundary';
import { AppContext } from '../../context/AppContext';
import { JournalApp } from './components/JournalApp';
import type ZenithPlugin from '../../main';
import { translateNow } from '../../core/i18n';
import { ZenithItemView } from '../../core/viewMenu';

/**
 * JournalView — Obsidian ItemView that mounts the React JournalApp.
 */
export class JournalView extends ZenithItemView {
    private root: Root | null = null;

    constructor(
        leaf: WorkspaceLeaf,
        private readonly plugin: ZenithPlugin
    ) {
        super(leaf);
    }

    getViewType(): string {
        return VIEW_TYPE_JOURNAL;
    }

    getDisplayText(): string {
        return translateNow('module.journal.name');
    }

    getIcon(): string {
        return 'calendar-days';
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
                    createElement(JournalApp)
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
