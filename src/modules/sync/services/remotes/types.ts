import type { FileEntity } from '../../fileSyncTypes';

/**
 * What the engine needs from a storage backend, and nothing more.
 *
 * Deliberately narrow. The engine decides *what* to do in `syncPlan`, which is
 * pure; a remote only moves bytes. Keeping the interface this small is what lets
 * a second backend be added without reopening the code that decides whether to
 * delete a file.
 */

export type RemoteKind = 'webdav' | 's3' | 'dropbox' | 'onedrive';

export interface WebdavConfig {
    kind: 'webdav';
    /** Base URL of the WebDAV endpoint, e.g. `https://host/remote.php/dav/files/me`. */
    url: string;
    username: string;
    /**
     * Stored in `data.json` in plain text, like every other Obsidian plugin
     * credential — the app offers no keychain. Worth saying out loud in the
     * settings UI rather than leaving the user to assume otherwise.
     */
    password: string;
    /** Folder under `url` that holds this vault. */
    remoteDir: string;
}

export interface S3Config {
    kind: 's3';
    /** Service endpoint, e.g. `https://s3.eu-central-1.amazonaws.com`. */
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    /** Plain text in `data.json`, like every Obsidian plugin credential. */
    secretAccessKey: string;
    /** For temporary credentials. */
    sessionToken?: string;
    /** Folder inside the bucket. */
    prefix: string;
    /**
     * Address the bucket as `endpoint/bucket` rather than `bucket.endpoint`.
     *
     * Needed by nearly every S3-compatible server that is not AWS — MinIO,
     * Cloudflare R2 on a custom domain, a local test instance — because
     * virtual-host addressing requires wildcard DNS they do not have.
     */
    forcePathStyle: boolean;
}

/**
 * Shared by the OAuth-based providers.
 *
 * `clientId` is Zenith's own registration, or the user's when they supplied one
 * — see `appIds`. Publishing a client id is not the leak it looks like: PKCE is
 * built on the assumption that a native app's id is public, and the code it
 * yields is useless without a verifier that never leaves the device. What a
 * shared registration does cost is shared limits and shared fate, which is why
 * overriding it stays possible.
 */
export interface OAuthConfigBase {
    clientId: string;
    /** Folder holding this vault. Empty means the account's root. */
    folder: string;
}

export interface DropboxConfig extends OAuthConfigBase {
    kind: 'dropbox';
}

export interface OneDriveConfig extends OAuthConfigBase {
    kind: 'onedrive';
}

export type RemoteConfig = WebdavConfig | S3Config | DropboxConfig | OneDriveConfig;

export interface ConnectionResult {
    ok: boolean;
    /** Present when `ok` is false. Phrased for the user, not for a log. */
    error?: string;
}

/** What the caller saw at a path: that version, or nothing there at all. */
export type ExpectedVersion = { etag: string } | 'absent';

/** The server holds something else than was expected, and was left as it is. */
export class RemoteChangedError extends Error {
    constructor() {
        super('Changed on the server since the plan was made; left for the next run.');
    }
}

/**
 * The name a remote's previous-sync record is filed under, where that is not
 * simply its `id`.
 *
 * Encryption needs this: what tells one encrypted folder from another is its
 * salt, which is on the server and so is not known until the server was asked.
 */
export interface RemoteRecordName {
    /** What every such name starts with: enough to forget them all offline. */
    readonly prefix: string;
    /** Null while the folder is unclaimed: there is nothing to remember yet. */
    id(): Promise<string | null>;
}

export interface SyncRemote {
    readonly kind: RemoteKind;
    /**
     * Stable identifier for this remote, used to key the previous-sync record.
     *
     * Derived from the address rather than chosen by the user: pointing the same
     * device at a different server must start a fresh comparison, because a
     * previous-sync record from another server would describe files that never
     * existed here and licence deletions that make no sense.
     */
    readonly id: string;

    /** Absent where the record is filed under `id`. */
    readonly record?: RemoteRecordName;

    /**
     * The longest single name — one folder or file, not the whole path — the
     * server stores, in characters. Absent where there is no such limit worth
     * planning around (S3 keys are limited only as a whole).
     */
    readonly nameLimit?: number;

    /**
     * Paths that differ only in case are one path here. Dropbox and OneDrive
     * work that way, and Dropbox does not reliably report a folder in the
     * casing it was made with — see `alignCase`.
     */
    readonly caseInsensitive?: boolean;

    /**
     * Every write and removal that names an `expected` version is refused by the
     * server itself when something else is there. Absent where that depends on
     * whose server it is, and the engine has to look first.
     */
    readonly guardsWrites?: boolean;

    /**
     * Two files here with one etag hold the same bytes. Not so where an etag
     * numbers versions, or is made of a size and a time.
     */
    readonly etagIsHash?: boolean;

    /**
     * Whether this path can be stored here at all. Absent means always.
     *
     * Asked before planning rather than discovered on upload, because the
     * answer does not change between runs: a name that does not fit fails the
     * same way every time, and is better skipped and named than retried.
     */
    keyFits?(key: string): boolean;

    checkConnection(): Promise<ConnectionResult>;

    /**
     * Every file under the configured folder. Folders are not returned.
     *
     * A remote that has `changed` may answer from the list it read last, brought
     * up to date with what changed since. `fresh` asks the server for all of it.
     */
    list(fresh?: boolean): Promise<FileEntity[]>;

    /**
     * Whether anything changed on the server since the last `list`, this
     * device's own uploads included. True when there is no telling.
     *
     * With `wait`, the server holds the answer back until something does
     * change, for a minute or two at most. Absent where a server cannot say,
     * and the only way to know is to read the whole list.
     */
    changed?(wait: boolean): Promise<boolean>;

    /** What the server would give as `FileEntity#hash` for these bytes. */
    hashOf?(data: ArrayBuffer): Promise<string>;

    /**
     * One file as the server reports it now, or null when it is not there.
     *
     * Exists so the engine can re-read a single object after transferring it
     * without asking for the whole listing again. That sounds like a small
     * saving and is not: a run that pulls five hundred files would otherwise
     * fetch five hundred complete recursive listings, which is slow everywhere
     * and gets the device rate-limited on Dropbox before the run finishes.
     */
    stat(key: string): Promise<FileEntity | null>;

    readBinary(key: string): Promise<ArrayBuffer>;

    /**
     * A file as it was at a version seen before, on a server that keeps old
     * versions and lets one be asked for by its etag. Throws once it is gone.
     */
    readVersion?(key: string, etag: string): Promise<ArrayBuffer>;

    /**
     * Upload, creating any missing parent folders.
     *
     * Returns the entity as the server now reports it, so the caller can record
     * the server's own timestamp rather than guessing what it stored. It must be
     * the entity of THIS upload: another device's version, recorded as the one
     * we have, would never be fetched and would be overwritten by our next edit.
     *
     * With `expected`, throws `RemoteChangedError` when something else is there.
     */
    write(
        key: string,
        data: ArrayBuffer,
        mtimeCli: number,
        expected?: ExpectedVersion
    ): Promise<FileEntity>;

    /** Already gone is fine. `expected` as for `write`. */
    remove(key: string, expected?: ExpectedVersion): Promise<void>;

    /**
     * Give a file another path, contents and all, and answer with it as it is
     * there. Throws `RemoteChangedError` when it is not where it was, or when
     * something else is where it should go. Null when the server would not do
     * it, and it has to be done by hand; absent where it never can be.
     */
    move?(from: string, to: string): Promise<FileEntity | null>;
}
