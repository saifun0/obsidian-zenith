import { Notice } from 'obsidian';
import { translateNow } from '../../../core/i18n';
import { vaultModuleFs, type ModuleFs } from '../../../core/moduleFs';
import { useZenithStore } from '../../../store';
import type { ForceDirection, SyncPlan } from '../fileSyncTypes';
import { syncPaths } from '../syncTypes';
import { dropboxClientId, onedriveClientId } from './remotes/appIds';
import { CryptoRemote } from './crypto/cryptoRemote';
import { IndexedBaseStore } from './baseStore';
import { PrevSyncStore } from './prevSyncStore';
import {
    SyncEngine,
    remoteBytesAfter,
    type LookOptions,
    type SyncProgress,
    type SyncRunResult,
} from './SyncEngine';
import { readMemory, summarizeRun, type RunSummary, type SyncMemory } from '../runSummary';
import type { PathChange } from './renames';
import { KeptListing } from './remotes/keptListing';
import { WebdavRemote } from './remotes/webdavRemote';
import { S3Remote } from './remotes/s3Remote';
import { DropboxRemote } from './remotes/dropboxRemote';
import { OneDriveRemote } from './remotes/onedriveRemote';
import type { TokenStore } from './remotes/oauthSession';
import type { StoredTokens } from '../../../store/settingsSlice';
import type { ConnectionResult, SyncRemote } from './remotes/types';
import type ZenithPlugin from '../../../main';

/**
 * The file engine as the rest of the plugin sees it.
 *
 * Builds an engine from the current settings on demand rather than holding one:
 * the remote address, the scope and the safety limit can all change between
 * runs, and a cached engine configured from stale settings would act on the
 * wrong server with the wrong rules.
 *
 * Nothing here runs on a timer. A file sync moves the user's notes around and
 * can delete them; it happens when they ask for it, and Phase 1's settings merge
 * is the part that runs quietly in the background.
 */

export interface FileSyncStatus {
    configured: boolean;
    running: boolean;
    /** The plan currently being previewed, if any. */
    plan: SyncPlan | null;
    lastRunAt: number;
    /**
     * When this device was last known to match the server: a run that applied
     * everything, or a look that found nothing to do. Zero until then.
     *
     * Not `lastRunAt`, which only moves when files do. An automatic check that
     * finds the vault already up to date is the commonest outcome there is,
     * and without this it left "last synced" saying never.
     */
    checkedAt: number;
    lastResult: SyncRunResult | null;
    /** The last run that moved files, in numbers. Kept across restarts. */
    lastRun: RunSummary | null;
    /** What the synced files took up on the server when it was last looked at. */
    remoteBytes: number | null;
    progress: SyncProgress | null;
    /** Nobody asked for this run: it is reported only if it takes a while. */
    quiet?: boolean;
    error: string | null;
}

/**
 * Where a device keeps its sync record between starts: Obsidian's local
 * storage, this device's and this vault's. Without it every start said
 * "never synced" until the first automatic run came round.
 */
const MEMORY_KEY = 'zenith-file-sync';

/**
 * How long a path the engine wrote stays "ours" once the run is over.
 *
 * The vault's own events for a download arrive when the file watcher gets to
 * them, which on a busy desktop or a slow phone is seconds after the write
 * rather than during it. A second was not enough, and a pull then woke the
 * scheduler for another run to sync the files it had just brought down.
 */
const OWN_WRITE_GRACE_MS = 10_000;

/** Renames remembered between runs; past that a renamed file is only an upload again. */
const MAX_PATH_CHANGES = 2000;

/** How long after the last key a note still counts as being typed in. */
const TYPING_MS = 4_000;

const EMPTY_STATUS: FileSyncStatus = {
    configured: false,
    running: false,
    plan: null,
    lastRunAt: 0,
    checkedAt: 0,
    lastResult: null,
    lastRun: null,
    remoteBytes: null,
    progress: null,
    error: null,
};

export class FileSyncService {
    private status: FileSyncStatus = { ...EMPTY_STATUS };
    private listeners = new Set<(status: FileSyncStatus) => void>();
    /** The set of too-long names last announced, so a set is told about once. */
    private longNames = '';
    /** Stops the run under way; see `cancel`. */
    private abort: AbortController | null = null;
    /**
     * Vault paths this service wrote, with when they stop counting as its own
     * (`Infinity` while the run that wrote them is still going), and the time
     * the file had once written. See `isOwnWrite`.
     */
    private ownWrites = new Map<string, { until: number; mtime?: number }>();
    /** The server's list between runs, where it can say what changed since. */
    private readonly listing = new KeptListing();
    /** What the last run could not move; see `apply`. */
    private lastFailed = '';
    /** Renames made here since the last run that left nothing behind, oldest first. */
    private pathChanges: PathChange[] = [];
    /** The ones the current plan knows of. */
    private planned: readonly PathChange[] = [];
    /** When a key was last pressed in each note. */
    private readonly typed = new Map<string, number>();
    /** The last agreed text of every note, for merges; see `BaseStore`. */
    private readonly bases: IndexedBaseStore;
    private keeping = false;

    constructor(
        private readonly plugin: ZenithPlugin,
        private readonly deviceId: string,
        private readonly deviceLabel: () => string
    ) {
        this.bases = new IndexedBaseStore(`zenith-sync-${deviceId}`);
        this.status.configured = this.isConfigured();
        const memory = readMemory(plugin.app.loadLocalStorage(MEMORY_KEY));
        this.status = { ...this.status, ...memory };
    }

    getStatus(): FileSyncStatus {
        return this.status;
    }

    subscribe(listener: (status: FileSyncStatus) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /**
     * Re-read settings; called when the user edits the remote configuration.
     *
     * A plan waiting for review is dropped when the server it was made against
     * is no longer the one configured: Apply would only refuse it, and a list
     * of changes to a server nobody is pointing at is not worth reading.
     */
    refresh(): void {
        // Copies of the notes, kept for merging: with nothing to merge, no copies.
        if (!useZenithStore.getState().settings.syncFilesEnabled) void this.bases.clear();
        const configured = this.isConfigured();
        const plan = this.status.plan;
        const stale = !!plan && plan.remoteId !== undefined && plan.remoteId !== this.remote()?.id;
        this.patch({ configured, ...(stale && !this.status.running ? { plan: null } : {}) });
    }

    /**
     * Stop the run under way, between files.
     *
     * What is in flight finishes and is recorded; nothing new starts, and the
     * rest of the plan is left for the next run. A no-op when nothing runs.
     */
    cancel(): void {
        this.abort?.abort();
    }

    /**
     * Whether a vault event for this path is the engine's own write.
     *
     * The scheduler watches the vault for edits, and a pull is edits — a run
     * would otherwise notice its own downloads and start another run to sync
     * them. It used to stop listening for the whole of a run instead, which
     * also swallowed every real edit made while a long run went on.
     *
     * `mtime` is the file's time now: a note ticked a few seconds after it
     * arrived has another one than it arrived with, and that is an edit.
     */
    isOwnWrite(path: string, mtime?: number): boolean {
        const own = this.ownWrites.get(path);
        if (!own) return false;
        if (own.until < Date.now()) {
            this.ownWrites.delete(path);
            return false;
        }
        if (mtime === undefined || own.mtime === undefined) return true;
        return Math.abs(own.mtime - mtime) < 1;
    }

    /** Somebody is typing in this note; a run leaves it alone until they pause. */
    typingIn(path: string): void {
        this.typed.set(path, Date.now());
    }

    /** Obsidian gave a file or a folder another path; see `findRenames`. */
    renamed(from: string, to: string): void {
        // A run's own renames are on its record already.
        if (this.isOwnWrite(from) && this.isOwnWrite(to)) return;
        this.pathChanges.push({ from, to });
        if (this.pathChanges.length > MAX_PATH_CHANGES) this.pathChanges.shift();
    }

    private isBusy(path: string): boolean {
        const at = this.typed.get(path);
        if (at === undefined) return false;
        if (Date.now() - at < TYPING_MS) return true;
        this.typed.delete(path);
        return false;
    }

    // ── What changed on the server ───────────────────

    /** Whether the server can be asked for changes alone, so that looking is cheap. */
    get asksForChanges(): boolean {
        return this.baseRemote()?.changed !== undefined;
    }

    /** See `SyncRemote.changed`. */
    async changedOnServer(wait: boolean): Promise<boolean> {
        return (await this.baseRemote()?.changed?.(wait)) ?? false;
    }

    /** Moves whenever the server's list has been read. */
    get readUpTo(): string | null {
        return this.listing.cursor;
    }

    async checkConnection(): Promise<ConnectionResult> {
        const remote = this.remote();
        if (!remote) return { ok: false, error: 'No server configured.' };
        return remote.checkConnection();
    }

    /**
     * Work out what a run would do. Reads both sides, writes nothing.
     *
     * Asked for by a person, it reads all of both. `look` is for the runs
     * nobody waits for; see `LookOptions`.
     */
    async preview(look: LookOptions = { fresh: true }): Promise<SyncPlan | null> {
        return this.planWith((engine) => engine.plan(Date.now(), look));
    }

    /**
     * Work out what overwriting one side with the other would do.
     *
     * Produces a plan and nothing else — exactly like `preview`, and that
     * sameness is deliberate. A forced overwrite reaches the disk through the
     * one `apply` path every other run uses, so it inherits the progress
     * notice, the failure handling and the previous-sync bookkeeping rather
     * than growing its own copies of all three.
     *
     * The plan comes back `blocked`, so the only button that can carry it out
     * is the red one under the list of what it would do.
     */
    async forcePreview(direction: ForceDirection): Promise<SyncPlan | null> {
        return this.planWith((engine) => engine.forcePlan(direction));
    }

    /** Shared plumbing: run a planner, park the result, report a failure. */
    private async planWith(
        make: (engine: SyncEngine) => Promise<SyncPlan>
    ): Promise<SyncPlan | null> {
        // Never two at once, whoever asks: a dialog's Preview while the
        // scheduler is mid-run would otherwise list the vault under a run
        // that is changing it, and park that plan over the real one.
        if (this.status.running) return null;
        const engine = this.engine();
        if (!engine) {
            this.patch({ error: 'No server configured.' });
            return null;
        }

        this.patch({ running: true, error: null, progress: null });
        this.planned = [...this.pathChanges];
        try {
            const plan = await make(engine);
            this.patch({
                plan,
                running: false,
                // Every plan lists the server, so every plan knows its size.
                remoteBytes: remoteBytesAfter(plan.items, new Map()),
                ...(plan.actionable === 0 ? { checkedAt: Date.now() } : {}),
            });
            this.remember();
            this.announceLongNames(plan);
            if (plan.actionable === 0) void this.keepAgreed(engine);
            return plan;
        } catch (err) {
            this.patch({ running: false, error: describe(err) });
            return null;
        }
    }

    /**
     * Name the files a plan set aside because their names do not fit.
     *
     * Skipped files appear nowhere else — the review lists what will move, and
     * an automatic run with nothing else to do shows nothing at all — so
     * without this a note with a long title would simply never sync, silently.
     * Said once per set of names, not once per run: the same set comes back
     * every few minutes until somebody renames something.
     */
    private announceLongNames(plan: SyncPlan): void {
        const keys = plan.items
            .filter((item) => item.decision === 'skipped_name_too_long')
            .map((item) => item.key);
        const signature = keys.join('\n');
        if (signature === this.longNames) return;
        this.longNames = signature;
        if (keys.length === 0) return;

        const names = keys.slice(0, 3).map((key) => key.split('/').pop() ?? key);
        if (keys.length > 3) names.push('…');
        new Notice(
            translateNow('sync.files.namesTooLong', {
                count: String(keys.length),
                names: names.join(', '),
            }),
            15_000
        );
    }

    /**
     * Carry out the previewed plan.
     *
     * Takes the plan rather than recomputing one, so what runs is exactly what
     * the user looked at. Recomputing here would mean the thing they approved
     * and the thing that happened were two different plans — which is precisely
     * the gap a preview is supposed to close.
     */
    async apply(
        plan: SyncPlan,
        force = false,
        { quiet = false, onlySend = false } = {}
    ): Promise<SyncRunResult | null> {
        if (this.status.running) return null;
        const engine = this.engine();
        if (!engine) return null;

        const abort = new AbortController();
        this.abort = abort;
        this.patch({ running: true, error: null, quiet });
        try {
            const result = await engine.apply(plan, {
                force,
                onlySend,
                signal: abort.signal,
                onProgress: (progress) => this.patch({ progress }),
            });
            // Something was not as the list said: the next run reads all of it.
            // The same files failing over a list just read are not the list's
            // fault, and forgetting it every time would leave nothing to ask
            // changes from.
            const failed = result.failed.map((f) => f.key).sort().join('\n');
            if (failed && failed !== this.lastFailed) this.listing.forget();
            this.lastFailed = failed;
            // Everything the plan knew of is on record now, under its new name.
            if (!failed && !result.refused && result.pending.length === 0) {
                const known = new Set(this.planned);
                this.pathChanges = this.pathChanges.filter((change) => !known.has(change));
            }
            const now = Date.now();
            this.patch({
                running: false,
                lastRunAt: now,
                // A run that refused, or that finished with files it could not
                // move, has not brought the two sides together.
                checkedAt:
                    !result.refused && result.pending.length === 0 && result.failed.length === 0
                        ? now
                        : this.status.checkedAt,
                lastResult: result,
                ...(result.refused
                    ? {}
                    : { lastRun: summarizeRun(result), remoteBytes: result.remoteBytes }),
                progress: null,
                // The plan is spent: its entities describe a state that no longer
                // exists, and offering it again would apply stale decisions.
                plan: null,
            });
            this.remember();
            // Another device's settings just landed. Settings sync would find
            // them at its next poll; merged now, they are in place before the
            // user looks for them.
            if (result.settingsArrived) await this.plugin.settingsSync?.pull();
            void this.keepAgreed(engine);
            return result;
        } catch (err) {
            this.listing.forget();
            this.patch({ running: false, error: describe(err), progress: null });
            return null;
        } finally {
            if (this.abort === abort) this.abort = null;
            this.releaseOwnWrites();
        }
    }

    /** In the background, once a run is over and there is nothing better to do. */
    private async keepAgreed(engine: SyncEngine): Promise<void> {
        if (this.keeping) return;
        this.keeping = true;
        try {
            await engine.keepAgreed();
        } catch {
            // Only makes the next merge a more careful one.
        } finally {
            this.keeping = false;
        }
    }

    /** The plugin is being unloaded. */
    dispose(): void {
        this.cancel();
        this.bases.close();
    }

    /** Drop the previewed plan without acting on it. */
    discard(): void {
        this.patch({ plan: null, error: null });
    }

    /**
     * Forget what was synced against this remote.
     *
     * The escape hatch for when the record and reality have diverged — after a
     * restore from backup, say. The next run becomes a reviewed first run, which
     * is the right amount of ceremony for "I no longer trust this".
     */
    async forgetHistory(): Promise<void> {
        if (this.status.running) return;
        await this.engine()?.forgetHistory();
        this.patch({ plan: null, lastResult: null, checkedAt: 0 });
        this.remember();
    }

    /** Keep the record of this device's sync for the next start; see `MEMORY_KEY`. */
    private remember(): void {
        const { lastRunAt, checkedAt, lastRun, remoteBytes } = this.status;
        const memory: SyncMemory = { lastRunAt, checkedAt, lastRun, remoteBytes };
        this.plugin.app.saveLocalStorage(MEMORY_KEY, memory);
    }

    // ── Building from settings ───────────────────────

    private isConfigured(): boolean {
        const s = useZenithStore.getState().settings;
        if (!s.syncFilesEnabled) return false;

        // Encryption switched on with no password is not a configuration, it is
        // a half-finished one. Deriving a key from an empty string would encrypt
        // the vault under a password anybody could guess, and would do it
        // silently — so this reads as "not configured yet" instead.
        if (s.syncEncryptionEnabled && !s.syncEncryptionPassword) return false;

        // Enough to attempt a connection. Whether the credentials are RIGHT is
        // the server's answer to give, not something to guess at here.
        switch (s.syncRemoteKind) {
            case 's3':
                return (
                    !!s.syncS3Endpoint.trim() &&
                    !!s.syncS3Bucket.trim() &&
                    !!s.syncS3AccessKey.trim()
                );
            case 'dropbox':
                // A client id alone is not enough for the OAuth backends: without
                // tokens there is nothing to authorize a request with, and every
                // call would fail identically. "Not connected yet" is a clearer
                // state than "configured but broken".
                return !!dropboxClientId(s.syncDropboxClientId) && !!s.syncDropboxTokens?.accessToken;
            case 'onedrive':
                return (
                    !!onedriveClientId(s.syncOnedriveClientId) &&
                    !!s.syncOnedriveTokens?.accessToken
                );
            default:
                return !!s.syncRemoteUrl.trim() && !!s.syncRemoteUser.trim();
        }
    }

    /**
     * A token store backed by settings.
     *
     * Reads and writes go through the store rather than being cached, so a
     * refresh performed during a sync run is persisted immediately — a token
     * renewed and then lost to a crash would leave the connection dead with no
     * way to tell why.
     */
    private tokenStore(key: 'syncDropboxTokens' | 'syncOnedriveTokens'): TokenStore {
        return {
            read: () => useZenithStore.getState().settings[key],
            write: (tokens: StoredTokens) =>
                useZenithStore.getState().updateSettings({ [key]: tokens }),
            clear: () => useZenithStore.getState().updateSettings({ [key]: null }),
        };
    }

    /**
     * The configured backend, wrapped in encryption when it is switched on.
     *
     * The wrapping happens here and nowhere else, which is what lets every
     * backend stay unaware of it — and what makes "is this vault encrypted"
     * one line to read rather than a flag to trace through four classes.
     */
    private remote(): SyncRemote | null {
        const s = useZenithStore.getState().settings;
        const base = this.baseRemote();
        if (!base) return null;

        return s.syncEncryptionEnabled ? new CryptoRemote(base, s.syncEncryptionPassword) : base;
    }

    private baseRemote(): SyncRemote | null {
        const s = useZenithStore.getState().settings;
        if (!this.isConfigured()) return null;

        if (s.syncRemoteKind === 'dropbox') {
            return new DropboxRemote(
                {
                    kind: 'dropbox',
                    clientId: dropboxClientId(s.syncDropboxClientId),
                    folder: s.syncOauthFolder.trim(),
                },
                this.tokenStore('syncDropboxTokens'),
                { listing: this.listing }
            );
        }

        if (s.syncRemoteKind === 'onedrive') {
            return new OneDriveRemote(
                {
                    kind: 'onedrive',
                    clientId: onedriveClientId(s.syncOnedriveClientId),
                    folder: s.syncOauthFolder.trim(),
                },
                this.tokenStore('syncOnedriveTokens')
            );
        }

        if (s.syncRemoteKind === 's3') {
            return new S3Remote({
                kind: 's3',
                endpoint: s.syncS3Endpoint.trim(),
                // Several S3-compatible servers ignore the region entirely but
                // still require the signature to name one, and `us-east-1` is
                // what they all accept.
                region: s.syncS3Region.trim() || 'us-east-1',
                bucket: s.syncS3Bucket.trim(),
                accessKeyId: s.syncS3AccessKey.trim(),
                secretAccessKey: s.syncS3Secret,
                prefix: s.syncS3Prefix.trim(),
                forcePathStyle: s.syncS3PathStyle,
            });
        }

        return new WebdavRemote({
            kind: 'webdav',
            url: s.syncRemoteUrl.trim(),
            username: s.syncRemoteUser.trim(),
            password: s.syncRemotePassword,
            remoteDir: s.syncRemoteDir.trim(),
        });
    }

    private engine(): SyncEngine | null {
        const paths = syncPaths(this.plugin);
        const remote = this.remote();
        if (!paths || !remote) return null;

        const s = useZenithStore.getState().settings;
        const fs = this.recording(vaultModuleFs(this.plugin.app.vault.adapter));

        return new SyncEngine(fs, remote, new PrevSyncStore(fs, paths), this.deviceId, {
            localRoot: s.syncLocalRoot.trim(),
            includeConfigDir: s.syncIncludeConfigDir,
            configDir: this.plugin.app.vault.configDir,
            userExcludes: s.syncExcludes,
            pluginDir: this.plugin.manifest.dir ?? '',
            carrySettings: s.syncEnabled,
            conflictAction: s.syncConflictAction,
            // Clamped rather than trusted: these come back from `data.json`, and
            // a protect ratio of 0 would wave through a plan that deletes
            // everything — the one thing the rail exists to stop.
            protectModifyRatio: clamp(s.syncProtectPercent, 1, 100) / 100,
            maxFileSize: Math.max(0, s.syncMaxFileMb) * 1024 * 1024,
            concurrency: clamp(s.syncConcurrency, 1, 16),
            deviceLabel: this.deviceLabel(),
            bases: this.bases,
            index: () =>
                this.plugin.app.vault.getFiles().map(({ path, stat }) => ({
                    path,
                    size: stat.size,
                    mtime: stat.mtime,
                })),
            busy: (path) => this.isBusy(path),
            pathChanges: () => this.pathChanges,
        });
    }

    /**
     * The vault, with every path the engine writes noted down as its own for
     * the length of the run. See `isOwnWrite`.
     */
    private recording(fs: ModuleFs): ModuleFs {
        const mark = (path: string) => {
            const clean = path.replace(/^\/+|\/+$/g, '');
            if (clean) this.ownWrites.set(clean, { until: Number.POSITIVE_INFINITY });
        };
        /** The time the file was left with; without it every event counts as ours. */
        const written = async (path: string) => {
            const own = this.ownWrites.get(path.replace(/^\/+|\/+$/g, ''));
            const stat = await fs.stat(path).catch(() => null);
            if (own && stat) own.mtime = stat.mtime;
        };
        const markTree = (path: string) => {
            // `mkdirp` raises a create for every folder it makes on the way.
            const parts = path.split('/').filter(Boolean);
            for (let i = 1; i <= parts.length; i++) mark(parts.slice(0, i).join('/'));
        };
        return {
            ...fs,
            write: async (path, data) => {
                mark(path);
                await fs.write(path, data);
                await written(path);
            },
            writeBinary: async (path, data) => {
                mark(path);
                await fs.writeBinary(path, data);
                await written(path);
            },
            mkdirp: (path) => {
                markTree(path);
                return fs.mkdirp(path);
            },
            trashFile: (path) => {
                mark(path);
                return fs.trashFile(path);
            },
            rename: fs.rename
                ? async (from, to) => {
                      mark(from);
                      mark(to);
                      await (fs.rename as (from: string, to: string) => Promise<void>)(from, to);
                      await written(to);
                  }
                : undefined,
            removeFile: (path) => {
                mark(path);
                return fs.removeFile(path);
            },
            removeEmptyDir: fs.removeEmptyDir
                ? (path) => {
                      mark(path);
                      return (fs.removeEmptyDir as (p: string) => Promise<boolean>)(path);
                  }
                : undefined,
        };
    }

    /** The run is over: its writes stay ours for the grace period, then lapse. */
    private releaseOwnWrites(): void {
        const until = Date.now() + OWN_WRITE_GRACE_MS;
        for (const [path, own] of this.ownWrites) {
            if (own.until === Number.POSITIVE_INFINITY) own.until = until;
            else if (own.until < Date.now()) this.ownWrites.delete(path);
        }
    }

    private patch(patch: Partial<FileSyncStatus>): void {
        this.status = { ...this.status, ...patch };
        this.listeners.forEach((l) => l(this.status));
    }
}

function clamp(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, Math.round(value)));
}

function describe(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}
