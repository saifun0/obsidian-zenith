import type { ModuleFs } from '../../../core/moduleFs';
import {
    ACTIONABLE_DECISIONS,
    type FileEntity,
    type ForceDirection,
    type PlanOptions,
    type PrevSyncRecord,
    type Rename,
    type SyncPlan,
    type SyncPlanItem,
} from '../fileSyncTypes';
import {
    buildForcedPlan,
    buildSyncPlan,
    lookalikes,
    remoteSide,
    sameRemote,
    toPrevRecord,
} from './syncPlan';
import { findRenames, originOf, type PathChange } from './renames';
import { mergeMarkdown, type MergeNote, type MergeOptions } from './conflictResolve';
import { mergeCanvas } from './canvasMerge';
import { MAX_BASE_BYTES, stampOf, type BaseStore } from './baseStore';
import { PrevSyncStore } from './prevSyncStore';
import { RemoteChangedError, type ExpectedVersion, type SyncRemote } from './remotes/types';

/**
 * Runs a file sync: gather, plan, and — only if asked — apply.
 *
 * Planning and applying are separate calls on purpose. `plan()` touches nothing
 * and is what the preview shows; `apply()` is the only method that writes, and
 * it refuses a plan the safety rails flagged unless the caller passes an
 * explicit override. That split is what makes "look before it deletes forty
 * notes" the default rather than a setting.
 */

export interface EngineOptions {
    /** Vault-relative folder to sync. Empty means the whole vault. */
    localRoot: string;
    /** Include the config folder — themes, other plugins' settings, workspace layout. */
    includeConfigDir: boolean;
    /** The vault's config folder, `.obsidian` unless the user renamed it (`Vault#configDir`). */
    configDir: string;
    /** Extra vault-relative prefixes the user excluded. */
    userExcludes: string[];
    /** Where this plugin lives, so the engine can refuse to sync its own state. */
    pluginDir: string;
    /**
     * Carry each device's settings outbox and history — settings sync is on,
     * and this engine may be the only thing moving the vault between devices.
     */
    carrySettings?: boolean;
    conflictAction: PlanOptions['conflictAction'];
    protectModifyRatio: number;
    maxFileSize: number;
    /** Parallel transfers. */
    concurrency: number;
    deviceLabel: string;
    /** Where the last agreed text of each note is kept; without it merges are two-way. */
    bases?: BaseStore;
    /**
     * The files Obsidian itself knows of, with their sizes and times: no
     * reading of the disk, no hidden files, and possibly a moment out of date.
     * Used by a `quick` plan, and only where it agrees with the record.
     */
    index?: () => Iterable<{ path: string; size: number; mtime: number }>;
    /** Whether somebody is typing in this note right now. */
    busy?: (path: string) => boolean;
    /** What Obsidian has renamed, oldest first, in vault paths; see `originOf`. */
    pathChanges?: () => readonly PathChange[];
}

export interface LookOptions {
    /** Look at the disk only where Obsidian's own index says something changed. */
    quick?: boolean;
    /** Ask the server for its whole list, whatever is kept of it. */
    fresh?: boolean;
}

export interface SyncProgress {
    done: number;
    total: number;
    key: string;
    /**
     * Bytes moved so far, against what the plan expects to move.
     *
     * Counted rather than measured: the size comes from the plan's own entities,
     * so it is what the two sides claimed before the run began. That is enough
     * for a rate and an estimate and is not enough to bill anyone for — a file
     * edited between the preview and the run moves a different number of bytes
     * than this says, and encryption adds its own overhead on top.
     *
     * A run is counted in files as well because a deletion moves nothing at all:
     * a plan that only removes paths would otherwise sit at zero of zero bytes
     * for its whole length, which reads as a stuck progress bar.
     */
    bytes: number;
    totalBytes: number;
    /** When the run began — a rate is this and the clock, and nothing else. */
    startedAt: number;
}

/**
 * How much a single decision moves.
 *
 * The larger of the two sides, because a push sends the local copy and a pull
 * fetches the remote one and only one of the two is ever set for a creation.
 * Deletions are zero: removing a path transfers no content, and counting its
 * old size would make a run that frees space look like a run that spends it.
 */
function itemBytes(item: SyncPlanItem): number {
    if (isDeletion(item) || isRename(item)) return 0;
    return Math.max(item.local?.size ?? 0, item.remote?.size ?? 0);
}

/** What a `smart` conflict actually resolved to, once the contents were read. */
export interface MergeOutcomeReport {
    key: string;
    /** `merged` reconciled the note; `kept_both` means it could not be proven. */
    outcome: 'merged' | 'kept_both';
    /** Why it could not merge, when it could not. */
    reason?: string;
    notes: MergeNote[];
}

export interface SyncRunResult {
    plan: SyncPlan;
    /** Items carried out successfully. */
    applied: number;
    /** Items that threw, with the reason. The run continues past each. */
    failed: Array<{
        key: string;
        error: string;
        /** Only that it changed between the plan and its turn: nothing is wrong with it. */
        stale?: true;
    }>;
    /** True when nothing was applied because the plan was blocked. */
    refused: boolean;
    /**
     * How each attempted merge turned out.
     *
     * The plan could only promise an attempt — it has metadata, not contents —
     * so this is where the user finds out which notes were actually reconciled
     * and which were left as two copies to sort out by hand.
     */
    merges: MergeOutcomeReport[];
    /**
     * Another device's settings outbox came down in this run, so settings sync
     * has something new to merge — now, rather than at its next poll.
     */
    settingsArrived: boolean;
    /**
     * What the synced files take up on the server once the run is over — see
     * `remoteBytesAfter`.
     */
    remoteBytes: number;
    /** The run was stopped before it got through the plan. */
    cancelled: boolean;
    /**
     * Actionable paths a stopped run never reached. Neither applied nor
     * failed: their records are untouched, and the next run plans them again.
     */
    pending: string[];
}

export interface ApplyOptions {
    force?: boolean;
    onProgress?: (p: SyncProgress) => void;
    /**
     * Stops the run between files. What is under way finishes — half a file
     * on either side would be worse than the whole of it — and nothing new
     * starts. Deletions, which come last, are not begun at all.
     */
    signal?: AbortSignal;
    /**
     * Only send: nothing is written or deleted on either side but by an upload.
     * For the moment the app is being left, when there is time for little else.
     */
    onlySend?: boolean;
}

const MTIME_TOLERANCE_MS = 2000;
const PROTECT_MIN_FILES = 10;

/**
 * How often a long run writes down what it has done so far.
 *
 * The previous-sync record used to be written once, at the end. A run that
 * never reached the end — Obsidian closed, a phone suspended the app halfway
 * through a first sync — left no trace of the files it had moved, and the next
 * run met every one of them on both sides with no record: a conflict per file,
 * which under `keep_both` is a duplicate of every attachment in the vault.
 */
const CHECKPOINT_MS = 10_000;

/** Parallel `stat` calls while listing the vault; see `listLocal`. */
const LOCAL_STAT_CONCURRENCY = 16;

/** The file is no longer what the plan saw; said calmly, since the next run sorts it out. */
class ChangedHereError extends Error {
    constructor() {
        super('Changed on this device since the plan was made; left for the next run.');
    }
}

/** What `carryOut` needs besides the item. */
interface RunContext {
    merges: MergeOutcomeReport[];
    /**
     * Record a path that is not on the plan but was settled by this run — a
     * conflict copy uploaded beside the note it came from.
     */
    extra: (record: PrevSyncRecord) => void;
    /** A file has its new name on both sides, whatever becomes of the rest of its item. */
    renamed: (record: PrevSyncRecord, was: Rename) => void;
}

export class SyncEngine {
    private readonly prevStore: PrevSyncStore;

    constructor(
        private readonly fs: ModuleFs,
        private readonly remote: SyncRemote,
        prevStore: PrevSyncStore,
        private readonly deviceId: string,
        private readonly opts: EngineOptions
    ) {
        this.prevStore = prevStore;
    }

    /**
     * Work out what a run would do. Reads both sides; writes nothing.
     */
    async plan(now = Date.now(), { quick = false, fresh = false }: LookOptions = {}): Promise<SyncPlan> {
        const record = this.readPrev();
        const [local, listed, prev] = await Promise.all([
            quick ? record.then((prev) => this.glanceLocal(prev)) : this.listLocal(),
            this.remote.list(fresh),
            record,
        ]);
        const plan = await this.planFrom(local, listed, prev, now);
        // A note missing from a list put together from changes is not deleted
        // here on that word alone: the whole list is asked for first.
        if (this.remote.changed && !fresh && plan.stats.deleteLocal > 0) {
            return this.planFrom(local, await this.remote.list(true), prev, now);
        }
        return plan;
    }

    private async planFrom(
        local: FileEntity[],
        listed: FileEntity[],
        prev: PrevSyncRecord[],
        now: number
    ): Promise<SyncPlan> {
        const remote = this.remote.caseInsensitive ? alignCase(listed, local, prev) : listed;

        const opts: PlanOptions = {
            conflictAction: this.opts.conflictAction,
            protectModifyRatio: this.opts.protectModifyRatio,
            protectMinFiles: PROTECT_MIN_FILES,
            maxFileSize: this.opts.maxFileSize,
            mtimeToleranceMs: MTIME_TOLERANCE_MS,
            isExcluded: this.excluder(),
            nameFits: (key) => this.remote.keyFits?.(key) ?? true,
            isMergeable: isMergeableKey,
            deviceLabel: this.opts.deviceLabel,
            now,
            firstRun: prev.length === 0,
            ownerOf: this.owner(),
        };
        opts.renames = await this.renamesAmong(local, remote, prev, opts);
        let plan = buildSyncPlan(local, remote, prev, opts);

        const alike = lookalikes(plan, MTIME_TOLERANCE_MS);
        if (alike.length > 0) {
            const identical = await this.identicalAmong(alike);
            plan = buildSyncPlan(local, remote, prev, { ...opts, identical });
        }
        return { ...plan, remoteId: this.remote.id };
    }

    /** Which files are old ones under another name; see `findRenames`. */
    private renamesAmong(
        local: FileEntity[],
        remote: FileEntity[],
        prev: PrevSyncRecord[],
        opts: PlanOptions
    ): Promise<Rename[]> {
        const changes = this.opts.pathChanges?.() ?? [];
        return findRenames(local, remote, prev, {
            originOf: (key, known) => {
                const inVault = (path: string) => {
                    const at = this.toKey(path);
                    return at !== null && known(at);
                };
                const origin = originOf(this.localPath(key), changes, inVault);
                return origin === null ? null : this.toKey(origin);
            },
            sameHere: async (record, key) => {
                try {
                    const data = await this.fs.readBinary(this.localPath(key));
                    if (record.remote.hash && this.remote.hashOf) {
                        return (await this.remote.hashOf(data)) === record.remote.hash;
                    }
                    const agreed = await this.agreedText({ key: record.key, prev: record });
                    return agreed !== null && agreed === decodeText(data);
                } catch {
                    return false;
                }
            },
            sameThere: async (record, key) => {
                try {
                    const agreed = await this.agreedText({ key: record.key, prev: record });
                    if (agreed === null) return false;
                    return agreed === decodeText(await this.remote.readBinary(key));
                } catch {
                    return false;
                }
            },
            movesHere: this.fs.rename !== undefined,
            movesThere: this.remote.move !== undefined,
            etagIsHash: this.remote.etagIsHash === true,
            leaveAlone: (key) =>
                opts.isExcluded(key) ||
                opts.nameFits?.(key) === false ||
                (opts.ownerOf?.(key) ?? null) !== null,
            maxFileSize: opts.maxFileSize,
            mtimeToleranceMs: opts.mtimeToleranceMs,
        });
    }

    /**
     * Work out what overwriting one side with the other would do.
     *
     * Same three listings as `plan()`, handed to a builder that has been told
     * the answer instead of working it out — see `buildForcedPlan`. It is a
     * separate entry point rather than a flag on `plan()` because the two
     * answer different questions, and a boolean deep in a call chain is how
     * "what changed" quietly becomes "delete the other side".
     */
    async forcePlan(direction: ForceDirection, now = Date.now()): Promise<SyncPlan> {
        const [local, listed, prev] = await Promise.all([
            this.listLocal(),
            this.remote.list(true),
            this.readPrev(),
        ]);
        const remote = this.remote.caseInsensitive ? alignCase(listed, local, prev) : listed;

        const plan = buildForcedPlan(local, remote, prev, direction, {
            conflictAction: this.opts.conflictAction,
            protectModifyRatio: this.opts.protectModifyRatio,
            protectMinFiles: PROTECT_MIN_FILES,
            maxFileSize: this.opts.maxFileSize,
            mtimeToleranceMs: MTIME_TOLERANCE_MS,
            isExcluded: this.excluder(),
            nameFits: (key) => this.remote.keyFits?.(key) ?? true,
            isMergeable: isMergeableKey,
            deviceLabel: this.opts.deviceLabel,
            now,
            firstRun: prev.length === 0,
        });
        return { ...plan, remoteId: this.remote.id };
    }

    /**
     * Carry out a plan.
     *
     * `force` is the user having read a blocked plan and said yes anyway. It is
     * a parameter rather than a setting so that consenting is always an act, and
     * never a state someone left switched on months ago.
     */
    async apply(plan: SyncPlan, opts: ApplyOptions = {}): Promise<SyncRunResult> {
        // Before anything else, including the blocked check: a plan for one
        // server carried out against another is wrong whether or not anyone
        // approved it. See `SyncPlan#remoteId`.
        if (plan.remoteId !== undefined && plan.remoteId !== this.remote.id) {
            throw new Error(
                'This plan was made for a different server than the one now configured. Look again before applying.'
            );
        }

        const actionable = plan.items.filter((i) => ACTIONABLE_DECISIONS.has(i.decision));
        const work = opts.onlySend ? actionable.filter(isSend) : actionable;

        if (plan.blocked && !opts.force) {
            return {
                plan,
                applied: 0,
                failed: [],
                refused: true,
                merges: [],
                settingsArrived: false,
                remoteBytes: remoteBytesAfter(plan.items, new Map()),
                cancelled: false,
                pending: [],
            };
        }

        // Transfers first, deletions last, so that a run cut short — stopped,
        // or closed — has more data on both sides than it should rather than
        // less. A failed transfer does not hold the deletions back: each
        // deletion was planned from its own path's record and is checked
        // against what is there now, and an unrelated file that could not be
        // uploaded says nothing about whether this one may go. Where a
        // deletion and a failed transfer are one rename, the content is still
        // on the other side under its new name, and the next run brings it.
        const transfers = work.filter((i) => !isDeletion(i));
        const deletions = work.filter(isDeletion);

        const failed: SyncRunResult['failed'] = [];
        const merges: MergeOutcomeReport[] = [];
        const settled = new Map<string, PrevSyncRecord | null>();
        const extras = new Map<string, PrevSyncRecord>();
        const renamed = new Map<string, PrevSyncRecord>();
        const attempted = new Set<string>();
        const trashed: string[] = [];
        let done = 0;
        let bytes = 0;

        const totalBytes = work.reduce((sum, item) => sum + itemBytes(item), 0);
        const startedAt = Date.now();
        const ctx: RunContext = {
            merges,
            extra: (record) => extras.set(record.key, record),
            renamed: (record, was) => {
                renamed.set(record.key, record);
                if (was.local !== record.key) trashed.push(was.local);
            },
        };

        // Checkpoints are written one after another, never two at once, and
        // the final record waits for the last of them — two writes of one
        // file racing could leave the older one on disk.
        let writing: Promise<void> = Promise.resolve();
        let checkpointAt = startedAt;
        const checkpoint = () => {
            // A renamed file is on record under its new name from the moment it
            // has it, and what the item did next replaces that.
            const snapshot = new Map([...renamed, ...settled]);
            const extraSnapshot = new Map(extras);
            writing = writing
                .then(() => this.recordPrev(plan, snapshot, extraSnapshot))
                .catch(() => undefined);
        };

        const run = async (item: SyncPlanItem) => {
            // Not under somebody's hands: the note waits for the next run.
            if (writesHere(item) && this.isBusy(item)) return;
            attempted.add(item.key);
            try {
                const record = await this.carryOut(item, ctx);
                settled.set(item.key, record);
                if (item.decision === 'remote_is_deleted_thus_also_delete_local') {
                    trashed.push(item.key);
                }
            } catch (err) {
                // One unreachable file must not abandon the rest of the run, and
                // must not update its previous-sync record — leaving it unsettled
                // is what makes the next run retry it.
                const stale = err instanceof ChangedHereError || err instanceof RemoteChangedError;
                failed.push({ key: item.key, error: describe(err), ...(stale ? { stale: true } : {}) });
            } finally {
                done++;
                // Counted on the way out whether the item succeeded or not: the
                // bar is reporting how far through the WORK the run is, and a
                // failure is a finished attempt. Skipping it would leave the bar
                // permanently short of the end on any run with a bad file in it.
                bytes += itemBytes(item);
                opts.onProgress?.({
                    done,
                    total: work.length,
                    key: item.key,
                    bytes,
                    totalBytes,
                    startedAt,
                });
                const now = Date.now();
                if (now - checkpointAt >= CHECKPOINT_MS) {
                    checkpointAt = now;
                    checkpoint();
                }
            }
        };

        await this.pool(transfers, run, opts.signal);
        await this.pool(deletions, run, opts.signal);

        await writing;
        await this.recordPrev(plan, new Map([...renamed, ...settled]), extras);
        await this.tidyFolders(trashed);

        const ownerOf = this.owner();
        const settingsArrived = work.some(
            (item) => settled.has(item.key) && isPull(item) && ownerOf(item.key) === 'remote'
        );

        let remoteBytes = remoteBytesAfter(plan.items, settled);
        for (const record of extras.values()) remoteBytes += record.remote.size;

        return {
            plan,
            applied: settled.size,
            failed,
            refused: false,
            merges,
            settingsArrived,
            remoteBytes,
            cancelled: opts.signal?.aborted === true,
            pending: actionable
                .filter((item) => !attempted.has(item.key))
                .map((item) => item.key),
        };
    }

    /** Under either of its names: the one it has here may be about to change. */
    private isBusy({ key, renamed }: SyncPlanItem): boolean {
        return [key, renamed?.local ?? key].some((k) => this.opts.busy?.(this.localPath(k)));
    }

    // ── Carrying out one decision ────────────────────

    /**
     * Returns the record to remember for this path, or null when the path should
     * be forgotten (it no longer exists on either side).
     */
    private async carryOut(planned: SyncPlanItem, ctx: RunContext): Promise<PrevSyncRecord | null> {
        const item = planned.renamed
            ? await this.followRename(planned, planned.renamed, ctx)
            : planned;
        switch (item.decision) {
            case 'local_is_renamed_then_move_remote':
            case 'remote_is_renamed_then_move_local':
                return item.prev ?? null;

            case 'local_is_created_then_push':
                // Another device may have made a note of the same name since
                // the listing. A server that checks for itself needs no asking,
                // which on a first run is a request saved per file.
                return this.push(
                    item.key,
                    this.remote.guardsWrites ? 'absent' : await this.expectRemoteAsPlanned(item)
                );

            case 'local_is_modified_then_push':
                return this.push(item.key, await this.expectRemoteAsPlanned(item));

            case 'remote_is_created_then_pull':
            case 'remote_is_modified_then_pull':
                await this.expectLocalAsPlanned(item);
                return this.pull(item);

            case 'conflict_created_then_keep_local': {
                const expected = await this.expectRemoteAsPlanned(item);
                const sides = await this.compareSides(item);
                if (sides.same) return sides.same;
                return this.push(item.key, expected);
            }

            case 'conflict_created_then_keep_remote': {
                await this.expectLocalAsPlanned(item);
                const sides = await this.compareSides(item);
                if (sides.same) return sides.same;
                return this.pull(item, sides.remoteData);
            }

            case 'conflict_created_then_smart_merge':
                return this.smartMerge(item, ctx);

            case 'conflict_created_then_keep_both': {
                const sides = await this.compareSides(item);
                if (sides.same) return sides.same;
                return this.keepBoth(item, ctx, sides.remoteData);
            }

            case 'local_is_deleted_thus_also_delete_remote':
                await this.remote.remove(item.key, await this.expectRemoteAsPlanned(item));
                return null;

            case 'remote_is_deleted_thus_also_delete_local':
                await this.expectLocalAsPlanned(item);
                // To the trash, not gone: a deletion that arrived from another
                // device is the one the user did not make here, and the one
                // they are most likely to want back.
                await this.fs.trashFile(this.localPath(item.key));
                return null;

            default:
                return null;
        }
    }

    /**
     * Give a renamed file its new name on the side that still has the old one,
     * and answer with the item as it is after that: an ordinary one.
     *
     * From here on the file is on record under its new name, whatever happens
     * to the rest of the item. An edit that waited under the old name on the
     * server keeps its old version there, so that it still counts as one.
     */
    private async followRename(
        item: SyncPlanItem,
        was: Rename,
        ctx: RunContext
    ): Promise<SyncPlanItem> {
        const { key, prev, remote: planned } = item;
        if (!prev || !planned) throw new ChangedHereError();

        if (was.local !== key) await this.renameHere(item, was.local);
        const remote = was.remote === key ? planned : await this.renameThere(item, was.remote);

        const untouched = sameRemote(planned, prev.remote, MTIME_TOLERANCE_MS);
        const asPlanned = !planned.hash || !remote.hash || planned.hash === remote.hash;
        const record: PrevSyncRecord = {
            key,
            local: prev.local,
            remote: untouched && asPlanned ? remoteSide(remote) : prev.remote,
        };
        await this.keepUnderNewName(was.from, record);
        ctx.renamed(record, was);
        // Edited there between the look and the move, which took the edit along.
        if (!asPlanned) throw new RemoteChangedError();
        return { ...item, remote, prev: record, renamed: undefined };
    }

    private async renameHere(item: SyncPlanItem, from: string): Promise<void> {
        await this.expectLocalAsPlanned({ ...item, key: from });
        const path = this.localPath(item.key);
        if (!this.fs.rename || (await this.fs.stat(path))) throw new ChangedHereError();
        const slash = path.lastIndexOf('/');
        if (slash > 0) await this.fs.mkdirp(path.slice(0, slash));
        await this.fs.rename(this.localPath(from), path);
    }

    /**
     * A server that cannot rename gets the file anew. The old one goes last
     * and only if it is still what was copied: cut short in between, there are
     * two files, never none.
     */
    private async renameThere(item: SyncPlanItem, from: string): Promise<FileEntity> {
        const { key, remote } = item;
        const seen = await this.expectRemoteAsPlanned({ ...item, key: from });
        if (!remote || seen === 'absent') throw new RemoteChangedError();
        const moved = await this.remote.move?.(from, key);
        if (moved) return moved;

        const data = await this.remote.readBinary(from);
        if (!this.remote.guardsWrites && (await this.remote.stat(key))) throw new RemoteChangedError();
        const stored = await this.remote.write(key, data, remote.mtimeCli, 'absent');
        await this.remote.remove(from, seen);
        return stored;
    }

    /**
     * Refuse to overwrite or remove a local file the plan did not see.
     *
     * A plan describes the vault at the moment it was made, and it may be
     * carried out minutes later — a preview read before Apply was pressed, or
     * an automatic run that spent a while listing a large remote. A note edited
     * in that gap is not the note the plan decided about, and pulling over it
     * or deleting it would throw the edit away. So the file is checked against
     * what the plan saw, and a difference stops this one item: it stays
     * unsettled, and the next run plans it again from what is actually there.
     */
    private async expectLocalAsPlanned(item: SyncPlanItem): Promise<void> {
        const stat = await this.fs.stat(this.localPath(item.key));
        const planned = item.local;
        const unchanged = stat
            ? stat.type === 'file' &&
              !!planned &&
              stat.size === planned.size &&
              stat.mtime === planned.mtimeCli
            : !planned;
        if (!unchanged) throw new ChangedHereError();
    }

    /**
     * The same check on the server, before anything there is overwritten or
     * removed.
     *
     * Another device may have written a new version since the listing — two
     * devices syncing on the same edit is the ordinary case once automatic
     * sync is on — and replacing or deleting that version would throw away
     * its edit, not the file this device decided about.
     *
     * Already gone is accepted either way: a deletion wanted exactly that, and
     * an upload simply puts the file back.
     *
     * The answer is what was seen, to be handed on with the write: a server
     * that can compares it once more at the moment of writing, which closes
     * the gap between this look and that write.
     */
    private async expectRemoteAsPlanned(
        item: SyncPlanItem
    ): Promise<ExpectedVersion | undefined> {
        const now = await this.remote.stat(item.key);
        if (!now) return 'absent';
        if (!item.remote || !sameRemoteVersion(item.remote, now)) throw new RemoteChangedError();
        return now.etag ? { etag: now.etag } : undefined;
    }

    /**
     * Whether a conflict is no conflict at all: both copies hold the same bytes.
     *
     * Metadata cannot tell. The same vault copied onto two devices before sync
     * was set up, a run interrupted after uploading but before its record was
     * written, an edit made identically on both — every one of those arrives as
     * two copies of one size with different times and no record to compare
     * against. Treated as a conflict, `keep_both` doubled every such file,
     * attachments included. Same size is the only case worth the download, and
     * a difference in size settles it without one.
     *
     * `same` is the record that marks the path settled with nothing
     * transferred, when the copies match. Otherwise `remoteData` carries the
     * server's bytes if they were downloaded to compare, so the caller need
     * not fetch them again. A server that gives a hash is compared by it.
     */
    private async compareSides(
        item: SyncPlanItem,
        planning = false
    ): Promise<{ same?: PrevSyncRecord; remoteData?: ArrayBuffer }> {
        if (!item.local || !item.remote || item.local.size !== item.remote.size) return {};

        const path = this.localPath(item.key);
        const byHash = item.remote.hash && this.remote.hashOf ? item.remote.hash : null;
        const remoteData = byHash ? undefined : await this.remote.readBinary(item.key);
        const stat = await this.fs.stat(path);
        if (!stat || stat.type !== 'file') return { remoteData };
        const localData = await this.fs.readBinary(path);
        const alike = remoteData
            ? sameBytes(localData, remoteData)
            : (await this.remote.hashOf?.(localData)) === byHash;
        if (!alike) return { remoteData };

        const same = toPrevRecord(
            { key: item.key, size: stat.size, mtimeCli: stat.mtime },
            item.remote
        );
        // While planning the record is not rewritten, and the text it speaks of
        // has to stay the one that is kept.
        return { same: planning ? same : await this.agreed(same, localData) };
    }

    /** The paths among these whose two copies really are the same bytes. */
    private async identicalAmong(items: SyncPlanItem[]): Promise<ReadonlySet<string>> {
        const identical = new Set<string>();
        await this.pool(items, async (item) => {
            try {
                if ((await this.compareSides(item, true)).same) identical.add(item.key);
            } catch {
                // Not read, so not known to be the same: it stays a conflict.
            }
        });
        return identical;
    }

    /**
     * Read both versions, reconcile them, and put the result on both sides.
     *
     * Falls back to keeping both copies whenever the merge cannot be proven
     * safe — including when either side is not decodable text. That fallback is
     * the reason this is allowed to run automatically at all: the worst outcome
     * is two files where there was one, which the user can see and fix, rather
     * than a note quietly rewritten.
     */
    private async smartMerge(item: SyncPlanItem, ctx: RunContext): Promise<PrevSyncRecord | null> {
        const path = this.localPath(item.key);
        // The server first, the disk second. The download is the slow part, and
        // the local copy read before it would be however old the download took
        // to arrive by the time the merge overwrites it — long enough to type
        // into. Read last, it is the note as it stands, and nothing awaits
        // between reading it and writing the merge back.
        const expected = await this.expectRemoteAsPlanned(item);
        const remoteData = await this.remote.readBinary(item.key);
        const base = await this.agreedText(item);
        const localData = await this.fs.readBinary(path);

        // The same bytes on both sides: nothing to merge and nothing to send.
        if (sameBytes(localData, remoteData) && item.remote) {
            const stat = await this.fs.stat(path);
            if (stat && stat.type === 'file') {
                ctx.merges.push({ key: item.key, outcome: 'merged', notes: [] });
                return this.agreed(
                    toPrevRecord(
                        { key: item.key, size: stat.size, mtimeCli: stat.mtime },
                        item.remote
                    ),
                    localData
                );
            }
        }

        const remoteText = decodeText(remoteData);
        const localText = decodeText(localData);

        const keepBoth = (reason: string): Promise<PrevSyncRecord | null> => {
            ctx.merges.push({ key: item.key, outcome: 'kept_both', reason, notes: [] });
            return this.keepBoth(item, ctx, remoteData);
        };

        if (localText === null || remoteText === null) {
            return keepBoth('not_text');
        }

        const options: MergeOptions = {
            // The same rule the other conflict actions use, so switching to
            // `smart` does not silently change who wins a tie.
            prefer: pickNewer(item) === 'remote' ? 'remote' : 'local',
            base,
        };
        // A canvas is JSON, and the line-oriented merger sees JSON as prose: it
        // would refuse the moment both sides were touched, however unrelated
        // the two edits were. Nodes and edges carry ids, so they can be matched
        // up properly instead.
        const outcome = item.key.toLowerCase().endsWith('.canvas')
            ? mergeCanvas(localText, remoteText, options)
            : mergeMarkdown(localText, remoteText, options);

        if (outcome.kind === 'unmergeable') return keepBoth(outcome.reason);
        if (outcome.kind === 'identical') {
            ctx.merges.push({ key: item.key, outcome: 'merged', notes: [] });
            return this.push(item.key, expected);
        }

        await this.fs.write(path, outcome.text);
        ctx.merges.push({ key: item.key, outcome: 'merged', notes: outcome.notes });
        return this.push(item.key, expected);
    }

    /**
     * Keep both versions: the server's lands beside the local one under a new
     * name, and the local one goes up as the canonical version.
     *
     * The copy goes up too, in the same run. Left on this device alone it
     * reached the other one only after this device's next run — and until then
     * the device whose edit lost the name had no sign of the conflict at all.
     * Its upload is a courtesy rather than the point: if it fails, or the name
     * will not fit on the server, the copy is safe here and the next run
     * offers it as a new file.
     *
     * `remoteData`, when the caller already downloaded the server's version,
     * saves fetching it twice.
     */
    private async keepBoth(
        item: SyncPlanItem,
        ctx: RunContext,
        remoteData?: ArrayBuffer
    ): Promise<PrevSyncRecord | null> {
        const copy = item.conflictCopyKey;
        const data = remoteData ?? (await this.remote.readBinary(item.key));
        // After the download, before the copy is made: a server that has moved
        // on is a conflict for the next run, which would make its own copy.
        const expected = await this.expectRemoteAsPlanned(item);
        if (copy) {
            await this.writeLocal(copy, data);
            if (this.remote.keyFits?.(copy) ?? true) {
                try {
                    const record = await this.push(copy, 'absent');
                    if (record) ctx.extra(record);
                } catch {
                    // Kept here; see above.
                }
            }
        }
        return this.push(item.key, expected);
    }

    /**
     * Upload a local file. Throws when it is no longer there.
     *
     * Throwing rather than answering "nothing to record": a file deleted on
     * this device between the plan and its upload is a deletion the next run
     * has to see, and it can only see one against the record the path already
     * had. Dropping that record made the next run meet the server's copy with
     * no history — a new file — and bring the deleted note back.
     */
    private async push(key: string, expected?: ExpectedVersion): Promise<PrevSyncRecord> {
        const path = this.localPath(key);
        const stat = await this.fs.stat(path);
        if (!stat || stat.type !== 'file') throw new ChangedHereError();

        const data = await this.fs.readBinary(path);
        const stored = await this.remote.write(key, data, stat.mtime, expected);
        return this.agreed(
            toPrevRecord({ key, size: stat.size, mtimeCli: stat.mtime }, stored),
            data
        );
    }

    /**
     * Download a file from the remote and write it to the same path here.
     *
     * One `stat` after the download, rather than the listing again: enough to
     * know that what arrived is the version the plan listed. If the server has
     * moved on, there is no telling which version these bytes are — and
     * recording the new one against the old bytes would hide its edit from this
     * device until it was overwritten. A server that cannot describe the file
     * (a listing that lags, a deletion in between) leaves the plan's own entity
     * for the record; with no record, the next run would re-upload a note the
     * server had just deleted.
     *
     * The local file is looked at again last, right before it is replaced: the
     * download took a while, and somebody may have been typing.
     *
     * `data` is the file's contents, when the caller already downloaded them.
     */
    private async pull(item: SyncPlanItem, data?: ArrayBuffer): Promise<PrevSyncRecord | null> {
        const { key, remote: planned } = item;
        const bytes = data ?? (await this.remote.readBinary(key));
        const now = await this.remote.stat(key);
        if (now && planned && !sameRemoteVersion(planned, now)) throw new RemoteChangedError();

        await this.expectLocalAsPlanned(item);
        const path = await this.writeLocal(key, bytes);
        const stat = await this.fs.stat(path);
        if (!stat || stat.type !== 'file') throw new Error(`"${key}" did not arrive on disk.`);

        const remote = now ?? planned;
        if (!remote) return null;
        return this.agreed(
            toPrevRecord({ key, size: stat.size, mtimeCli: stat.mtime }, remote),
            bytes
        );
    }

    /** Write bytes to a key's place in the vault, making its folder. */
    private async writeLocal(key: string, data: ArrayBuffer): Promise<string> {
        const path = this.localPath(key);
        const slash = path.lastIndexOf('/');
        if (slash > 0) await this.fs.mkdirp(path.slice(0, slash));
        await this.fs.writeBinary(path, data);
        return path;
    }

    /**
     * Remove the folders a run emptied by sending their files to the trash.
     *
     * A folder deleted on another device used to arrive here as its files
     * gone and the folder itself left behind, empty — and after a reorganised
     * vault, a tree of them. Only the folders that held a trashed file are
     * looked at, from the deepest up, and only one with nothing at all left in
     * it is removed; the sync root itself never is.
     */
    private async tidyFolders(trashedKeys: string[]): Promise<void> {
        const removeEmpty = this.fs.removeEmptyDir?.bind(this.fs);
        if (!removeEmpty || trashedKeys.length === 0) return;

        const folders = new Set<string>();
        for (const key of trashedKeys) {
            const parts = key.split('/');
            for (let depth = parts.length - 1; depth > 0; depth--) {
                folders.add(parts.slice(0, depth).join('/'));
            }
        }

        // Deepest first, so a parent is looked at after its children went.
        const ordered = [...folders].sort((a, b) => b.split('/').length - a.split('/').length);
        for (const folder of ordered) {
            try {
                await removeEmpty(this.localPath(folder));
            } catch {
                // Tidying is never worth failing a run over.
            }
        }
    }

    // ── Previous-sync bookkeeping ────────────────────

    /**
     * Fold this run's outcomes into the stored record.
     *
     * Paths that were already `equal` keep the record they had; paths that were
     * carried out get a fresh one; paths that failed keep the OLD record, so the
     * next run sees them as still needing work rather than as settled. Paths
     * settled beside the plan — conflict copies — are added.
     */
    private async recordPrev(
        plan: SyncPlan,
        settled: ReadonlyMap<string, PrevSyncRecord | null>,
        extras: ReadonlyMap<string, PrevSyncRecord> = new Map()
    ): Promise<void> {
        const out: PrevSyncRecord[] = [];
        const onPlan = new Set<string>();

        for (const item of plan.items) {
            onPlan.add(item.key);
            if (settled.has(item.key)) {
                const record = settled.get(item.key);
                if (record) out.push(record);
                // A null record means the path is gone from both sides; dropping
                // it is what stops a deleted file being resurrected next run.
                continue;
            }

            if (item.decision === 'equal' && item.local && item.remote) {
                out.push(toPrevRecord(item.local, item.remote));
                continue;
            }

            // Skipped, failed, or gone — keep whatever we knew before.
            if (item.prev) out.push(item.prev);
        }

        for (const [key, record] of extras) {
            if (!onPlan.has(key)) out.push(record);
        }

        const id = await this.recordId();
        if (id !== null) await this.prevStore.write(this.deviceId, id, out);
    }

    /** What the record is filed under; see `RemoteRecordName`. */
    private async recordId(): Promise<string | null> {
        return this.remote.record ? this.remote.record.id() : this.remote.id;
    }

    /** The record of the last run, moved off its old name if it still has one. */
    private async readPrev(): Promise<PrevSyncRecord[]> {
        const id = await this.recordId();
        if (id !== null && this.remote.record) {
            await this.prevStore.adopt(this.deviceId, id, this.remote.id);
        }
        await this.prevStore.dropHashed(this.deviceId);
        return id === null ? [] : this.prevStore.read(this.deviceId, id);
    }

    /** Forget this remote entirely; the next run is a reviewed first run. */
    async forgetHistory(): Promise<void> {
        // By its beginning where the full name is the server's to tell: this is
        // pressed when things have gone wrong, and may well be pressed offline.
        if (this.remote.record) {
            await this.prevStore.forgetAll(this.deviceId, this.remote.record.prefix);
        } else {
            await this.prevStore.forget(this.deviceId, this.remote.id);
        }
        await this.opts.bases?.clear(this.remote.record?.prefix ?? this.remote.id);
    }

    // ── What both sides last agreed on ───────────────

    /** Both sides now hold these bytes: keep them beside the record that says so. */
    private async agreed(record: PrevSyncRecord, data: ArrayBuffer): Promise<PrevSyncRecord> {
        const { bases } = this.opts;
        if (!bases || !keepsBase(record.key, data.byteLength)) return record;
        const id = await this.recordId();
        const text = decodeText(data);
        if (id !== null && text !== null) await bases.put(id, record.key, record.local, text);
        return record;
    }

    /** The agreed text goes with the note: a later merge asks for it by the new name. */
    private async keepUnderNewName(from: string, record: PrevSyncRecord): Promise<void> {
        const { bases } = this.opts;
        const id = bases ? await this.recordId() : null;
        if (!bases || id === null) return;
        const text = await bases.get(id, from, record.local);
        if (text !== null) await bases.put(id, record.key, record.local, text);
    }

    /**
     * The text a note had when this device and the server last agreed on it.
     *
     * Null when it is not kept, or when what is kept is not that version: a
     * merge against the wrong one would take somebody's line for a deletion.
     * Then the server is asked, if it is one that keeps old versions by name.
     */
    private async agreedText({
        key,
        prev,
    }: Pick<SyncPlanItem, 'key' | 'prev'>): Promise<string | null> {
        const { bases } = this.opts;
        if (!prev || !bases) return null;
        const id = await this.recordId();
        const kept = id === null ? null : await bases.get(id, key, prev.local);
        if (kept !== null || !prev.remote.etag || !this.remote.readVersion) return kept;
        try {
            return decodeText(await this.remote.readVersion(key, prev.remote.etag));
        } catch {
            return null;
        }
    }

    /**
     * Keep the texts of notes that agree but were never carried by a run: the
     * whole vault, for somebody who was in step before texts were kept at all.
     *
     * Only a file that is still exactly the one on record: it has not been
     * touched since the two sides agreed, so its text is what they agreed on.
     * A part of the vault at a time, and nothing here can fail a run.
     */
    async keepAgreed(limit = 500): Promise<void> {
        const { bases } = this.opts;
        const id = bases ? await this.recordId() : null;
        if (!bases || id === null) return;
        const records = await this.prevStore.read(this.deviceId, id);
        if (records.length === 0) return;

        const known = await bases.known(id);
        const current = new Set(records.map((record) => record.key));
        await bases.remove(
            id,
            [...known.keys()].filter((key) => !current.has(key))
        );

        const missing = records.filter(
            ({ key, local }) => keepsBase(key, local.size) && known.get(key) !== stampOf(local)
        );
        for (const record of missing.slice(0, limit)) {
            const path = this.localPath(record.key);
            const untouched = async () => {
                const stat = await this.fs.stat(path);
                return stat?.size === record.local.size && stat.mtime === record.local.mtime;
            };
            try {
                if (!(await untouched())) continue;
                const data = await this.fs.readBinary(path);
                if (await untouched()) await this.agreed(record, data);
            } catch {
                // Gone or unreadable: the next run has its own view of that.
            }
        }
    }

    // ── Local side ───────────────────────────────────

    private async listLocal(): Promise<FileEntity[]> {
        const root = trimSlashes(this.opts.localRoot);
        const paths = await this.fs.walk(root || '/');
        const isExcluded = this.excluder();
        const candidates: Array<{ path: string; key: string }> = [];
        for (const path of paths) {
            const key = this.toKey(path);
            if (key === null || isExcluded(key)) continue;
            candidates.push({ path, key });
        }

        return this.statAll(candidates);
    }

    /**
     * The local files without walking the disk.
     *
     * Obsidian's index is a hint and no more: a file it shows exactly as the
     * record has it is unchanged, and everything else — changed, missing, or
     * hidden and so never in the index — is looked at on the disk. What this
     * cannot see is a new hidden file, and a walk finds that.
     */
    private async glanceLocal(prev: PrevSyncRecord[]): Promise<FileEntity[]> {
        if (!this.opts.index) return this.listLocal();
        const isExcluded = this.excluder();
        const last = new Map(prev.map((record) => [record.key, record.local]));
        const unchanged: FileEntity[] = [];
        const look = new Map<string, string>();
        for (const { path, size, mtime } of this.opts.index()) {
            const key = this.toKey(path);
            if (key === null || isExcluded(key)) continue;
            const side = last.get(key);
            last.delete(key);
            if (side?.size === size && side.mtime === mtime) {
                unchanged.push({ key, size, mtimeCli: mtime });
            } else look.set(key, path);
        }
        for (const key of last.keys()) {
            if (isSafeKey(key) && !isExcluded(key)) look.set(key, this.localPath(key));
        }
        const looked = await this.statAll([...look].map(([key, path]) => ({ key, path })));
        return [...unchanged, ...looked];
    }

    private async statAll(
        candidates: ReadonlyArray<{ path: string; key: string }>
    ): Promise<FileEntity[]> {
        // Several at a time. One `stat` per file, one after another, is the
        // whole of a large vault's planning time on a phone — the round trips
        // to the filesystem add up long before the server is asked anything.
        const found: Array<FileEntity | null> = new Array<FileEntity | null>(
            candidates.length
        ).fill(null);
        let cursor = 0;
        const worker = async () => {
            while (cursor < candidates.length) {
                const index = cursor++;
                const { path, key } = candidates[index];
                const stat = await this.fs.stat(path);
                if (stat && stat.type === 'file') {
                    found[index] = { key, size: stat.size, mtimeCli: stat.mtime };
                }
            }
        };
        await Promise.all(
            Array.from({ length: Math.min(LOCAL_STAT_CONCURRENCY, candidates.length) }, worker)
        );

        return found.filter((entity): entity is FileEntity => entity !== null);
    }

    private localPath(key: string): string {
        // The excluder already keeps such keys out of every plan; this is the
        // last door, so that no path to a write can be added later that skips it.
        if (!isSafeKey(key)) throw new Error(`Refused an unsafe path from the server: "${key}".`);
        const root = trimSlashes(this.opts.localRoot);
        return root ? `${root}/${key}` : key;
    }

    /** Vault path → key relative to the sync root, or null if outside it. */
    private toKey(path: string): string | null {
        const root = trimSlashes(this.opts.localRoot);
        const clean = trimSlashes(path);
        if (!root) return clean;
        if (clean === root) return '';
        return clean.startsWith(`${root}/`) ? clean.slice(root.length + 1) : null;
    }

    private excluder(): (key: string) => boolean {
        return buildExcluder({
            includeConfigDir: this.opts.includeConfigDir,
            configDir: this.opts.configDir,
            userExcludes: this.opts.userExcludes,
            pluginDir: this.opts.pluginDir,
            localRoot: this.opts.localRoot,
            carrySettings: this.opts.carrySettings,
        });
    }

    private owner(): (key: string) => 'local' | 'remote' | null {
        return settingsOwner({
            pluginDir: this.opts.pluginDir,
            localRoot: this.opts.localRoot,
            deviceId: this.deviceId,
            carrySettings: this.opts.carrySettings,
        });
    }

    // ── Bounded parallelism ──────────────────────────

    /**
     * Run `task` over `items`, at most `concurrency` at a time.
     *
     * A plain `Promise.all` over a few thousand files opens a few thousand
     * requests at once, which mobile webviews and most WebDAV servers answer by
     * failing all of them.
     */
    private async pool<T>(
        items: T[],
        task: (item: T) => Promise<void>,
        signal?: AbortSignal
    ): Promise<void> {
        const limit = Math.max(1, Math.min(16, this.opts.concurrency));
        let cursor = 0;

        const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
            // A stop is honoured between items, never inside one.
            while (cursor < items.length && !signal?.aborted) {
                const item = items[cursor++];
                await task(item);
            }
        });

        await Promise.all(workers);
    }
}

// ── Exclusions ───────────────────────────────────────

export interface ExcluderOptions {
    includeConfigDir: boolean;
    /** The vault's config folder, `.obsidian` unless the user renamed it. */
    configDir: string;
    userExcludes: string[];
    /** Vault path of this plugin, e.g. `.obsidian/plugins/zenith`. */
    pluginDir: string;
    localRoot: string;
    /** Let settings sync's outboxes and history through. See below. */
    carrySettings?: boolean;
}

/**
 * Zenith itself. Each device gets its version from Obsidian: carried as files,
 * one device's build landed in another's folder while that one was running, and
 * a run cut short left the code of one version beside the styles of another.
 */
const OWN_CODE = ['main.js', 'manifest.json', 'styles.css'] as const;

/** The parts of Zenith's `sync/` folder that travel, when settings sync is on. */
const CARRIED_SETTINGS = ['outbox', 'journal'] as const;

/** A vault path, expressed relative to the sync root; null when outside it. */
function relativeTo(localRoot: string, vaultPath: string): string | null {
    const root = trimSlashes(localRoot);
    const clean = trimSlashes(vaultPath);
    if (!root) return clean;
    if (clean === root) return '';
    return clean.startsWith(`${root}/`) ? clean.slice(root.length + 1) : null;
}

/**
 * Which paths the engine must not touch.
 *
 * Pure and exported so the rules can be tested directly — the hard-wired ones
 * especially. Zenith's own `data.json` and `sync/` folder are excluded
 * unconditionally, config-dir setting or not: the settings layer already owns
 * those files, and two writers on one file is precisely the bug this whole
 * module exists to fix. Letting the file engine carry them would reintroduce it
 * one level down. `cache/` too: it holds what each device fetched for itself
 * (the prayer year tables), and carrying it would be traffic and conflicts for
 * files any device can fetch again.
 *
 * With one exception, while settings sync is on: its outboxes and history
 * travel, config folder or not. Settings sync moves nothing itself — it waits
 * for the vault to carry those files — and where this engine is what carries
 * the vault, excluding them left every device merging with nobody. They are
 * safe to carry because each has one writer, the device in its name (see
 * `settingsOwner`). The rest of `sync/` stays: bases, each device's own layout
 * with its tokens, and this engine's own records.
 */
export function buildExcluder(opts: ExcluderOptions): (key: string) => boolean {
    const pluginRel = relativeTo(opts.localRoot, opts.pluginDir);
    const ownState =
        pluginRel === null
            ? []
            : ['sync', 'data.json', 'cache', ...OWN_CODE].map((name) => `${pluginRel}/${name}`);
    const carried =
        opts.carrySettings && pluginRel
            ? CARRIED_SETTINGS.map((part) => `${pluginRel}/sync/${part}`)
            : [];
    // Everything below compares in lower case. Windows and macOS treat
    // `.OBSIDIAN` as `.obsidian`, and so does Dropbox, so a rule that a change of
    // case walks around is no rule at all — the server only has to spell the
    // folder differently to write into it.
    const lower = (paths: string[]) => paths.map((p) => p.toLowerCase());
    const ownPrefixes = lower(ownState);
    const userPrefixes = lower(opts.userExcludes.map(trimSlashes).filter(Boolean));

    const configRel = relativeTo(opts.localRoot, opts.configDir);
    const configPrefix =
        !opts.includeConfigDir && configRel !== null && configRel !== ''
            ? configRel.toLowerCase()
            : null;

    const under = (key: string, prefix: string) => key === prefix || key.startsWith(`${prefix}/`);

    return (key: string): boolean => {
        if (!key || !isSafeKey(key)) return true;

        const folded = key.toLowerCase();
        if (folded.split('/').some((segment) => ALWAYS_SKIPPED.has(segment))) return true;

        // Under a carried folder only the user's own exclusions still apply.
        // Matched in its exact case, unlike the rest: the exception is for the
        // files settings sync writes, and a variant spelling is not one of
        // them — it falls through to the rule for our own state below.
        if (carried.some((dir) => under(key, dir))) {
            return userPrefixes.some((prefix) => under(folded, prefix));
        }

        if (ownPrefixes.some((own) => under(folded, own))) return true;
        if (configPrefix !== null && under(folded, configPrefix)) return true;
        return userPrefixes.some((prefix) => under(folded, prefix));
    };
}

/**
 * Names skipped wherever they appear, whatever the settings say. Lower case.
 *
 * `.git` above all: a repository carried file by file between devices — its
 * index, its lock files, packs caught half-written — is a corrupted repository,
 * and the Obsidian Git plugin keeps one at the root of a great many vaults.
 * `.trash` is where Obsidian, and this engine, put what was deleted; carrying it
 * would hand every device a copy of everything removed on any of them. The
 * rest is what operating systems and other sync tools leave in the folders they
 * touch, which is nobody's note.
 */
const ALWAYS_SKIPPED: ReadonlySet<string> = new Set([
    '.git',
    '.trash',
    '.stfolder',
    '.stversions',
    '.ds_store',
    'thumbs.db',
    'desktop.ini',
]);

/**
 * Whether a key may become a path in the vault.
 *
 * Keys come from the server as well as from the disk, and a server is not to
 * be trusted with where a file lands. A WebDAV href can decode to
 * `a/../.obsidian/plugins/x/main.js`, and an S3 key can be any string at all;
 * such a key starts with none of the prefixes the excluder knows, walks past
 * every one of them, and puts code in a plugin folder for Obsidian to run at
 * the next start. So a key passes only when every segment is an ordinary name.
 *
 * Deliberately narrow: what is refused is what can move a path somewhere else,
 * not what is merely unusual in a file name.
 */
export function isSafeKey(key: string): boolean {
    if (!key || key.startsWith('/')) return false;
    // A separator on Windows, and with it a second way to write `..`.
    if (key.includes('\\')) return false;
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is being looked for.
    if (/[\u0000-\u001f\u007f]/.test(key)) return false;

    const segments = key.split('/');
    // `C:` as the first segment is a drive, not a folder.
    if (/^[a-zA-Z]:$/.test(segments[0])) return false;
    return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/**
 * Who writes a carried settings file: this device its own outbox and history,
 * the other side every other device's. Settings sync writes only the files
 * named after this device, so the other copy of one is never a competing edit —
 * only an older download of it. Null for every other path.
 */
export function settingsOwner(opts: {
    pluginDir: string;
    localRoot: string;
    deviceId: string;
    carrySettings?: boolean;
}): (key: string) => 'local' | 'remote' | null {
    const pluginRel = relativeTo(opts.localRoot, opts.pluginDir);
    if (!opts.carrySettings || !pluginRel) return () => null;
    const folders: Array<[string, string]> = [
        [`${pluginRel}/sync/outbox/`, '.json'],
        [`${pluginRel}/sync/journal/`, '.jsonl'],
    ];

    return (key: string) => {
        for (const [folder, ext] of folders) {
            if (!key.startsWith(folder) || !key.endsWith(ext)) continue;
            const name = key.slice(folder.length, key.length - ext.length);
            if (!name || name.includes('/')) return null;
            return name === opts.deviceId ? 'local' : 'remote';
        }
        return null;
    };
}

// ── Helpers ──────────────────────────────────────────

/**
 * Remote keys in the spelling this device already uses, where only case differs.
 *
 * On a server that ignores case, `Notes/a.md` and `notes/a.md` are one file,
 * and Dropbox in particular may list a file under a folder spelled the way it
 * was first created rather than the way it is now. Compared as written, the
 * two spellings are two paths: a "remote file deleted" for one, a "new remote
 * file" for the other, and a deletion planned on the strength of a rename
 * nobody made. The local spelling wins, then the one the last run recorded.
 */
export function alignCase(
    remote: FileEntity[],
    local: FileEntity[],
    prev: PrevSyncRecord[]
): FileEntity[] {
    const known = new Map<string, string>();
    for (const record of prev) known.set(record.key.toLowerCase(), record.key);
    for (const entity of local) known.set(entity.key.toLowerCase(), entity.key);
    return remote.map((entity) => {
        const key = known.get(entity.key.toLowerCase());
        return key && key !== entity.key ? { ...entity, key } : entity;
    });
}

/**
 * Is this the same version of a file on the server as the one listed earlier?
 *
 * By etag when both sides have one, which every backend here reports in its
 * listing and in a `stat` alike. Without one, by size, with the server's clock
 * consulted only when both readings carry it: OneDrive's listing leaves that
 * time out, and a check that reads a missing time as a change would refuse the
 * same deletion on every run, for ever.
 */
function sameRemoteVersion(listed: FileEntity, now: FileEntity): boolean {
    if (listed.etag && now.etag) return listed.etag === now.etag;
    if (listed.size !== now.size) return false;
    if (!listed.mtimeSvr || !now.mtimeSvr) return true;
    return Math.abs(listed.mtimeSvr - now.mtimeSvr) <= MTIME_TOLERANCE_MS;
}

/**
 * Which side a tie goes to, by the client timestamps the plan already gathered.
 */
function pickNewer(item: SyncPlanItem): 'local' | 'remote' {
    const local = item.local?.mtimeCli ?? 0;
    const remote = item.remote?.mtimeCli ?? 0;
    return local >= remote ? 'local' : 'remote';
}

/**
 * Only Markdown and canvases are worth attempting a semantic merge on.
 *
 * The Markdown merger reasons about frontmatter and task lines, the canvas
 * one about node and edge ids; pointing either at a PDF would produce
 * something that looks like a merge and is not one. Leaving `.canvas` out
 * here made the canvas merger below unreachable.
 */
export function isMergeableKey(key: string): boolean {
    const lower = key.toLowerCase();
    return lower.endsWith('.md') || lower.endsWith('.canvas');
}

/** Whether a file's text is worth keeping: only what a merge could use. */
const keepsBase = (key: string, size: number): boolean =>
    isMergeableKey(key) && size <= MAX_BASE_BYTES;

/** Byte-for-byte equality. */
function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
    if (a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a);
    const y = new Uint8Array(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
}

/**
 * Decode bytes as UTF-8, or null when they are not text.
 *
 * `fatal` is the point: without it an image decodes to replacement characters
 * and the merger would happily "reconcile" two corrupted strings and write the
 * result back over a real file.
 */
function decodeText(buffer: ArrayBuffer): string | null {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
        return null;
    }
}

/**
 * What the files take up on the server after a run, from what the run already
 * knows — no second listing.
 *
 * A file the run carried out is as its record says: the size the server
 * reported for what was written, or gone when it was deleted. Every other
 * file on the plan is as the server listed it at the start — untouched, failed,
 * or outside the synced scope but still on the server. Sizes are the server's
 * own, so with encryption on they are the encrypted files.
 */
export function remoteBytesAfter(
    items: readonly SyncPlanItem[],
    settled: ReadonlyMap<string, PrevSyncRecord | null>
): number {
    let total = 0;
    for (const item of items) {
        if (settled.has(item.key)) total += settled.get(item.key)?.remote.size ?? 0;
        else total += item.remote?.size ?? 0;
    }
    return total;
}

function isPull(item: SyncPlanItem): boolean {
    return (
        item.decision === 'remote_is_created_then_pull' ||
        item.decision === 'remote_is_modified_then_pull' ||
        item.decision === 'conflict_created_then_keep_remote'
    );
}

/** Whether the file here is about to get another name. */
function renamesHere({ key, renamed }: SyncPlanItem): boolean {
    return renamed !== undefined && renamed.local !== key;
}

/** Puts a file on the server, or renames it there, and touches nothing here. */
function isSend(item: SyncPlanItem): boolean {
    if (renamesHere(item)) return false;
    return (
        item.decision === 'local_is_created_then_push' ||
        item.decision === 'local_is_modified_then_push' ||
        item.decision === 'local_is_renamed_then_move_remote'
    );
}

/** Replaces or removes the note as it is on this device. */
function writesHere(item: SyncPlanItem): boolean {
    return (
        renamesHere(item) ||
        isPull(item) ||
        item.decision === 'conflict_created_then_smart_merge' ||
        item.decision === 'remote_is_deleted_thus_also_delete_local'
    );
}

/** The name and nothing else. */
function isRename({ decision }: SyncPlanItem): boolean {
    return (
        decision === 'local_is_renamed_then_move_remote' ||
        decision === 'remote_is_renamed_then_move_local'
    );
}

function isDeletion(item: SyncPlanItem): boolean {
    return (
        item.decision === 'local_is_deleted_thus_also_delete_remote' ||
        item.decision === 'remote_is_deleted_thus_also_delete_local'
    );
}

function trimSlashes(s: string): string {
    return s.replace(/^\/+|\/+$/g, '');
}

function describe(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}
