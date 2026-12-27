import type { FileSyncService } from './fileSync';

/** Between two questions, where the server answers at once. */
const POLL_MS = 30_000;

/** Before the first run, and while one is going, there is nothing to ask yet. */
const BUSY_MS = 5_000;

/** The longest pause after questions that keep failing. */
const MAX_PAUSE_MS = 10 * 60_000;

/**
 * Hears of an edit made on another device while this one is open.
 *
 * On a computer the server is asked to hold its answer until something changes,
 * so an edit is known of within a second or two, and an idle vault costs a
 * request a minute. A phone suspends an app with requests in the air and may
 * give up on a long one, so there it is a short question twice a minute, and
 * only while the app is on screen.
 *
 * It only ever wakes the scheduler; what to do about a change is decided by a
 * run like any other.
 */
export class RemoteWatch {
    private session = 0;
    private nap: { timer: number; wake: () => void } | null = null;

    constructor(
        private readonly files: FileSyncService,
        /** Ask for a run; resolves when it is over, or was turned away. */
        private readonly run: () => Promise<void>,
        /** Let the server hold the answer. */
        private readonly waits: boolean
    ) {}

    start(): void {
        void this.watch(++this.session);
    }

    stop(): void {
        this.session++;
        if (!this.nap) return;
        window.clearTimeout(this.nap.timer);
        this.nap.wake();
    }

    private async watch(session: number): Promise<void> {
        let failures = 0;
        const here = () => session === this.session;
        while (here()) {
            if (!this.worthAsking()) {
                await this.sleep(POLL_MS);
                continue;
            }
            // Changed since when: only a run that read the list can tell.
            const before = this.files.readUpTo;
            if (before === null || this.files.getStatus().running) {
                await this.sleep(BUSY_MS);
                continue;
            }

            const askedAt = Date.now();
            let rest = POLL_MS;
            try {
                const changed = await this.files.changedOnServer(this.waits);
                failures = 0;
                if (!here()) return;
                if (changed) await this.run();
                // Straight on to the next question, but only after a real wait or
                // a list that was read: a server that answers "yes" to the same
                // question over and over must not be asked in a loop.
                const waited = this.waits && Date.now() - askedAt >= BUSY_MS;
                if (this.waits && (changed ? this.files.readUpTo !== before : waited)) rest = 0;
            } catch {
                failures++;
                rest = Math.min(MAX_PAUSE_MS, POLL_MS * 2 ** Math.min(failures, 10));
            }
            if (here() && rest > 0) await this.sleep(rest);
        }
    }

    /** Set up, online, looked at, and no plan waiting for a person. */
    private worthAsking(): boolean {
        const { configured, plan } = this.files.getStatus();
        if (!configured || plan || !this.files.asksForChanges) return false;
        if (navigator.onLine === false) return false;
        return this.waits || document.visibilityState === 'visible';
    }

    private sleep(ms: number): Promise<void> {
        return new Promise((resolve) => {
            const wake = () => {
                this.nap = null;
                resolve();
            };
            this.nap = { timer: window.setTimeout(wake, ms), wake };
        });
    }
}
