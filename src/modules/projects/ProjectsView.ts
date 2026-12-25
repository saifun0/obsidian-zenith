import type { WorkspaceLeaf } from 'obsidian';
import { Root, createRoot } from 'react-dom/client';
import { StrictMode, createElement } from 'react';
import { VIEW_TYPE_PROJECTS } from '../../core/constants';
import { SectionBoundary } from '../../components/shared/SectionBoundary';
import { AppContext } from '../../context/AppContext';
import { ProjectsApp } from './components/ProjectsApp';
import type ZenithPlugin from '../../main';
import { translateNow } from '../../core/i18n';
import { ZenithItemView } from '../../core/viewMenu';

/**
 * ProjectsView — Obsidian ItemView that mounts the React Projects UI.
 */
export class ProjectsView extends ZenithItemView {
    private root: Root | null = null;
    private plugin: ZenithPlugin;

    constructor(leaf: WorkspaceLeaf, plugin: ZenithPlugin) {
        super(leaf);
        this.plugin = plugin;
    }

    getViewType(): string {
        return VIEW_TYPE_PROJECTS;
    }

    getDisplayText(): string {
        return translateNow('module.projects.name');
    }

    getIcon(): string {
        return 'folder-kanban';
    }

    onOpen(): Promise<void> {
        const container = this.contentEl;
        container.empty();
        container.addClass('zenith-root');

        const mountPoint = container.createDiv();
        this.root = createRoot(mountPoint);
        this.root.render(
            createElement(
                StrictMode,
                null,
                createElement(
                    AppContext.Provider,
                    { value: { app: this.app, plugin: this.plugin, menu: this.zenithMenu } },
                    createElement(
                        SectionBoundary,
                        { name: this.getDisplayText() },
                        createElement(ProjectsApp)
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
