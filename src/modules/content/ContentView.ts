import type { WorkspaceLeaf } from 'obsidian';
import { Root, createRoot } from 'react-dom/client';
import { StrictMode, createElement } from 'react';
import { VIEW_TYPE_CONTENT } from '../../core/constants';
import { SectionBoundary } from '../../components/shared/SectionBoundary';
import { AppContext } from '../../context/AppContext';
import { ContentApp } from './components/ContentApp';
import type ZenithPlugin from '../../main';
import { translateNow } from '../../core/i18n';
import { ZenithItemView } from '../../core/viewMenu';

/**
 * ContentView — Obsidian ItemView that mounts the React Content UI.
 */
export class ContentView extends ZenithItemView {
    private root: Root | null = null;
    private plugin: ZenithPlugin;

    constructor(leaf: WorkspaceLeaf, plugin: ZenithPlugin) {
        super(leaf);
        this.plugin = plugin;
    }

    getViewType(): string {
        return VIEW_TYPE_CONTENT;
    }

    getDisplayText(): string {
        return translateNow('module.content.name');
    }

    getIcon(): string {
        return 'library';
    }

    onOpen(): Promise<void> {
        const container = this.contentEl;
        container.empty();
        container.addClass('zenith-root');

        const mountPoint = container.createDiv();
        this.root = createRoot(mountPoint);
        this.root.render(
            createElement(StrictMode, null,
                createElement(AppContext.Provider,
                    { value: { app: this.app, plugin: this.plugin, menu: this.zenithMenu } },
                    createElement(
                        SectionBoundary,
                        { name: this.getDisplayText() },
                        createElement(ContentApp)
                    )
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
