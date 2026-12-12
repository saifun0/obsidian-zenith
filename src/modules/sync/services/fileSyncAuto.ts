import { Notice, debounce, type EventRef, type TAbstractFile } from 'obsidian';
import { useZenithStore } from '../../../store';
import { translateNow } from '../../../core/i18n';
import { autoHold, planSignature, type AutoHold } from '../autoPolicy';
import type { FileSyncService } from './fileSync';
import type ZenithPlugin from '../../../main';

/**
 * File sync, without being asked.
 *
 * The engine underneath has always been able to do this; what it lacked was
 * anyone to press the button. Every run began with the user opening the sync
 * page and working through Test → Preview → Apply, which is the right ceremony
 * for a tool you distrust and far too much for one you rely on. A vault that
 * only syncs when you remember to sync it is a vault that is usually stale.
 *
 * So this presses the button, and the whole design is about when NOT to:
 *
 *   · it previews first, always — the automatic path and the manual one run
 *     the same two steps in the same order, and the only difference is who
 *     approves the plan;
 *   · it applies only what `autoHold` clears, and leaves everything else
 *     sitting on the sync page as a plan waiting to be read;
 *   · it never starts a run on top of one the user began, and never discards a
 *     plan they are looking at.
 *
 * Four things wake it: startup, a timer, the window regaining focus, and the
 * vault going quiet after an edit. The last is the one that makes it feel
 * immediate rather than scheduled, and also the one most able to make a
 * nuisance of itself — see `QUIET_MS` and `MIN_GAP_MS`.
 */

/**
 * How long the vault must be still before an edit counts as finished.
 *
 * Long enough to cover a writing session's natural pauses. A shorter window
 * turns one paragraph into three separate syncs of the same file.
 */
const QUIET_MS = 20_000;

/**
 * The floor between two automatic runs, whatever woke them.
 *
 * A run lists both sides in full, so the cost is per-run rather than
 * per-changed-file, and four triggers with no floor between them would put
 * that cost on a server several times a minute.
 */
const MIN_GAP_MS = 60_000;

/**
 * How long after load the first run waits.
 *
 * Obsidian is still opening files and other plugins are still starting; a
 * listing that races that is a listing of a vault half-loaded.
 */
const STARTUP_DELAY_MS = 8_000;


/**
 * The longest the floor between runs grows to while runs keep failing.
 *
 * A server that is down, or a token that stopped working, fails every run the
 * same way. Doubling the gap after each failure stops a device asking every
 * minute for an answer it already has; a success, or a press of the button,
 * puts it back.
 */
const MAX_BACKOFF_MS = 30 * 60_000;

/**
 * How long an edit waits behind a run already going before it looks again.
 */
const BUSY_RETRY_MS = 5_000;

/**
 * What woke the scheduler. Only an edit is worth coming back for when it is
 * turned away: a focus or a tick that finds the last run too recent has
 * nothing new to carry, and an edit does.
 */
export type AutoTrigger = 'edit' | 'focus' | 'timer' | 'startup';

export class FileSyncAuto {
    private timer: number | null = null;
    /** A run put off by `MIN_GAP_MS`, waiting for the gap to pass. */
    private deferred: number | null = null;
    private eventRefs: EventRef[] = [];
    private disposers: Array<() => void> = [];
    private started = false;
    /** Which `start` a deferred registration belongs to; a `stop` outdates it. */
    private session = 0;

    /** Epoch ms of the last automatic attempt, successful or not. */
    private lastRunAt = 0;

    /** Runs in a row that ended in an error; see `MAX_BACKOFF_MS`. */
    private failures = 0;

    /** The last held plan we told the user about. See `planSignature`. */
    private announced: string | null = null;

    private readonly onVaultChange = debounce(() => void this.run(false, 'edit'), QUIET_MS, false);

    constructor(
        private readonly plugin: ZenithPlugin,
        private readonly files: FileSyncService
    ) {}

    /** Begin watching. Safe to call when automatic sync is off — it no-ops. */
    start(): void {
        if (this.started) return;
        const { syncFilesEnabled, syncFilesAuto } = useZenithStore.getState().settings;
        if (!syncFilesEnabled || !syncFilesAuto) return;

        this.started = true;
        // Started afresh, usually because a setting changed — very often the
        // credential the failures were about.
        this.failures = 0;

        // Registered one by one rather than over a list of event names: each
        // of these is a separate overload with its own callback signature, and
        // a loop would have to widen them to something neither side means.
        //
        // Only once the workspace is ready: before that Obsidian announces
        // every file already in the vault as created, and each of those
        // announcements would count as an edit waiting to be synced.
        const { vault, workspace } = this.plugin.app;
        // A pull writes files, and those writes raise the same events a
        // user's typing does. The service knows which paths it wrote, so
        // those are ignored and everything else — an edit made while a long
        // run is going included — counts.
        const touched = (file: TAbstractFile, oldPath?: string) => {
            const own =
                this.files.isOwnWrite(file.path) &&
                (oldPath === undefined || this.files.isOwnWrite(oldPath));
            if (own) return;
            this.onVaultChange();
        };
        const session = ++this.session;
        workspace.onLayoutReady(() => {
            if (!this.started || session !== this.session) return;
            this.eventRefs.push(
                vault.on('create', touched),
                vault.on('modify', touched),
                vault.on('delete', touched),
                vault.on('rename', touched)
            );
        });

        // Focus is when a device is most likely to be behind: the user has
        // just come back to it, probably from the other one.
        const onFocus = () => void this.run(false, 'focus');
        window.addEventListener('focus', onFocus);
        this.disposers.push(() => window.removeEventListener('focus', onFocus));
        // On a phone the window is never "focused" again: the app is resumed,
        // and what the page sees is its visibility coming back.
        const onVisible = () => {
            if (document.visibilityState === 'visible') void this.run(false, 'focus');
        };
        document.addEventListener('visibilitychange', onVisible);
        this.disposers.push(() => document.removeEventListener('visibilitychange', onVisible));

        const minutes = intervalMinutes();
        this.timer = window.setInterval(() => void this.run(false, 'timer'), minutes * 60_000);
        this.plugin.registerInterval(this.timer);

        const startup = window.setTimeout(() => void this.run(false, 'startup'), STARTUP_DELAY_MS);
        this.disposers.push(() => window.clearTimeout(startup));
    }

    stop(): void {
        this.onVaultChange.cancel();
        if (this.deferred !== null) {
            window.clearTimeout(this.deferred);
            this.deferred = null;
        }
        if (this.timer !== null) {
            window.clearInterval(this.timer);
            this.timer = null;
        }
        for (const ref of this.eventRefs) this.plugin.app.vault.offref(ref);
        this.eventRefs = [];
        this.session++;
        this.disposers.forEach((d) => d());
        this.disposers = [];
        this.started = false;
    }

    /**
     * Something outside the vault's own events changed what a run would carry:
     * settings sync wrote this device's outbox, under the config folder, where
     * Obsidian raises no events. Treated as an edit — the same quiet window.
     */
    nudge(): void {
        if (!this.started) return;
        this.onVaultChange();
    }

    /**
     * One automatic round: look, then decide whether to act.
     *
     * `force` is what the "Sync now" button passes. It skips the rate limit
     * and the online check — a person who just pressed a button has a right to
     * an answer, even a failure — but it does NOT skip `autoHold`. An explicit
     * press still means "do the safe thing", not "do anything".
     */
    async run(force = false, trigger: AutoTrigger = 'timer'): Promise<void> {
        const verdict = this.shouldRun(force);
        // Turned away for now, but an edit still has to travel: it comes back
        // once the gap has passed or the run in its way has finished.
        if ((verdict === 'wait' || verdict === 'busy') && trigger === 'edit') {
            this.defer(verdict === 'busy');
        }
        if (verdict !== 'go') return;

        // A press of the button is a fresh start: whatever the last failures
        // were, the user is asking now.
        if (force) this.failures = 0;
        this.lastRunAt = Date.now();

        const plan = await this.files.preview();
        if (!plan) {
            this.noteOutcome();
            return;
        }

        // Nothing to do. Discarded rather than left behind: a plan of zero
        // items on the page is an empty review nobody asked for.
        if (plan.actionable === 0) {
            this.files.discard();
            this.announced = null;
            this.noteOutcome();
            return;
        }

        const { syncConflictAction } = useZenithStore.getState().settings;
        const hold = autoHold(plan, syncConflictAction);
        if (hold) {
            this.hold(plan.actionable, planSignature(plan), hold);
            this.noteOutcome();
            return;
        }

        await this.files.apply(plan);
        this.announced = null;
        this.noteOutcome();
    }

    /** Count a run that ended in an error, or clear the count on one that did not. */
    private noteOutcome(): void {
        if (this.files.getStatus().error) this.failures++;
        else this.failures = 0;
    }

    /** The floor between runs now, widened by failures in a row. */
    private gapMs(): number {
        if (this.failures === 0) return MIN_GAP_MS;
        return Math.min(MAX_BACKOFF_MS, MIN_GAP_MS * 2 ** Math.min(this.failures, 10));
    }

    // ── Deciding whether to start ────────────────────

    /**
     * `wait`: not yet, only because the last run was too recent. `busy`: not
     * while another run is going.
     */
    private shouldRun(force: boolean): 'go' | 'no' | 'wait' | 'busy' {
        const { syncFilesEnabled, syncFilesAuto } = useZenithStore.getState().settings;
        if (!syncFilesEnabled) return 'no';
        if (!syncFilesAuto && !force) return 'no';

        const status = this.files.getStatus();
        if (!status.configured) return 'no';

        // Never two at once. This one holds even for a forced run: a second
        // engine over the same files is the one thing no caller may ask for.
        if (status.running) return force ? 'no' : 'busy';

        // A forced run is the user pressing a button, and a button that
        // silently declines is a button that looks broken. Everything below
        // this line is about runs nobody asked for.
        if (force) return 'go';

        // Never over the top of a plan someone is reading. Recomputing it
        // under them would swap the list they are halfway through for a
        // different one — which is exactly what holding it back was for.
        if (status.plan) return 'no';

        // `navigator.onLine` is only ever trustworthy when false, which is
        // exactly the direction this needs: it skips a run that was certain to
        // fail and never blocks one that might work.
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'no';

        return Date.now() - this.lastRunAt >= this.gapMs() ? 'go' : 'wait';
    }

    /**
     * Run once the gap has passed, or the run in the way has finished. An edit
     * made within a minute of the last run used to wait for the next timer, a
     * quarter of an hour away by default — and one made during a run was
     * simply dropped.
     */
    private defer(busy: boolean): void {
        if (this.deferred !== null || !this.started) return;
        const gap = Math.max(0, this.lastRunAt + this.gapMs() - Date.now());
        const wait = busy ? Math.max(BUSY_RETRY_MS, gap) : gap;
        this.deferred = window.setTimeout(() => {
            this.deferred = null;
            void this.run(false, 'edit');
        }, wait);
    }

    /**
     * Leave the plan for the user, and say so once.
     *
     * The plan stays in the service's status, which is what puts it on the
     * sync page ready to review. The notice exists because that page is not
     * open — if it were, none of this would be automatic.
     *
     * Announced per distinct plan rather than per run: a vault nobody is
     * touching produces the same held plan every few minutes, and being told
     * about it each time is how a user learns to dismiss the one warning that
     * mattered.
     */
    private hold(actionable: number, signature: string, reason: AutoHold): void {
        if (this.announced === signature) return;
        this.announced = signature;

        const fragment = createFragment();
        const root = fragment.createDiv({ cls: 'zenith-syncnotice' });
        root.createDiv({
            cls: 'zenith-syncnotice__title',
            text: translateNow('sync.auto.held'),
        });
        root.createDiv({
            cls: 'zenith-syncnotice__rate',
            text: translateNow(`sync.auto.held.${reason}`, { count: String(actionable) }),
        });
        const link = root.createDiv({
            cls: 'zenith-syncnotice__link',
            text: translateNow('sync.auto.held.open'),
        });
        link.addEventListener('click', () => {
            void this.plugin.moduleManager.get('sync')?.activateView();
        });

        const notice = new Notice(fragment, 15_000);
        notice.containerEl.addClass('zenith-notice');
        notice.messageEl.addClass('zenith-syncnotice-host');
    }
}

/** Clamped rather than trusted: this comes back from `data.json`. */
function intervalMinutes(): number {
    const raw = useZenithStore.getState().settings.syncFilesIntervalMinutes;
    if (!Number.isFinite(raw)) return 15;
    return Math.min(720, Math.max(1, Math.round(raw)));
}
