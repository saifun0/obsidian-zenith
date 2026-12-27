import type { PrevSide } from '../fileSyncTypes';

/**
 * The text of every note as this device and the server last agreed on it.
 *
 * `PrevSyncStore` remembers that they agreed; this remembers on what. It is
 * what lets a merge tell an addition from a deletion, see `noteMerge`.
 *
 * Kept in IndexedDB: it is this device's own, must not travel with the vault,
 * and is a copy of every note. The system may clear it whenever it likes, and
 * nothing breaks — a merge without it is the careful one there always was.
 * For the same reason no failure here is ever allowed to fail a sync.
 */
export interface BaseStore {
    /** The text, if it is the one `side` describes and not an older or a newer one. */
    get(remoteId: string, key: string, side: PrevSide): Promise<string | null>;
    put(remoteId: string, key: string, side: PrevSide, text: string): Promise<void>;
    /** Which texts are kept, by path, and what file each was. */
    known(remoteId: string): Promise<Map<string, string>>;
    remove(remoteId: string, keys: readonly string[]): Promise<void>;
    /** Forget every text for servers whose name begins this way; for all, with none. */
    clear(prefix?: string): Promise<void>;
}

/** Nobody writes a megabyte by hand, and a merge of one is not worth keeping it for. */
export const MAX_BASE_BYTES = 1024 * 1024;

/** Which version of a file a text is: the same two numbers the sync record holds. */
export const stampOf = (side: PrevSide): string => `${side.size}-${side.mtime}`;

/** Two tables under the same keys, so listing what is kept does not read it all. */
const TEXTS = 'texts';
const STAMPS = 'stamps';

export class IndexedBaseStore implements BaseStore {
    private opening: Promise<IDBDatabase> | null = null;

    /** `name` is this vault's on this device: every vault shares one origin. */
    constructor(private readonly name: string) {}

    get(remoteId: string, key: string, side: PrevSide): Promise<string | null> {
        return this.attempt(null, 'readonly', async (texts, stamps) => {
            const [stamp, text] = await Promise.all([
                done<unknown>(stamps.get([remoteId, key])),
                done<unknown>(texts.get([remoteId, key])),
            ]);
            return stamp === stampOf(side) && typeof text === 'string' ? text : null;
        });
    }

    put(remoteId: string, key: string, side: PrevSide, text: string): Promise<void> {
        return this.attempt(undefined, 'readwrite', (texts, stamps) => {
            texts.put(text, [remoteId, key]);
            stamps.put(stampOf(side), [remoteId, key]);
        });
    }

    known(remoteId: string): Promise<Map<string, string>> {
        return this.attempt(new Map<string, string>(), 'readonly', async (_texts, stamps) => {
            const range = IDBKeyRange.bound([remoteId], [remoteId, []]);
            const [keys, values] = await Promise.all([
                done(stamps.getAllKeys(range)),
                done<unknown[]>(stamps.getAll(range)),
            ]);
            return new Map(keys.map((key, i) => [(key as string[])[1], String(values[i])]));
        });
    }

    remove(remoteId: string, keys: readonly string[]): Promise<void> {
        return this.attempt(undefined, 'readwrite', (texts, stamps) => {
            for (const key of keys) {
                texts.delete([remoteId, key]);
                stamps.delete([remoteId, key]);
            }
        });
    }

    clear(prefix = ''): Promise<void> {
        return this.attempt(undefined, 'readwrite', (texts, stamps) => {
            const range = IDBKeyRange.bound([prefix], [`${prefix}\uffff`, []]);
            texts.delete(range);
            stamps.delete(range);
        });
    }

    /** Let go of the database; the next question opens it again. */
    close(): void {
        const opening = this.opening;
        this.opening = null;
        void opening?.then((db) => db.close()).catch(() => undefined);
    }

    /** One transaction over both tables; `otherwise` when anything at all goes wrong. */
    private async attempt<T>(
        otherwise: T,
        mode: IDBTransactionMode,
        work: (texts: IDBObjectStore, stamps: IDBObjectStore) => T | Promise<T>
    ): Promise<T> {
        try {
            const db = await (this.opening ??= this.open());
            const tx = db.transaction([TEXTS, STAMPS], mode);
            const finished = new Promise<void>((resolve, reject) => {
                tx.oncomplete = () => resolve();
                tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('aborted'));
            });
            const [result] = await Promise.all([
                work(tx.objectStore(TEXTS), tx.objectStore(STAMPS)),
                finished,
            ]);
            return result;
        } catch {
            // A connection the system closed is not worth holding on to.
            this.close();
            return otherwise;
        }
    }

    private open(): Promise<IDBDatabase> {
        return new Promise((resolve, reject) => {
            const request = window.indexedDB.open(this.name, 1);
            request.onupgradeneeded = () => {
                request.result.createObjectStore(TEXTS);
                request.result.createObjectStore(STAMPS);
            };
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = db.onclose = () => this.close();
                resolve(db);
            };
            request.onerror = () => reject(request.error ?? new Error('not opened'));
            request.onblocked = () => reject(new Error('blocked'));
        });
    }
}

const done = <T>(request: IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('failed'));
    });
