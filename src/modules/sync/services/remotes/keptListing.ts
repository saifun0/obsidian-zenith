import type { FileEntity } from '../../fileSyncTypes';

/** One thing a server says has changed. Their order matters. */
export type ListingChange =
    | { kind: 'file'; key: string; file: FileEntity }
    /** Gone, along with everything that was beneath it. */
    | { kind: 'gone'; key: string }
    /** A folder stands here now: whatever file had this name is gone. */
    | { kind: 'folder'; key: string };

/** After this long the whole list is read again, whatever the changes said. */
const MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * A server's list of files, kept between runs and brought up to date with what
 * changed since.
 *
 * Reading the whole list on every run is what made runs expensive, and that is
 * why there were few of them. Asking for changes costs one short request.
 *
 * Held in memory only, for one server at a time: a start, a day, another
 * server or anything that went wrong begins again with the whole list. And a
 * list made of changes is never enough to delete a note here — see
 * `SyncEngine.plan`, which reads the whole one before it does.
 */
export class KeptListing {
    private files = new Map<string, FileEntity>();
    private owner = '';
    private at = 0;
    private mark: string | null = null;

    /** Where to ask for changes from; null when the whole list is needed. */
    cursorFor(remoteId: string, now = Date.now()): string | null {
        return this.owner === remoteId && now - this.at < MAX_AGE_MS ? this.mark : null;
    }

    /** Moves with every answer, so two readings tell whether anything was read. */
    get cursor(): string | null {
        return this.mark;
    }

    /** The whole list, as just read. */
    replace(remoteId: string, files: FileEntity[], cursor: string | null, now = Date.now()): void {
        this.owner = remoteId;
        this.at = now;
        this.mark = cursor;
        this.files = new Map(files.map((file) => [nameOf(file.key), file]));
    }

    /** What changed since `cursorFor`, and where to ask from next. */
    apply(changes: readonly ListingChange[], cursor: string): void {
        for (const change of changes) {
            const name = nameOf(change.key);
            if (change.kind === 'file') {
                this.files.set(name, change.file);
                continue;
            }
            this.files.delete(name);
            if (change.kind === 'folder') continue;
            // A deleted folder is one line, whatever was in it.
            const beneath = name === '' ? '' : `${name}/`;
            for (const key of [...this.files.keys()]) {
                if (key.startsWith(beneath)) this.files.delete(key);
            }
        }
        this.mark = cursor;
    }

    all(): FileEntity[] {
        return [...this.files.values()];
    }

    forget(): void {
        this.mark = null;
        this.files.clear();
    }
}

/** Servers that report changes ignore case, and spell a path as they please. */
const nameOf = (key: string): string => key.toLowerCase();
