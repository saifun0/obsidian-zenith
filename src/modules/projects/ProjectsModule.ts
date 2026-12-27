import { BaseModule } from '../../core/IModule';
import { projectsSettingsSchema } from './settings.schema';
import type { SettingsSchema } from '../../settings/schema/types';
import { VIEW_TYPE_PROJECTS } from '../../core/constants';
import { ProjectsView } from './ProjectsView';
import { openProjectSheet } from './openProjectSheet';
import { ProjectsWidget } from './components/ProjectsWidget';
import type ZenithPlugin from '../../main';
import { projectsTranslations } from './i18n';
import type { TranslationTable } from '../../core/i18n';
import { projectsSearchSource } from './searchSource';
import { translateNow } from '../../core/i18n';
import { useZenithStore } from '../../store';
import { keepNamesPaired } from './services/projectFolders';

/**
 * ProjectsModule — Project management, task aggregation and progress tracking.
 */
export class ProjectsModule extends BaseModule {
    readonly id = 'projects';
    readonly name = 'Projects';
    readonly description = 'Project management, task aggregation, progress tracking and deadlines.';
    readonly icon = 'folder-kanban';

    getTranslations(): TranslationTable {
        return projectsTranslations;
    }

    private disposers: Array<() => void> = [];

    constructor(plugin: ZenithPlugin) {
        super(plugin);
    }

    onload(): Promise<void> {
        this.registerView(VIEW_TYPE_PROJECTS, (leaf) => new ProjectsView(leaf, this.plugin));

        this.addViewCommand({
            id: 'open-projects',
            name: translateNow('command.open-projects'),
            callback: () => this.activateView(),
        });

        // Reachable without the view, the way a task is: the form is where a
        // project is described, and wanting to describe one does not imply
        // wanting to look at the other six first.
        this.addCommand({
            id: 'new-project',
            name: translateNow('command.new-project'),
            callback: () => openProjectSheet(this.plugin),
        });

        // Register Projects widget on the dashboard
        this.disposers.push(
            this.plugin.registerDashboardWidget({
                id: 'projects.overview',
                feature: 'projects.widget',
                title: 'Projects',
                titleKey: 'widget.projects',
                description: 'Overview of your active projects and task progress.',
                icon: 'folder-kanban',
                sizes: ['sm', 'md'],
                defaultSize: 'sm',
                rows: 4,
                order: 14,
                // Two projects in a cell four rows tall is mostly an empty cell.
                autoHeight: true,
                opens: { module: 'projects' },
                component: ProjectsWidget,
            })
        );

        this.disposers.push(this.plugin.registerSearchSource(projectsSearchSource(this.plugin)));

        // A project that is a folder is known by its folder and its main note
        // having one name. Renamed in the file tree, one of the two would no
        // longer match — so the other is renamed after it.
        //
        // A moment later, not at once: a folder's rename is announced before
        // the notes inside it have been given their new paths, and the note
        // to rename is looked for by its path.
        const { vault } = this.plugin.app;
        const renamed = vault.on('rename', (file, oldPath) => {
            window.setTimeout(() => {
                const root = useZenithStore.getState().settings.projectsFolderPath;
                void keepNamesPaired(this.plugin.app, root, file, oldPath);
            }, 50);
        });
        this.disposers.push(() => vault.offref(renamed));

        // Register Projects navigation action in the Navigator
        this.disposers.push(
            this.plugin.registerNavAction({
                id: 'projects.view',
                labelKey: 'nav.projects',
                descriptionKey: 'nav.projects.desc',
                icon: 'folder-kanban',
                order: 35,
                viewType: VIEW_TYPE_PROJECTS,
            })
        );
        return Promise.resolve();
    }

    onunload(): Promise<void> {
        this.disposers.forEach((d) => d());
        this.disposers = [];
        return Promise.resolve();
    }

    async activateView(): Promise<void> {
        await this.openView(VIEW_TYPE_PROJECTS);
    }

    getSettingsSchema(): SettingsSchema {
        return projectsSettingsSchema;
    }
}
