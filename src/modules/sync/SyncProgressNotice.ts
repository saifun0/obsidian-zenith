import { translatorNow } from '../../core/i18n';
import { ZenithNotice } from '../../core/zenithNotice';
import { countLine, doneLine, formatBytes, progressRatio, rateLine } from './progressFormat';
import { quickWindow } from './quickWindow';
import type { FileSyncService, FileSyncStatus } from './services/fileSync';
import type { SyncProgress } from './services/SyncEngine';

/**
 * A file run, reported where the user is rather than where the run was started.
 *
 * A sync of a real vault takes minutes, and the only place it said so was a line
 * of text inside the sync page — which is the one page nobody stays on, because
 * they pressed Apply and went back to writing. So the run follows them: a
 * notice that stays up for as long as the transfer does, with the share done in
 * its ring, the count, the rate and what is left.
 *
 * It is a controller rather than a component on purpose. Nothing about a
 * transfer belongs to a view that may or may not be mounted, and Obsidian's
 * notices are the one surface that outlives the tab the work was begun in.
 *
 * Held together by three rules:
 *   · the notice appears only for a run that MOVES something, so pressing
 *     Preview does not flash a bar for the half second it takes to list a
 *     server;
 *   · it never disappears while the run is going, whatever the timeout would
 *     have been — `0` and `hide()` rather than a duration;
 *   · it always ends with a sentence, so a run that finished and a run that was
 *     interrupted do not look the same.
 */

/** How long the finished line stays up before the notice closes itself. */
const LINGER_MS = 5000;
/** How long an error stays up. Longer: there is something to read and act on. */
const ERROR_LINGER_MS = 12000;
/**
 * Redraw at most this often.
 *
 * The engine reports every settled file and a fast server settles a lot of
 * small ones per frame; without this the notice's text nodes are rewritten
 * hundreds of times a second to say the same thing.
 */
const FRAME_MS = 120;
/**
 * A run nobody asked for is not worth a notice until it has lasted this long:
 * most of them carry one note and are over within a second.
 */
const QUIET_MS = 5000;

export class SyncProgressNotice {
    private notice: ZenithNotice | null = null;
    private stopping = false;
    private unsubscribe: (() => void) | null = null;
    private closeTimer: number | null = null;
    private lastDrawAt = 0;
    /** The last progress seen, so the closing line can report the whole run. */
    private last: SyncProgress | null = null;
    private wasRunning = false;

    constructor(
        private readonly service: FileSyncService,
        /** The way to the sync page, for a run that broke. */
        private readonly open?: () => void
    ) {
        this.unsubscribe = service.subscribe((status) => this.onStatus(status));
    }

    dispose(): void {
        this.unsubscribe?.();
        this.unsubscribe = null;
        this.clearTimer();
        this.notice?.hide();
        this.notice = null;
    }

    // ── Reacting to the service ──────────────────────

    private onStatus(status: FileSyncStatus): void {
        if (quickWindow.open) {
            // The window in front is showing this run.
            this.wasRunning = false;
            this.clearTimer();
            this.notice?.hide();
            this.notice = null;
            return;
        }

        if (status.running && status.progress) {
            const { startedAt } = status.progress;
            if (status.quiet && !this.notice && Date.now() - startedAt < QUIET_MS) return;
            this.last = status.progress;
            this.draw(status.progress);
            this.wasRunning = true;
            return;
        }

        if (!status.running && this.wasRunning) {
            this.wasRunning = false;
            this.finish(status);
        }
    }

    /**
     * The run stopped. Say how it stopped.
     *
     * An error leaves the ring where the run broke, in red, with the reason
     * beside it: a silent close plus an error buried on the sync page is how a
     * half-transferred vault goes unnoticed.
     */
    private finish(status: FileSyncStatus): void {
        const notice = this.notice;
        if (!notice) return;
        const t = translatorNow();
        const p = this.last;

        if (status.error) {
            notice.set({
                mark: { ring: p ? progressRatio(p) : 0, tone: 'bad', icon: 'x' },
                title: t('sync.progress.failed'),
                body: status.error,
                action: this.open && { label: t('notify.show'), run: this.open },
            });
            this.close(ERROR_LINGER_MS);
            return;
        }

        const result = status.lastResult;
        const cancelled = result?.cancelled === true;
        const said = p ? [doneLine(p, Date.now(), t)] : [];
        // What the synced files take up on the server, once it is known.
        if (result && !result.refused) {
            said.push(`${t('sync.progress.stored')}: ${formatBytes(result.remoteBytes, t)}`);
        }
        notice.set({
            mark: cancelled
                ? { ring: p ? progressRatio(p) : 0, icon: 'square' }
                : { ring: 1, tone: 'good', icon: 'check' },
            title: t(cancelled ? 'sync.progress.cancelled' : 'sync.progress.done'),
            body: said.join('\n'),
            action: undefined,
        });
        this.close(LINGER_MS);
    }

    // ── Drawing ──────────────────────────────────────

    private draw(p: SyncProgress): void {
        const now = Date.now();
        const notice = this.notice ?? this.show();

        const forced = now - this.lastDrawAt >= FRAME_MS || p.done >= p.total;
        if (!forced) return;
        this.lastDrawAt = now;

        const t = translatorNow();
        const share = progressRatio(p);
        notice.set({
            mark: { ring: share, text: String(Math.round(share * 100)) },
            body: this.stopping
                ? t('sync.progress.stopping')
                : [countLine(p), rateLine(p, now, t)].filter(Boolean).join(' · '),
        });
    }

    private show(): ZenithNotice {
        this.clearTimer();
        const t = translatorNow();
        this.stopping = false;
        this.lastDrawAt = 0;
        this.notice = new ZenithNotice({
            mark: { ring: 0, text: '0' },
            title: t('sync.progress.title'),
            action: {
                label: t('sync.progress.stop'),
                icon: 'square',
                keep: true,
                run: () => {
                    if (this.stopping) return;
                    // The run finishes the files in flight, so the notice
                    // stays and says that it has been heard.
                    this.stopping = true;
                    this.notice?.set({ body: t('sync.progress.stopping'), action: undefined });
                    this.service.cancel();
                },
            },
            timeout: 0,
        });
        return this.notice;
    }

    private close(after: number): void {
        this.clearTimer();
        const notice = this.notice;
        this.notice = null;
        this.last = null;
        this.closeTimer = window.setTimeout(() => {
            notice?.hide();
            this.closeTimer = null;
        }, after);
    }

    private clearTimer(): void {
        if (this.closeTimer !== null) window.clearTimeout(this.closeTimer);
        this.closeTimer = null;
    }
}
