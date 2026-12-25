import { BaseModule } from '../../core/IModule';
import { VIEW_TYPE_DASHBOARD } from '../../core/constants';
import { PictureWidget } from './components/PictureWidget';
import { PictureSettings } from './components/PictureSettings';
import { TextSettings, TextWidget } from './components/TextWidget';
import { LinksSettings, LinksWidget } from './components/LinksWidget';
import { TimerSettings, TimerWidget } from './components/TimerWidget';
import { TimerReminderService } from './timerReminders';
import { TIMER_WIDGET_ID } from './timer';
import { utilitiesTranslations } from './i18n';
import type { TranslationTable } from '../../core/i18n';
import type ZenithPlugin from '../../main';

/**
 * UtilitiesModule — the small cards a board is furnished with: a text or a
 * note, a picture, links, a timer.
 *
 * None of them belongs to a view. Each is a thing the user puts on the board
 * and fills in themselves, which is why they are in one module rather than in
 * the dashboard's own: the whole set can be switched off without losing the
 * dashboard, and a board that wants none of it does not list it.
 *
 * It began as the picture module, and its id is still `picture`. The id is
 * what settings, saved profiles and every other device of the same vault know
 * the module by; a new one would switch it off wherever an older build still
 * runs, and take the pictures off those boards with it. The widgets' ids keep
 * the same head for the same reason — and because the gallery files a widget
 * under its module by that head.
 *
 * It has no settings page. What a card shows belongs to that card — a board
 * may hold three texts — so each is set up on the back of its own card.
 *
 * Has no view of its own, so "activate" opens the dashboard the way the
 * navigator and weather modules do.
 */
export class UtilitiesModule extends BaseModule {
    readonly id = 'picture';
    readonly name = 'Utilities';
    readonly description =
        'Small cards for the dashboard: a text or a note, a picture, links and a timer.';
    readonly icon = 'shapes';

    getTranslations(): TranslationTable {
        return utilitiesTranslations;
    }

    private disposers: Array<() => void> = [];
    private timers: TimerReminderService | null = null;

    constructor(plugin: ZenithPlugin) {
        super(plugin);
    }

    onload(): Promise<void> {
        this.disposers.push(
            this.plugin.registerDashboardWidget({
                id: 'picture.text',
                title: 'Text',
                titleKey: 'widget.utilities.text',
                icon: 'letter-text',
                description: 'Your own words, or the top of a note from the vault.',
                descriptionKey: 'widget.utilities.text.desc',
                // Half the board is a reading measure already; the whole of it
                // is a line too long to read.
                sizes: ['sm'],
                defaultSize: 'sm',
                rows: 4,
                order: 78,
                // Content the user supplies: two of them are two different
                // things. The same goes for every card below that says so.
                multiple: true,
                settings: TextSettings,
                autoHeight: true,
                component: TextWidget,
            }),
            this.plugin.registerDashboardWidget({
                id: 'picture.frame',
                title: 'Picture',
                titleKey: 'widget.picture',
                icon: 'image',
                description: 'A photo or a GIF, from a link or from the vault.',
                descriptionKey: 'widget.picture.desc',
                sizes: ['sm', 'md'],
                defaultSize: 'md',
                rows: 2,
                order: 80,
                multiple: true,
                settings: PictureSettings,
                bare: true,
                component: PictureWidget,
            }),
            this.plugin.registerDashboardWidget({
                id: 'picture.links',
                title: 'Links',
                titleKey: 'widget.utilities.links',
                icon: 'link',
                description: 'Zenith’s screens, notes and addresses, a tap away.',
                descriptionKey: 'widget.utilities.links.desc',
                // Rows in as many columns as fit: at full width the same rows,
                // spread thinner.
                sizes: ['sm'],
                defaultSize: 'sm',
                rows: 4,
                // First on a new board, where the navigation launcher it took
                // over from stood.
                order: 42,
                multiple: true,
                settings: LinksSettings,
                autoHeight: true,
                component: LinksWidget,
            }),
            this.plugin.registerDashboardWidget({
                id: TIMER_WIDGET_ID,
                title: 'Timer',
                titleKey: 'widget.utilities.timer',
                icon: 'timer',
                description: 'A countdown that tells you when the time is up.',
                descriptionKey: 'widget.utilities.timer.desc',
                // A number and its buttons: at full width, the same with air.
                sizes: ['sm'],
                defaultSize: 'sm',
                rows: 2,
                autoHeight: true,
                order: 88,
                multiple: true,
                settings: TimerSettings,
                bare: true,
                component: TimerWidget,
            })
        );

        this.timers = new TimerReminderService(this.plugin);
        this.timers.start();
        return Promise.resolve();
    }

    onunload(): Promise<void> {
        this.disposers.forEach((d) => d());
        this.disposers = [];
        this.timers?.stop();
        this.timers = null;
        return Promise.resolve();
    }

    async activateView(): Promise<void> {
        await this.openView(VIEW_TYPE_DASHBOARD);
    }
}
