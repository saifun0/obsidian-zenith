import { fnv1a } from '../../../../core/hash';
import type { FileEntity } from '../../fileSyncTypes';
import { KeptListing, type ListingChange } from './keptListing';
import { obsidianHttp, withRetry, type Http, type HttpResponse, type RetryOptions } from './http';
import { buildAuthUrl, exchangeCode, type PostForm } from './oauth';
import {
    OAuthSession,
    oauthRemoteIdSource,
    postForm,
    safeJson,
    type TokenStore,
} from './oauthSession';
import {
    RemoteChangedError,
    type ConnectionResult,
    type DropboxConfig,
    type ExpectedVersion,
    type SyncRemote,
} from './types';

/**
 * Dropbox backend.
 *
 * The best-behaved of the remotes here, for one specific reason: `client_modified`
 * on upload and in the listing. Dropbox is the only provider in this module that
 * stores and returns the time the USER edited a file rather than the time the
 * server received it — so "the same edit, made once and synced twice" is
 * recognisable, which neither WebDAV nor S3 can manage.
 *
 * It is also the strictest about how often it will hear from you. Every call
 * goes through `withRetry`, which waits out a 429 rather than reporting the file
 * as failed; without that a first sync of a real vault stops a few dozen files
 * in, with most of the vault still on one side.
 *
 * ── Authorization without a redirect ──
 *
 * No `redirect_uri` is sent, which makes Dropbox display the authorization code
 * for the user to paste back. That is one more step than a redirect, and it is
 * the only shape that works on a phone: `obsidian://` is not an https URL, and a
 * plugin cannot listen on a port on iOS or Android.
 */

const AUTH_URL = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const RPC = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';
const NOTIFY = 'https://notify.dropboxapi.com/2';

/** How long Dropbox holds a question about changes; it adds up to 90 s of its own. */
const WAIT_SECONDS = 60;

/** Dropbox hashes a file in blocks of this size, then hashes the hashes. */
const HASH_BLOCK = 4 * 1024 * 1024;

/**
 * Above this, upload in pieces.
 *
 * Dropbox's one-shot endpoint accepts up to 150 MB, so this sits well under what
 * it allows. The reason is memory rather than the API limit: a single request
 * holds the whole file, and Obsidian's mobile webview is not the place to hand
 * a hundred megabytes to the network stack in one go.
 */
export const SIMPLE_UPLOAD_LIMIT = 8 * 1024 * 1024;

/** Bytes per `append_v2` call. Dropbox asks for a multiple of 4 MB. */
export const UPLOAD_CHUNK = 8 * 1024 * 1024;

export interface DropboxDeps {
    /** Token-endpoint transport; form-encoded, separate from the data path. */
    post?: PostForm;
    http?: Http;
    retry?: Partial<RetryOptions>;
    /** The list as last read, for a remote built anew for every run. */
    listing?: KeptListing;
}

export class DropboxRemote implements SyncRemote {
    readonly kind = 'dropbox' as const;
    readonly caseInsensitive = true;
    readonly guardsWrites = true;
    /** Dropbox refuses a name longer than this. */
    readonly nameLimit = 255;
    readonly id: string;

    private readonly root: string;
    private readonly session: OAuthSession;
    private readonly http: Http;
    /** The transport with no retrying: a long wait that broke is just asked again. */
    private readonly once: Http;
    private readonly listing: KeptListing;

    constructor(config: DropboxConfig, store: TokenStore, deps: DropboxDeps = {}) {
        this.root = normalizeFolder(config.folder);
        this.id = `dropbox-${fnv1a(oauthRemoteIdSource(config.clientId, this.root, store.read()))}`;
        this.once = deps.http ?? obsidianHttp;
        this.http = withRetry(this.once, deps.retry);
        this.listing = deps.listing ?? new KeptListing();
        this.session = new OAuthSession(
            { tokenUrl: TOKEN_URL, clientId: config.clientId },
            store,
            deps.post ?? postForm
        );
    }

    // ── Authorization ────────────────────────────────

    /**
     * The page the user opens to approve access.
     *
     * `token_access_type=offline` is what makes Dropbox issue a refresh token.
     * Without it the connection works for four hours and then silently stops,
     * which is a maddening thing to debug.
     *
     * With a `redirectUri` Dropbox sends the user back to it; without one it
     * displays the code for them to copy. Both are wanted: the redirect is the
     * flow anyone should get, and the copy is what still works when the device
     * has nothing registered for the URL scheme.
     */
    static authorizeUrl(
        clientId: string,
        challenge: string,
        options: { redirectUri?: string; state?: string } = {}
    ): string {
        return buildAuthUrl({
            authUrl: AUTH_URL,
            clientId,
            challenge,
            redirectUri: options.redirectUri,
            state: options.state,
            extra: { token_access_type: 'offline' },
        });
    }

    /**
     * Trade the code for tokens.
     *
     * `redirectUri` has to be repeated here exactly as it was sent to the
     * authorization page, or not sent at all if it was not — Dropbox compares
     * the two and rejects the exchange when they differ.
     */
    static async completeAuthorization(
        params: { clientId: string; code: string; verifier: string; redirectUri?: string },
        post: PostForm = postForm,
        now = Date.now()
    ) {
        return exchangeCode(post, { tokenUrl: TOKEN_URL, ...params }, now);
    }

    async checkConnection(): Promise<ConnectionResult> {
        try {
            const res = await this.rpc('/users/get_current_account', null);
            if (res.status === 401) {
                // A permission the app was never granted and a token that has
                // stopped working arrive as the same status, and the fixes have
                // nothing in common: one is a checkbox in the Dropbox app
                // console followed by a fresh authorization, the other is just
                // the authorization. Telling someone to reconnect when the
                // scope is missing sends them round the loop forever.
                const missing = missingScope(res.text);
                return {
                    ok: false,
                    error: missing
                        ? `This Dropbox app is not allowed to ${describeScope(missing)}. Add "${missing}" to its permissions at dropbox.com/developers, submit the change, then disconnect and connect again — an existing authorization does not pick up new permissions.`
                        : 'Dropbox rejected the connection — authorize again.',
                };
            }
            if (res.status >= 400) {
                return { ok: false, error: describeDropboxError(res.text, res.status) };
            }
            return { ok: true };
        } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    // ── Listing ──────────────────────────────────────

    async list(fresh = false): Promise<FileEntity[]> {
        const since = fresh ? null : this.listing.cursorFor(this.id);
        if (since !== null) {
            const next = await this.rpc('/files/list_folder/continue', { cursor: since });
            // Refused, because Dropbox no longer knows this cursor or the folder
            // is gone: what is kept is worth nothing, and the whole list either
            // comes or says what is wrong.
            if (next.status < 400) {
                const { changes, cursor } = await this.readPages(next);
                this.listing.apply(changes, cursor ?? since);
                return this.listing.all();
            }
        }

        this.listing.forget();
        const first = await this.rpc('/files/list_folder', {
            path: this.root,
            recursive: true,
            limit: 2000,
        });
        // A folder that does not exist yet simply has nothing in it; the first
        // upload creates it.
        if (isNotFound(first.status, first.text)) return [];

        const { changes, cursor } = await this.readPages(first);
        const files = changes.flatMap((change) => (change.kind === 'file' ? [change.file] : []));
        this.listing.replace(this.id, files, cursor);
        return files;
    }

    /** Every page of an answer, from the one already here, and where it ended. */
    private async readPages(
        first: HttpResponse
    ): Promise<{ changes: ListingChange[]; cursor: string | null }> {
        const changes: ListingChange[] = [];
        for (let res = first; ; ) {
            if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
            const page = parseListing(safeJson(res.text));
            for (const entry of page.entries) {
                const key = this.stripRoot(entry.path);
                if (key === null || (key === '' && !('gone' in entry))) continue;
                if ('entity' in entry) changes.push({ kind: 'file', key, file: entry.entity(key) });
                else changes.push({ kind: entry.gone ? 'gone' : 'folder', key });
            }
            if (!page.hasMore || !page.cursor) return { changes, cursor: page.cursor ?? null };
            res = await this.rpc('/files/list_folder/continue', { cursor: page.cursor });
        }
    }

    async changed(wait: boolean): Promise<boolean> {
        const cursor = this.listing.cursorFor(this.id);
        if (cursor === null) return true;

        if (!wait) {
            const res = await this.rpc('/files/list_folder/continue', { cursor });
            if (res.status === 409) return true;
            if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
            const page = parseListing(safeJson(res.text));
            return page.entries.length > 0 || page.hasMore;
        }

        // The one call Dropbox wants without a token: the cursor is enough.
        const res = await this.once({
            url: `${NOTIFY}/files/list_folder/longpoll`,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cursor, timeout: WAIT_SECONDS }),
        });
        if (res.status === 409) return true;
        if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
        const answer = safeJson(res.text) as { changes?: unknown; backoff?: unknown } | null;
        // Asked to leave it alone for a while, which is for the caller to wait out.
        if (typeof answer?.backoff === 'number' && answer.changes !== true) {
            throw new Error(`Dropbox asked for a pause of ${answer.backoff} s.`);
        }
        return answer?.changes === true;
    }

    async hashOf(data: ArrayBuffer): Promise<string> {
        const digest = async (bytes: BufferSource) =>
            new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const blocks: Uint8Array[] = [];
        for (let at = 0; at < data.byteLength; at += HASH_BLOCK) {
            blocks.push(await digest(data.slice(at, at + HASH_BLOCK)));
        }
        const all = new Uint8Array(blocks.length * 32);
        blocks.forEach((block, i) => all.set(block, i * 32));
        return [...(await digest(all))].map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    async stat(key: string): Promise<FileEntity | null> {
        const res = await this.rpc('/files/get_metadata', { path: this.fullPath(key) });
        if (isNotFound(res.status, res.text)) return null;
        if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));

        const body = safeJson(res.text) as Record<string, unknown>;
        // A folder is not a file, and answering with one would have the caller
        // record a previous-sync entry for something it can never download.
        if (body['.tag'] === 'folder') return null;

        const meta = parseMetadata(body);
        if (!meta) return null;
        return {
            key,
            size: meta.size,
            mtimeCli: meta.clientModified,
            mtimeSvr: meta.serverModified,
            etag: meta.rev,
            ...known(meta),
        };
    }

    // ── Transfer ─────────────────────────────────────

    async readBinary(key: string): Promise<ArrayBuffer> {
        return this.download(this.fullPath(key));
    }

    /** The etag is Dropbox's own revision, and it keeps them for a month. */
    async readVersion(_key: string, etag: string): Promise<ArrayBuffer> {
        return this.download(`rev:${etag}`);
    }

    private async download(path: string): Promise<ArrayBuffer> {
        const res = await this.content('/files/download', { path });
        if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
        return res.arrayBuffer;
    }

    async write(
        key: string,
        data: ArrayBuffer,
        mtimeCli: number,
        expected?: ExpectedVersion
    ): Promise<FileEntity> {
        const commit = {
            path: this.fullPath(key),
            mode: writeMode(expected),
            // The whole reason Dropbox is the best remote here: the user's own
            // edit time survives the round trip.
            client_modified: dropboxTime(mtimeCli),
            autorename: false,
            mute: true,
        };

        const meta =
            data.byteLength > SIMPLE_UPLOAD_LIMIT
                ? await this.uploadSession(data, commit)
                : await this.uploadSimple(data, commit);

        return {
            key,
            size: meta?.size ?? data.byteLength,
            // Dropbox rounds `client_modified` to whole seconds, which the
            // engine's two-second tolerance already absorbs.
            mtimeCli: meta?.clientModified ?? floorToSecond(mtimeCli),
            mtimeSvr: meta?.serverModified ?? Date.now(),
            etag: meta?.rev,
            ...known(meta),
        };
    }

    async remove(key: string, expected?: ExpectedVersion): Promise<void> {
        const res = await this.rpc('/files/delete_v2', {
            path: this.fullPath(key),
            ...(expected && expected !== 'absent' ? { parent_rev: expected.etag } : {}),
        });
        // Already gone is the outcome we wanted.
        if (isNotFound(res.status, res.text)) return;
        if (isConflict(res.status, res.text)) throw new RemoteChangedError();
        if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
    }

    async move(from: string, to: string): Promise<FileEntity | null> {
        const res = await this.rpc('/files/move_v2', {
            from_path: this.fullPath(from),
            to_path: this.fullPath(to),
            autorename: false,
        });
        if (isNotFound(res.status, res.text) || isConflict(res.status, res.text)) {
            throw new RemoteChangedError();
        }
        // Refused for a reason of its own, such as a folder shared by others.
        if (res.status === 409) return null;
        if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
        const meta = parseMetadata((safeJson(res.text) as { metadata?: unknown }).metadata);
        if (!meta) return this.stat(to);
        return {
            key: to,
            size: meta.size,
            mtimeCli: meta.clientModified,
            mtimeSvr: meta.serverModified,
            etag: meta.rev,
            ...known(meta),
        };
    }

    // ── Uploading ────────────────────────────────────

    private async uploadSimple(data: ArrayBuffer, commit: Record<string, unknown>) {
        const res = await this.content('/files/upload', commit, data);
        if (isConflict(res.status, res.text)) throw new RemoteChangedError();
        if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
        return parseMetadata(safeJson(res.text));
    }

    /**
     * Upload in pieces.
     *
     * The session is opened empty and every byte arrives through `append_v2`,
     * rather than sending the first chunk with `start` and the last with
     * `finish`. Two extra round trips, on a file already large enough to need
     * this — in exchange for one loop that treats every chunk alike. The
     * off-by-one that shape avoids is one that corrupts an upload rather than
     * failing it, which is the worst way for this to be wrong.
     */
    private async uploadSession(data: ArrayBuffer, commit: Record<string, unknown>) {
        const start = await this.content('/files/upload_session/start', { close: false });
        if (start.status >= 400) throw new Error(describeDropboxError(start.text, start.status));

        const sessionId = (safeJson(start.text) as Record<string, unknown>).session_id;
        if (typeof sessionId !== 'string') {
            throw new Error('Dropbox did not open an upload session.');
        }

        for (let offset = 0; offset < data.byteLength; offset += UPLOAD_CHUNK) {
            const end = Math.min(offset + UPLOAD_CHUNK, data.byteLength);
            const res = await this.content(
                '/files/upload_session/append_v2',
                { cursor: { session_id: sessionId, offset }, close: false },
                data.slice(offset, end)
            );
            if (res.status >= 400) throw new Error(describeDropboxError(res.text, res.status));
        }

        const finish = await this.content('/files/upload_session/finish', {
            cursor: { session_id: sessionId, offset: data.byteLength },
            commit,
        });
        if (isConflict(finish.status, finish.text)) throw new RemoteChangedError();
        if (finish.status >= 400) throw new Error(describeDropboxError(finish.text, finish.status));
        return parseMetadata(safeJson(finish.text));
    }

    // ── Internals ────────────────────────────────────

    private async rpc(path: string, body: unknown) {
        return this.http({
            url: `${RPC}${path}`,
            method: 'POST',
            headers: {
                Authorization: `Bearer ${await this.session.accessToken()}`,
                ...(body === null ? {} : { 'Content-Type': 'application/json' }),
            },
            // Dropbox rejects an empty-bodied RPC unless the body is literally
            // `null`, and rejects `null` with a JSON content type. Hence the
            // dance above.
            body: body === null ? 'null' : JSON.stringify(body),
        });
    }

    /**
     * A content-endpoint call: the arguments ride in a header so the body can be
     * the file itself.
     */
    private async content(path: string, arg: unknown, body?: ArrayBuffer) {
        return this.http({
            url: `${CONTENT}${path}`,
            method: 'POST',
            headers: {
                Authorization: `Bearer ${await this.session.accessToken()}`,
                'Content-Type': 'application/octet-stream',
                'Dropbox-API-Arg': asciiJson(arg),
            },
            body: body ?? new ArrayBuffer(0),
        });
    }

    /** `""` for the root, `/folder/key` otherwise — Dropbox's own convention. */
    private fullPath(key: string): string {
        return `${this.root}/${key}`.replace(/\/+/g, '/');
    }

    private stripRoot(path: string): string | null {
        const clean = path.replace(/^\/+/, '');
        const root = this.root.replace(/^\/+/, '');
        if (!root) return clean;
        // Dropbox path comparison is case-insensitive, and it echoes back the
        // casing the folder was created with — which may not be what the user
        // typed into settings.
        const lower = clean.toLowerCase();
        const rootLower = root.toLowerCase();
        if (lower === rootLower) return '';
        return lower.startsWith(`${rootLower}/`) ? clean.slice(root.length + 1) : null;
    }
}

// ── Response reading ─────────────────────────────────

/** A file; or a path with a folder there now, or with nothing left there at all. */
type ListedEntry =
    | { path: string; entity: (key: string) => FileEntity }
    | { path: string; gone: boolean };

export interface DropboxListing {
    entries: ListedEntry[];
    cursor?: string;
    hasMore: boolean;
}

export interface DropboxMetadata {
    path: string;
    size: number;
    clientModified: number;
    serverModified: number;
    rev?: string;
    hash?: string;
    id?: string;
}

/**
 * Read `list_folder` output.
 *
 * Folders and deletions come as entries of their own kind. The engine works in
 * files, so they never reach it — treating a folder as a file would have the
 * plan try to download it — but a kept listing has to hear of both.
 */
export function parseListing(raw: unknown): DropboxListing {
    const body = (raw ?? {}) as Record<string, unknown>;
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    const entries: ListedEntry[] = [];

    for (const item of rawEntries) {
        if (!item || typeof item !== 'object') continue;
        const tag = (item as Record<string, unknown>)['.tag'];
        const meta = parseMetadata(item);
        if (!meta) continue;
        if (tag === 'folder' || tag === 'deleted') {
            entries.push({ path: meta.path, gone: tag === 'deleted' });
        }
        if (tag !== 'file') continue;

        entries.push({
            path: meta.path,
            entity: (key) => ({
                key,
                size: meta.size,
                mtimeCli: meta.clientModified,
                mtimeSvr: meta.serverModified,
                etag: meta.rev,
                ...known(meta),
            }),
        });
    }

    return {
        entries,
        cursor: typeof body.cursor === 'string' ? body.cursor : undefined,
        hasMore: body.has_more === true,
    };
}

export function parseMetadata(raw: unknown): DropboxMetadata | null {
    if (!raw || typeof raw !== 'object') return null;
    const item = raw as Record<string, unknown>;

    // `path_display` keeps the casing the user sees; `path_lower` is the one
    // Dropbox matches on. The display form is what gets turned into a vault
    // path, so a note called `Design.md` does not come back as `design.md`.
    const path =
        (typeof item.path_display === 'string' && item.path_display) ||
        (typeof item.path_lower === 'string' && item.path_lower) ||
        '';
    if (!path) return null;

    const client = typeof item.client_modified === 'string' ? Date.parse(item.client_modified) : NaN;
    const server = typeof item.server_modified === 'string' ? Date.parse(item.server_modified) : NaN;

    return {
        path,
        size: typeof item.size === 'number' ? item.size : 0,
        clientModified: Number.isFinite(client) ? client : Number.isFinite(server) ? server : 0,
        serverModified: Number.isFinite(server) ? server : 0,
        rev: typeof item.rev === 'string' ? item.rev : undefined,
        ...(typeof item.content_hash === 'string' ? { hash: item.content_hash } : {}),
        ...(typeof item.id === 'string' ? { id: item.id } : {}),
    };
}

/** What Dropbox knows a file by besides its path, where it said. */
function known(meta: DropboxMetadata | null): Pick<FileEntity, 'hash' | 'id'> {
    return {
        ...(meta?.hash ? { hash: meta.hash } : {}),
        ...(meta?.id ? { id: meta.id } : {}),
    };
}

/**
 * The scope a 401 was complaining about, when it named one.
 *
 * A scoped Dropbox app answers `missing_scope` with the exact permission it
 * wanted, which is the difference between an error someone can act on and one
 * they can only guess at.
 */
export function missingScope(body: string): string | null {
    const parsed = safeJson(body) as Record<string, unknown>;
    const error = (parsed.error ?? {}) as Record<string, unknown>;
    if (error['.tag'] !== 'missing_scope') return null;
    return typeof error.required_scope === 'string' ? error.required_scope : null;
}

/** Plain words for a scope name, so the message says what was refused. */
export function describeScope(scope: string): string {
    switch (scope) {
        case 'account_info.read':
            return 'check who it is signed in as';
        case 'files.metadata.read':
            return 'see what is in the folder';
        case 'files.content.read':
            return 'download files';
        case 'files.content.write':
            return 'upload or delete files';
        default:
            return `use "${scope}"`;
    }
}

/**
 * Dropbox reports a missing path as a 409 whose body names it.
 *
 * The status alone will not do — 409 is also how a genuine conflict arrives —
 * and telling the two apart is what separates "already deleted, nothing to do"
 * from an error the user needs to see.
 */
export function isNotFound(status: number, body: string): boolean {
    return status === 409 && String(body).includes('not_found');
}

/**
 * Another version of the file is there. A FOLDER of that name is a conflict to
 * Dropbox too, and stays an error: waiting for the next run does not help it.
 */
function isConflict(status: number, body: string): boolean {
    return status === 409 && String(body).includes('conflict/file');
}

/** Both forms let an upload of the very same bytes through, which suits us. */
function writeMode(expected: ExpectedVersion | undefined) {
    if (!expected) return 'overwrite';
    return expected === 'absent' ? 'add' : { '.tag': 'update', update: expected.etag };
}

/** Dropbox wants whole seconds and rejects milliseconds outright. */
export function dropboxTime(ms: number): string {
    return `${new Date(floorToSecond(ms)).toISOString().slice(0, 19)}Z`;
}

function floorToSecond(ms: number): number {
    return Math.floor(ms / 1000) * 1000;
}

/**
 * JSON for the `Dropbox-API-Arg` header, with non-ASCII escaped.
 *
 * HTTP headers are Latin-1, so a path containing anything else — a Cyrillic
 * filename, an accent, an emoji — throws when the header is set. Dropbox
 * documents `\uXXXX` escaping for exactly this.
 */
export function asciiJson(value: unknown): string {
    return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (ch) => {
        const code = ch.charCodeAt(0).toString(16).padStart(4, '0');
        return `\\u${code}`;
    });
}

/**
 * Turn a Dropbox error body into something worth showing.
 *
 * `error_summary` is Dropbox's own dotted code — `path/not_found/` or
 * `path/conflict/file/` — which names the actual problem where a bare status
 * does not.
 */
export function describeDropboxError(body: string, status: number): string {
    const parsed = safeJson(body) as Record<string, unknown>;
    if (typeof parsed.error_summary === 'string' && parsed.error_summary) {
        return parsed.error_summary;
    }
    if (typeof parsed.error_description === 'string' && parsed.error_description) {
        return parsed.error_description;
    }
    return `Dropbox answered ${status}.`;
}

function normalizeFolder(folder: string): string {
    const trimmed = (folder ?? '').replace(/^\/+|\/+$/g, '');
    // Dropbox's root is the empty string, NOT "/" — sending "/" is an error.
    return trimmed ? `/${trimmed}` : '';
}
