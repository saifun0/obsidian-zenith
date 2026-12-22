import type ZenithPlugin from '../../../main';
import { featureEnabled } from '../../../core/features';
import { getTodayString } from '../../../core/dateUtils';
import { openFileAtLine } from '../../../core/openInVault';
import { translateNow } from '../../../core/i18n';
import { useZenithStore } from '../../../store';
import { actionNotice } from '../../../core/undoNotice';
import { weekToReview } from './autoReview';
import { entriesByDate } from './journalStats';
import { ensureReviewNote, reviewPath } from './reviewNotes';

/**
 * How long to wait before writing. On opening the vault another device's notes
 * may still be on their way, its review of the same week among them.
 */
const SETTLE_MS = 30_000;

/**
 * Puts together the review of the week that has ended, once.
 *
 * It looks when the journal is read or written, so nothing runs in between and
 * nothing at all runs while the feature is off.
 */
export class AutoReviewService {
    private disposers: Array<() => void> = [];
    private waiting: number | null = null;

    constructor(private readonly plugin: ZenithPlugin) {}

    start(): void {
        this.disposers.push(
            useZenithStore.subscribe(
                (s) => s.journalEntries,
                () => this.look()
            )
        );
        this.look();
    }

    stop(): void {
        this.disposers.forEach((d) => d());
        this.disposers = [];
        if (this.waiting !== null) window.clearTimeout(this.waiting);
        this.waiting = null;
    }

    private due() {
        const { settings, journalEntries } = useZenithStore.getState();
        if (!featureEnabled(settings, 'journal.autoReview')) return null;
        return weekToReview(
            entriesByDate(journalEntries),
            getTodayString(),
            settings.journalWeekStart,
            settings.journalAutoReviewed
        );
    }

    private look(): void {
        if (this.waiting !== null || !this.due()) return;
        this.waiting = window.setTimeout(() => {
            this.waiting = null;
            void this.write();
        }, SETTLE_MS);
    }

    private async write(): Promise<void> {
        const range = this.due();
        if (!range) return;
        const { settings, updateSettings } = useZenithStore.getState();
        const { app } = this.plugin;
        // Remembered before it is written: a note that cannot be made is not
        // tried again on every edit for a week.
        updateSettings({ journalAutoReviewed: range.start });
        if (app.vault.getAbstractFileByPath(reviewPath(settings, range))) return;
        try {
            const file = await ensureReviewNote(app, settings, range);
            actionNotice(
                translateNow('review.auto.ready'),
                translateNow('review.auto.open'),
                () => {
                    void openFileAtLine(app, file.path);
                }
            );
        } catch (err) {
            console.error('Zenith: failed to put the week’s review together:', err);
        }
    }
}
