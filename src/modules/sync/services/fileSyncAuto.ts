import { Platform, TFile, type EventRef, type TAbstractFile } from 'obsidian';
import { useZenithStore } from '../../../store';
import { translateNow } from '../../../core/i18n';
import { ZenithNotice } from '../../../core/zenithNotice';
import { autoHold, planSignature, type AutoHold } from '../autoPolicy';
import type { FileSyncService } from './fileSync';
import { RemoteWatch } from './remoteWatch';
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
 * What wakes it: startup, a timer, the window regaining focus, an edit here,
 * and — where the server can say so — an edit elsewhere. The last two are what
 * make it feel immediate rather than scheduled, and also what is most able to
 * make a nuisance of itself. How soon they are answered depends on what a look
 * costs, see `Pace`.
 */

interface Pace {
    /** How long after an edit it is sent. */
    quietMs: number;
    /** Whether every further edit starts that wait again, and for how long at most. */
    longestMs: number;
    /** The floor between two automatic runs, whatever woke them. */
    gapMs: number;
}

/**
 * Where every look reads the whole list, the cost is per run rather than per
 * changed file, and several triggers with no floor between them would put that
 * cost on a server several times a minute.
 */
const WHOLE_LIST: Pace = { quietMs: 20_000, longestMs: 20_000, gapMs: 60_000 };

/**
 * Where the server is asked only for what changed, a look is one short request.
 * An edit goes once the typing stops, and once a minute while it does not.
 */
const CHANGES_ONLY: Pace = { quietMs: 5_000, longestMs: 60_000, gapMs: 5_000 };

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

/** What the first failure is worth; see `MAX_BACKOFF_MS`. */
const FAILED_GAP_MS = 60_000;

/**
 * How long an edit waits behind a run already going before it looks again.
 */
const BUSY_RETRY_MS = 5_000;

/** Back in the window this soon after the disk was walked, a glance is enough. */
const REWALK_MS = 60_000;

/**
 * What woke the scheduler. Only an edit, here or on the server, is worth coming
 * back for when it is turned away: a focus or a tick that finds the last run
 * too recent has nothing new to carry, and an edit does.
 *
 * `leave` is the app going to the background with an edit not yet sent. There
 * may be a second or two left, so it sends and does nothing else.
 */
export type AutoTrigger = 'edit' | 'remote' | 'focus' | 'timer' | 'startup' | 'leave';

export class FileSyncAuto {
    private timer: number | null = null;
    /** A run put off by the gap, waiting for it to pass. */
    private deferred: number | null = null;
    private eventRefs: EventRef[] = [];
    private disposers: Array<() => void> = [];
    private started = false;
    /** Which `start` a deferred registration belongs to; a `stop` outdates it. */
    private session = 0;

    /** Epoch ms of the last automatic attempt, successful or not. */
    private lastRunAt = 0;

    /** An edit not sent yet: when it was made, and what is waiting to send it. */
    private editedAt: number | null = null;
    private editTimer: number | null = null;

    /** When the disk was last read in full, so that until the next time a glance will do. */
    private walkedAt = 0;

    /** Runs in a row that found a file changed under them. */
    private stale = 0;

    private readonly watch: RemoteWatch;

    /** Runs in a row that ended in an error; see `MAX_BACKOFF_MS`. */
    private failures = 0;

    /** The last run left files it could not move, and the next will try them again. */
    private unmoved = false;

    /** The last held plan we told the user about. See `planSignature`. */
    private announced: string | null = null;

    constructor(
        private readonly plugin: ZenithPlugin,
        private readonly files: FileSyncService
    ) {
        this.watch = new RemoteWatch(
            files,
            () => this.run(false, 'remote'),
            Platform.isDesktopApp
        );
    }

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
            const mtime = file instanceof TFile ? file.stat.mtime : undefined;
            const own =
                this.files.isOwnWrite(file.path, mtime) &&
                (oldPath === undefined || this.files.isOwnWrite(oldPath));
            if (own) return;
            this.edited();
        };
        const session = ++this.session;
        workspace.onLayoutReady(() => {
            if (!this.started || session !== this.session) return;
            this.eventRefs.push(
                vault.on('create', touched),
                vault.on('modify', touched),
                vault.on('delete', touched),
                vault.on('rename', touched),
                workspace.on('editor-change', (_editor, info) => {
                    if (info.file) this.files.typingIn(info.file.path);
                })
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
            else if (this.editedAt !== null) void this.run(false, 'leave');
        };
        // Back online: whatever was typed without a network can go now.
        const onOnline = () => void this.run(false, this.editedAt === null ? 'focus' : 'edit');
        window.addEventListener('online', onOnline);
        this.disposers.push(() => window.removeEventListener('online', onOnline));
        document.addEventListener('visibilitychange', onVisible);
        this.disposers.push(() => document.removeEventListener('visibilitychange', onVisible));

        const minutes = intervalMinutes();
        this.timer = window.setInterval(() => void this.run(false, 'timer'), minutes * 60_000);
        this.plugin.registerInterval(this.timer);

        const startup = window.setTimeout(() => void this.run(false, 'startup'), STARTUP_DELAY_MS);
        this.disposers.push(() => window.clearTimeout(startup));
        this.watch.start();
    }

    stop(): void {
        this.watch.stop();
        this.dropEdit();
        this.walkedAt = 0;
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
        this.edited();
    }

    private pace(): Pace {
        return this.files.asksForChanges ? CHANGES_ONLY : WHOLE_LIST;
    }

    /** Something was edited here: send it once it has been still for a while. */
    private edited(): void {
        const now = Date.now();
        const since = (this.editedAt ??= now);
        const { quietMs, longestMs } = this.pace();
        const wait = Math.max(0, Math.min(quietMs, since + longestMs - now));
        if (this.editTimer !== null) window.clearTimeout(this.editTimer);
        this.editTimer = window.setTimeout(() => {
            this.editTimer = null;
            void this.run(false, 'edit');
        }, wait);
    }

    /** The edit is on its way, or nobody is listening any more. */
    private dropEdit(): void {
        this.editedAt = null;
        if (this.editTimer !== null) window.clearTimeout(this.editTimer);
        this.editTimer = null;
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
        const leaving = trigger === 'leave';
        // Turned away for now, but an edit still has to travel: it comes back
        // once the gap has passed or the run in its way has finished.
        if ((verdict === 'wait' || verdict === 'busy') && carriesEdit(trigger)) {
            this.defer(verdict === 'busy' ? BUSY_RETRY_MS : 0);
        }
        if (verdict !== 'go' && !(leaving && verdict === 'wait')) return;

        // A press of the button is a fresh start: whatever the last failures
        // were, the user is asking now.
        if (force) this.failures = 0;
        this.lastRunAt = Date.now();

        // The disk is walked on a timer, at a start and on coming back; between
        // those Obsidian knows of every edit, and a walk would find the same.
        const justWalked = trigger === 'focus' && Date.now() - this.walkedAt < REWALK_MS;
        const quick = this.walkedAt > 0 && (carriesEdit(trigger) || leaving || justWalked);
        const edit = this.editedAt;
        this.dropEdit();

        const plan = await this.files.preview({ quick });
        if (!plan) {
            this.noteOutcome();
            // Not sent, so not forgotten: again once the pause is over.
            if (edit !== null) {
                this.editedAt ??= edit;
                this.defer();
            }
            return;
        }
        if (!quick) this.walkedAt = Date.now();

        // Nothing to do. Discarded rather than left behind: a plan of zero
        // items on the page is an empty review nobody asked for.
        if (plan.actionable === 0) {
            this.files.discard();
            this.announced = null;
            this.unmoved = false;
            this.noteOutcome();
            return;
        }

        const { syncConflictAction } = useZenithStore.getState().settings;
        const hold = autoHold(plan, syncConflictAction);
        if (hold) {
            // Nobody is looking any more; the next run says it.
            if (leaving) {
                this.files.discard();
                return;
            }
            this.hold(plan.actionable, planSignature(plan), hold);
            this.noteOutcome();
            return;
        }

        const result = await this.files.apply(plan, false, { quiet: !force, onlySend: leaving });
        this.announced = null;
        this.noteOutcome();
        this.unmoved = result?.failed.some((f) => !f.stale) ?? false;
        if (!result || result.cancelled || leaving) return;
        // A file changed between the look and its turn. The next run takes it as
        // it is now, from the disk itself; a file that is never ready is asked
        // about less and less often.
        if (result.failed.some((f) => f.stale)) {
            this.walkedAt = 0;
            this.defer(Math.min(MAX_BACKOFF_MS, BUSY_RETRY_MS * 2 ** Math.min(this.stale++, 10)));
            return;
        }
        this.stale = 0;
        // A note somebody was typing in was left alone: it is not long to wait.
        if (result.pending.length > 0) this.defer(BUSY_RETRY_MS);
    }

    /** Count a run that ended in an error, or clear the count on one that did not. */
    private noteOutcome(): void {
        if (this.files.getStatus().error) this.failures++;
        else this.failures = 0;
    }

    /** The floor between runs now, widened by failures in a row. */
    private gapMs(): number {
        // A file that will not go up is sent whole each time: not after every pause.
        if (this.failures === 0) return (this.unmoved ? WHOLE_LIST : this.pace()).gapMs;
        return Math.min(MAX_BACKOFF_MS, FAILED_GAP_MS * 2 ** Math.min(this.failures, 10));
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
    private defer(atLeast = 0): void {
        if (this.deferred !== null || !this.started) return;
        const gap = Math.max(0, this.lastRunAt + this.gapMs() - Date.now());
        const wait = Math.max(atLeast, gap);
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

        const open = () => void this.plugin.moduleManager.get('sync')?.activateView();
        new ZenithNotice({
            mark: { icon: 'triangle-alert', tone: 'warn' },
            title: translateNow('sync.auto.held'),
            body: translateNow(`sync.auto.held.${reason}`, { count: String(actionable) }),
            action: { label: translateNow('notify.show'), run: open },
            onPress: open,
            // Nothing is touched until it is answered, so it waits for that.
            timeout: 0,
            alert: true,
        });
    }
}

/** Woken by an edit, here or elsewhere: there is something to carry. */
const carriesEdit = (trigger: AutoTrigger): boolean => trigger === 'edit' || trigger === 'remote';

/** Clamped rather than trusted: this comes back from `data.json`. */
function intervalMinutes(): number {
    const raw = useZenithStore.getState().settings.syncFilesIntervalMinutes;
    if (!Number.isFinite(raw)) return 15;
    return Math.min(720, Math.max(1, Math.round(raw)));
}
