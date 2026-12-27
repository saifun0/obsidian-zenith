import type { FileEntity, PrevSyncRecord, Rename } from '../fileSyncTypes';
import { sameLocal, sameRemote } from './syncPlan';

/**
 * Tell a renamed file from one deleted and another made.
 *
 * Both look the same in a listing: a path is gone, and another has appeared.
 * Taken for a deletion and a new file, a rename still arrives — but if the note
 * was edited on another device in the meantime, the edit beats the deletion,
 * the old name comes back with it, and there are two notes, one of them
 * without the edit.
 *
 * A pair is only ever made on proof. A wrong one would put one file's contents
 * under another's name and call it settled; no pair costs an upload.
 */

/** What the engine can find out for this file, which knows neither disk nor server. */
export interface RenameClues {
    /** What Obsidian says a file here was called when it was last synced. */
    originOf?: (key: string, known: (key: string) => boolean) => string | null;
    /** Whether the file here holds what the record speaks of. Reads it. */
    sameHere: (record: PrevSyncRecord, key: string) => Promise<boolean>;
    /** The same of a file on the server. Downloads it. */
    sameThere: (record: PrevSyncRecord, key: string) => Promise<boolean>;
    /** Whether files can be renamed on this device. */
    movesHere: boolean;
    /** Whether the server renames a file by itself, without a new upload. */
    movesThere: boolean;
    /** Two files with one etag hold the same bytes; see `SyncRemote.etagIsHash`. */
    etagIsHash: boolean;
    /** Paths that are not for pairing: out of scope, or with a writer of their own. */
    leaveAlone: (key: string) => boolean;
    maxFileSize: number;
    mtimeToleranceMs: number;
}

/** Downloads made for proof in one plan. Whatever is over goes the ordinary way. */
const MAX_LOOKS = 10;

export async function findRenames(
    local: readonly FileEntity[],
    remote: readonly FileEntity[],
    prev: readonly PrevSyncRecord[],
    clues: RenameClues
): Promise<Rename[]> {
    const records = new Map(prev.map((record) => [record.key, record]));
    const fresh = ({ key }: FileEntity) => !records.has(key) && !clues.leaveAlone(key);
    const newHere = local.filter(fresh);
    const newThere = remote.filter(fresh);
    if (newHere.length === 0 && newThere.length === 0) return [];

    const here = new Map(local.map((file) => [file.key, file]));
    const there = new Map(remote.map((file) => [file.key, file]));
    const known = prev.filter(({ key }) => !clues.leaveAlone(key));

    const wentHere = await renamedHere(known, newHere, here, there, records, clues);
    const wentThere = await renamedThere(known, newThere, here, there, wentHere, clues);

    const lower = (files: readonly FileEntity[]) => new Set(files.map((f) => f.key.toLowerCase()));
    const takenHere = lower(local);
    const takenThere = lower(remote);

    const renames: Rename[] = [];
    for (const record of known) {
        const from = record.key;
        const found = wentThere.get(from);
        const at = { local: wentHere.get(from) ?? from, remote: found?.key ?? from };
        const mine = here.get(at.local);
        const theirs = there.get(at.remote);
        if (!mine || !theirs || (at.local === from && at.remote === from)) continue;
        if (clues.maxFileSize > 0 && Math.max(mine.size, theirs.size) > clues.maxFileSize) continue;

        // Renamed on both sides, and differently: the name that reached the
        // server first is the one every other device already has.
        const to = at.remote === from ? at.local : at.remote;
        // Differing in case alone counts as taken: whether that is one file or
        // two depends on whose disk it is.
        if (at.local !== to && (!clues.movesHere || takenHere.has(to.toLowerCase()))) continue;
        if (at.remote !== to) {
            if (takenThere.has(to.toLowerCase())) continue;
            // Uploaded under the new name and removed under the old, it is the
            // same work, and nothing on the server waits to be carried along.
            const edited = !sameRemote(theirs, record.remote, clues.mtimeToleranceMs);
            if (!clues.movesThere && !edited) continue;
        }
        renames.push({ from, to, ...at, ...(found?.untouched ? { untouched: true } : {}) });
    }
    return renames;
}

/** Record key → what that file is called here now. */
async function renamedHere(
    known: readonly PrevSyncRecord[],
    newHere: readonly FileEntity[],
    here: ReadonlyMap<string, FileEntity>,
    there: ReadonlyMap<string, FileEntity>,
    records: ReadonlyMap<string, PrevSyncRecord>,
    clues: RenameClues
): Promise<Map<string, string>> {
    const went = new Map<string, string>();
    const claimed = new Set<string>();
    for (const { key } of newHere) {
        const origin = clues.originOf?.(key, (path) => records.has(path));
        if (!origin || here.has(origin) || went.has(origin)) continue;
        went.set(origin, key);
        claimed.add(key);
    }

    // Renamed while Obsidian was closed, or before it was last started. A
    // rename keeps the time to the millisecond, but so does a copy of an
    // archive's contents, so the file is read as well.
    const lost = known.filter(({ key }) => !here.has(key) && !went.has(key));
    const byStamp = groupBy(lost, ({ local }) => `${local.size}-${Math.round(local.mtime)}`);
    const candidates = groupBy(
        newHere.filter(({ key }) => !claimed.has(key)),
        ({ size, mtimeCli }) => `${size}-${Math.round(mtimeCli)}`
    );
    for (const [stamp, [record, ...others]] of byStamp) {
        const [file, ...more] = candidates.get(stamp) ?? [];
        if (!file || others.length > 0 || more.length > 0) continue;
        const theirs = there.get(record.key);
        const waits = theirs && !sameRemote(theirs, record.remote, clues.mtimeToleranceMs);
        if (theirs && !waits && !clues.movesThere) continue;
        if (await clues.sameHere(record, file.key)) went.set(record.key, file.key);
    }
    return went;
}

/** Record key → what that file is called on the server now. */
async function renamedThere(
    known: readonly PrevSyncRecord[],
    newThere: readonly FileEntity[],
    here: ReadonlyMap<string, FileEntity>,
    there: ReadonlyMap<string, FileEntity>,
    wentHere: ReadonlyMap<string, string>,
    clues: RenameClues
): Promise<Map<string, { key: string; untouched: boolean }>> {
    const went = new Map<string, { key: string; untouched: boolean }>();
    const lost = known.filter(({ key }) => !there.has(key));
    if (lost.length === 0 || newThere.length === 0) return went;

    const markOf = (side: { hash?: string; etag?: string }) =>
        side.hash ?? (clues.etagIsHash ? side.etag : undefined);
    const free = new Set(newThere);
    const settle = (record: PrevSyncRecord, file: FileEntity, untouched: boolean) => {
        went.set(record.key, { key: file.key, untouched });
        free.delete(file);
    };

    // The server's own word for it: the same file, whatever it holds by now.
    const byId = new Map(newThere.flatMap((file) => (file.id ? [[file.id, file] as const] : [])));
    for (const record of lost) {
        const file = record.remote.id ? byId.get(record.remote.id) : undefined;
        if (!file || !free.has(file)) continue;
        const mark = markOf(record.remote);
        settle(record, file, mark !== undefined && mark === markOf(file));
    }

    // The same contents, where only one file is gone with them and only one has
    // come: another device uploaded it anew under its new name.
    const left = () => lost.filter(({ key }) => !went.has(key));
    const goneWith = groupBy(left(), ({ remote }) => markOf(remote));
    const cameWith = groupBy([...free], markOf);
    for (const [mark, records] of goneWith) {
        const files = cameWith.get(mark) ?? [];
        if (records.length === 1 && files.length === 1) settle(records[0], files[0], true);
    }

    // No such word from the server. It matters only for a note edited here,
    // which would otherwise come back under its old name, so only for that is
    // anything downloaded.
    let looks = 0;
    for (const record of left()) {
        const mine = here.get(wentHere.get(record.key) ?? record.key);
        if (!mine || sameLocal(mine, record.local, clues.mtimeToleranceMs)) continue;
        for (const file of [...free]) {
            if (file.size !== record.remote.size) continue;
            // Both have one, and they were not the same above.
            if (markOf(file) && markOf(record.remote)) continue;
            if (++looks > MAX_LOOKS) return went;
            if (!(await clues.sameThere(record, file.key))) continue;
            settle(record, file, true);
            break;
        }
    }
    return went;
}

/** By a name, leaving out what has none. */
function groupBy<T>(
    items: readonly T[],
    nameOf: (item: T) => string | undefined
): Map<string, T[]> {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const name = nameOf(item);
        if (name === undefined) continue;
        const group = groups.get(name);
        if (group) group.push(item);
        else groups.set(name, [item]);
    }
    return groups;
}

/** A file or a folder that got another path, as Obsidian told of it. */
export interface PathChange {
    from: string;
    to: string;
}

/**
 * What a path was called before, back to the first name that is `known`.
 *
 * Through every rename in between: a note is often called three things before
 * anything is synced, and only the first of them is on the record.
 */
export function originOf(
    path: string,
    changes: readonly PathChange[],
    known: (path: string) => boolean
): string | null {
    let at = path;
    for (let i = changes.length - 1; i >= 0; i--) {
        const { from, to } = changes[i];
        if (at === to) at = from;
        else if (at.startsWith(`${to}/`)) at = from + at.slice(to.length);
        else continue;
        if (known(at)) return at;
    }
    return null;
}
