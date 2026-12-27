import { BaseModule } from '../../core/IModule';
import { contentSettingsSchema } from './settings.schema';
import type { SettingsSchema } from '../../settings/schema/types';
import { VIEW_TYPE_CONTENT } from '../../core/constants';
import { ContentView } from './ContentView';
import { ChallengeWidget } from './components/ChallengeWidget';
import { ContentWidget } from './components/ContentWidget';
import type ZenithPlugin from '../../main';
import { contentTranslations } from './i18n';
import type { TranslationTable } from '../../core/i18n';
import { contentSearchSource } from './searchSource';
import { useZenithStore } from '../../store';
import { featureEnabled } from '../../core/features';
import { translateNow } from '../../core/i18n';

/**
 * ContentModule — gallery-style content tracker.
 * Parses .md files with YAML frontmatter for books, movies, shows, games, etc.
 */
export class ContentModule extends BaseModule {
    readonly id = 'content';
    readonly name = 'Content';
    readonly description =
        'A library of books, films, shows, anime and games: status, progress, ratings and stats.';
    readonly icon = 'file-text';

    getTranslations(): TranslationTable {
        return contentTranslations;
    }

    private disposers: Array<() => void> = [];

    constructor(plugin: ZenithPlugin) {
        super(plugin);
    }

    onload(): Promise<void> {
        this.registerView(VIEW_TYPE_CONTENT, (leaf) => new ContentView(leaf, this.plugin));

        this.addViewCommand({
            id: 'open-content',
            name: translateNow('command.open-content'),
            callback: () => this.activateView(),
        });

        this.addCommand({
            id: 'find-content-series',
            name: translateNow('command.find-content-series'),
            checkCallback: (checking) => {
                if (!featureEnabled(useZenithStore.getState().settings, 'content.series')) return false;
                if (!checking) {
                    void this.activateView().then(() =>
                        useZenithStore.getState().setContentRequest('findSeries')
                    );
                }
                return true;
            },
        });

        // Contribute the Content widget to the dashboard.
        this.disposers.push(
            this.plugin.registerDashboardWidget({
                id: 'content.overview',
                feature: 'content.widget',
                title: 'Content',
                titleKey: 'widget.content',
                description: 'Library status at a glance and what to continue next.',
                icon: 'library',
                // Small is real now: the card leads with one item and a
                // meter, which is a composition a half-width cell can hold.
                sizes: ['sm', 'md'],
                defaultSize: 'sm',
                rows: 4,
                autoHeight: true,
                order: 12,
                opens: { module: 'content' },
                component: ContentWidget,
            }),
            this.plugin.registerDashboardWidget({
                id: 'content.challenge',
                feature: 'content.challenge',
                title: 'Reading challenge',
                titleKey: 'widget.challenge',
                description: "This year's goals, and whether the pace keeps up.",
                icon: 'target',
                sizes: ['sm'],
                defaultSize: 'sm',
                rows: 2,
                autoHeight: true,
                order: 41,
                opens: { module: 'content' },
                component: ChallengeWidget,
            })
        );

        this.disposers.push(this.plugin.registerSearchSource(contentSearchSource(this.plugin)));

        this.disposers.push(
            this.plugin.registerNavAction({
                id: 'content.view',
                labelKey: 'nav.content',
                descriptionKey: 'nav.content.desc',
                icon: 'library',
                order: 40,
                viewType: VIEW_TYPE_CONTENT,
            })
        );
        return Promise.resolve();
    }

    onunload(): Promise<void> {
        this.disposers.forEach((d) => d());
        this.disposers = [];
        // NOTE: leaves are intentionally left attached (see TasksModule).
        return Promise.resolve();
    }

    async activateView(): Promise<void> {
        await this.openView(VIEW_TYPE_CONTENT);
    }

    getSettingsSchema(): SettingsSchema {
        return contentSettingsSchema;
    }
}
