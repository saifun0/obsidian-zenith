import { fnv1a } from '../../../../core/hash';
import type { FileEntity } from '../../fileSyncTypes';
import {
    parseDeviceCodeStart,
    readPoll,
    type DeviceCodeStart,
    type PostForm,
    type PollOutcome,
    type TokenSet,
} from './oauth';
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
    type ExpectedVersion,
    type OneDriveConfig,
    type SyncRemote,
} from './types';
import { obsidianHttp, withRetry, type Http, type HttpDeps } from './http';
import { walkFolders } from './walkFolders';

/**
 * OneDrive, over Microsoft Graph.
 *
 * ── The device authorization grant ──
 *
 * Microsoft implements the device grant, which is the cleanest answer to a
 * problem every OAuth provider poses here: there is nowhere for a redirect to
 * land. `obsidian://` is not an https URL, and no plugin can listen on a port on
 * iOS or Android. With the device grant there is no redirect at all — the plugin
 * shows a short code, the user types it into a browser on any device, and the
 * plugin polls until it is approved. It works identically on a phone and a
 * desktop, which none of the redirect-based flows manage.
 */

const DEVICE_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/devicecode';
const TOKEN_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';
const GRAPH = 'https://graph.microsoft.com/v1.0';

/**
 * `offline_access` is what makes Microsoft issue a refresh token.
 *
 * Without it the connection dies in an hour with no explanation, which is a
 * miserable thing to diagnose. `Files.ReadWrite` covers the user's own drive
 * without asking for the tenant-wide `.All` variant, which needs an
 * administrator to approve it.
 */
const SCOPES = ['Files.ReadWrite', 'offline_access'];

/** Graph's ceiling for a one-shot upload. Past it, an upload session. */
const SIMPLE_UPLOAD_LIMIT = 4 * 1024 * 1024;

/**
 * Upload chunk size: 5 MiB, which is a whole multiple of the 320 KiB Graph
 * insists every chunk but the last is a multiple of.
 */
export const CHUNK_SIZE = 5 * 1024 * 1024;

export class OneDriveRemote implements SyncRemote {
    readonly kind = 'onedrive' as const;
    readonly guardsWrites = true;
    readonly caseInsensitive = true;
    /** OneDrive refuses a name longer than this. */
    readonly nameLimit = 255;
    readonly id: string;

    private readonly root: string;
    private readonly session: OAuthSession;
    /**
     * Retried on 429 and 5xx. Graph throttles a busy drive with 429 and a
     * `Retry-After`, and a run of a few hundred files meets that often enough
     * that failing each throttled file would make large syncs unreliable.
     */
    private readonly http: Http;

    constructor(
        config: OneDriveConfig,
        store: TokenStore,
        post: PostForm = postForm,
        deps: HttpDeps = {}
    ) {
        this.http = withRetry(deps.http ?? obsidianHttp, deps.retry);
        this.root = (config.folder ?? '').replace(/^\/+|\/+$/g, '');
        this.id = `onedrive-${fnv1a(oauthRemoteIdSource(config.clientId, this.root, store.read()))}`;
        this.session = new OAuthSession(
            { tokenUrl: TOKEN_URL, clientId: config.clientId },
            store,
            post
        );
    }

    // ── Authorization ────────────────────────────────

    /** Ask Microsoft for a code the user can type in somewhere else. */
    static async startDeviceAuth(
        clientId: string,
        post: PostForm = postForm,
        now = Date.now()
    ): Promise<DeviceCodeStart | { error: string }> {
        const res = await post(DEVICE_URL, { client_id: clientId, scope: SCOPES.join(' ') });
        const start = parseDeviceCodeStart(res.json, now);
        if (start) return start;

        const body = (res.json ?? {}) as Record<string, unknown>;
        return {
            error:
                typeof body.error_description === 'string'
                    ? body.error_description
                    : `Microsoft answered ${res.status}.`,
        };
    }

    /** One poll of the device grant. The caller owns the waiting. */
    static async pollDeviceAuth(
        clientId: string,
        deviceCode: string,
        post: PostForm = postForm,
        now = Date.now()
    ): Promise<PollOutcome> {
        const res = await post(TOKEN_URL, {
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            client_id: clientId,
            device_code: deviceCode,
        });
        return readPoll(res.status, res.json, now);
    }

    /**
     * Fresh tokens with the drive they open recorded on them.
     *
     * Microsoft's token reply names no account without the `openid` scope, and
     * the drive is what the sync actually depends on anyway: its id is stable
     * and belongs to one account. `Files.ReadWrite` is enough to ask for it.
     * Without it the connection is refused rather than stored — tokens with no
     * account would let a later sign-in to another account reuse this one's
     * sync history.
     */
    static async withDriveId(
        tokens: TokenSet,
        deps: HttpDeps = {}
    ): Promise<{ ok: true; tokens: TokenSet } | { ok: false; error: string }> {
        try {
            const http = withRetry(deps.http ?? obsidianHttp, deps.retry);
            const res = await http({
                url: `${GRAPH}/me/drive?$select=id`,
                method: 'GET',
                headers: { Authorization: `Bearer ${tokens.accessToken}` },
            });
            if (res.status >= 400) return { ok: false, error: describeGraphError(res.text, res.status) };

            const body = safeJson(res.text) as Record<string, unknown> | null;
            const id = typeof body?.id === 'string' ? body.id : '';
            if (!id) return { ok: false, error: 'Microsoft did not say which drive this is.' };
            return { ok: true, tokens: { ...tokens, accountId: id } };
        } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    async checkConnection(): Promise<ConnectionResult> {
        try {
            const res = await this.graph('GET', '/me/drive');
            if (res.status === 401) {
                return { ok: false, error: 'Microsoft rejected the connection — authorize again.' };
            }
            if (res.status >= 400) {
                return { ok: false, error: describeGraphError(res.text, res.status) };
            }
            return { ok: true };
        } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    // ── Listing ──────────────────────────────────────

    /**
     * Walk the tree folder by folder.
     *
     * Graph offers a `delta` feed that would be cheaper, but it is stateful —
     * it hands back a token describing what changed since last time, which is a
     * second, parallel notion of "what changed" alongside the previous-sync
     * record the engine already keeps. Two of those disagreeing is exactly the
     * class of bug that deletes files, so this asks for the plain truth instead.
     */
    async list(): Promise<FileEntity[]> {
        // Folders a few at a time; the pages of one folder in order, because
        // each `nextLink` only exists once the page before it has arrived.
        return walkFolders<FileEntity>('', async (dir) => {
            const files: FileEntity[] = [];
            const folders: string[] = [];
            let url = `${GRAPH}${this.childrenPath(dir)}?$top=200&$select=name,size,file,folder,fileSystemInfo,lastModifiedDateTime,eTag`;
            for (;;) {
                const res = await this.graphUrl('GET', url);
                // A folder that is not there yet simply has nothing in it.
                if (res.status === 404) break;
                if (res.status >= 400) throw new Error(describeGraphError(res.text, res.status));

                const page = parseChildren(safeJson(res.text));
                for (const child of page.items) {
                    const key = dir ? `${dir}/${child.name}` : child.name;
                    if (child.isFolder) folders.push(key);
                    else files.push({ ...child.entity, key });
                }

                if (!page.nextLink) break;
                url = page.nextLink;
            }
            return { files, folders };
        });
    }

    /**
     * One item by path.
     *
     * `$select` is not used here on purpose: the default projection already
     * carries everything `parseItem` reads, and a select list that drifts out of
     * step with the parser fails by returning zeroes rather than by erroring.
     */
    async stat(key: string): Promise<FileEntity | null> {
        const res = await this.graph('GET', this.itemPath(key));
        if (res.status === 404) return null;
        if (res.status >= 400) throw new Error(describeGraphError(res.text, res.status));

        const body = safeJson(res.text) as Record<string, unknown>;
        // A folder answers this call perfectly happily. Saying "no file here"
        // is more use to the caller than a size of zero.
        if (body.folder !== undefined) return null;

        const item = parseItem(body);
        return item ? { key, ...item } : null;
    }

    // ── Transfer ─────────────────────────────────────

    async readBinary(key: string): Promise<ArrayBuffer> {
        const res = await this.graph('GET', `${this.itemPath(key)}/content`);
        if (res.status >= 400) throw new Error(describeGraphError(res.text, res.status));
        return res.arrayBuffer;
    }

    async write(
        key: string,
        data: ArrayBuffer,
        mtimeCli: number,
        expected?: ExpectedVersion
    ): Promise<FileEntity> {
        const stored =
            data.byteLength > SIMPLE_UPLOAD_LIMIT
                ? await this.uploadSession(key, data, mtimeCli, expected)
                : await this.uploadSimple(key, data, mtimeCli, expected);

        return {
            key,
            size: stored?.size ?? data.byteLength,
            mtimeCli: stored?.mtimeCli ?? mtimeCli,
            mtimeSvr: stored?.mtimeSvr ?? Date.now(),
            etag: stored?.etag,
        };
    }

    async remove(key: string, expected?: ExpectedVersion): Promise<void> {
        const res = await this.graph('DELETE', this.itemPath(key), undefined, ifMatch(expected));
        // Already gone is the outcome we wanted.
        if (res.status === 404) return;
        if (isConflict(res.status, res.text)) throw new RemoteChangedError();
        if (res.status >= 400) throw new Error(describeGraphError(res.text, res.status));
    }

    // ── Uploading ────────────────────────────────────

    private async uploadSimple(
        key: string,
        data: ArrayBuffer,
        mtimeCli: number,
        expected?: ExpectedVersion
    ) {
        const onlyNew = expected === 'absent' ? '?@microsoft.graph.conflictBehavior=fail' : '';
        const res = await this.graph('PUT', `${this.itemPath(key)}/content${onlyNew}`, data, {
            'Content-Type': 'application/octet-stream',
            ...ifMatch(expected),
        });
        if (isConflict(res.status, res.text)) throw new RemoteChangedError();
        if (res.status >= 400) throw new Error(describeGraphError(res.text, res.status));

        // A one-shot upload cannot carry `fileSystemInfo`, so the edit time is
        // stamped afterwards. It is not fatal if this fails — the previous-sync
        // record compares each side against its own past — so a rejection here
        // does not abort the file that just uploaded successfully.
        //
        // The stamp is itself a change to the item, and gives it a new eTag.
        // What the PATCH answers is therefore what the server now holds; the
        // PUT's answer is out of date the moment the stamp lands, and keeping
        // it made every uploaded file look changed remotely at the next run.
        //
        // Only our own upload is stamped. If another device replaced it in
        // between, the PUT's answer stands, and the next run sees the change.
        const uploaded = parseItem(safeJson(res.text));
        return (await this.stampMtime(key, mtimeCli, uploaded?.etag)) ?? uploaded;
    }

    /**
     * Chunked upload, for anything over Graph's four-megabyte limit.
     *
     * The session URL is pre-authorized, so the chunks deliberately carry no
     * Authorization header — Graph rejects the request if one is present.
     */
    private async uploadSession(
        key: string,
        data: ArrayBuffer,
        mtimeCli: number,
        expected?: ExpectedVersion
    ) {
        const create = await this.graph(
            'POST',
            `${this.itemPath(key)}/createUploadSession`,
            {
                item: {
                    '@microsoft.graph.conflictBehavior': expected === 'absent' ? 'fail' : 'replace',
                    // Here the edit time CAN travel with the upload itself.
                    fileSystemInfo: { lastModifiedDateTime: new Date(mtimeCli).toISOString() },
                },
            },
            ifMatch(expected)
        );
        if (isConflict(create.status, create.text)) throw new RemoteChangedError();
        if (create.status >= 400) throw new Error(describeGraphError(create.text, create.status));

        const uploadUrl = (safeJson(create.text) as Record<string, unknown>).uploadUrl;
        if (typeof uploadUrl !== 'string') {
            throw new Error('Microsoft did not return an upload session.');
        }

        let last: ReturnType<typeof parseItem> = null;
        for (const range of chunkRanges(data.byteLength, CHUNK_SIZE)) {
            const res = await this.http({
                url: uploadUrl,
                method: 'PUT',
                headers: {
                    'Content-Length': String(range.end - range.start + 1),
                    'Content-Range': `bytes ${range.start}-${range.end}/${data.byteLength}`,
                },
                body: data.slice(range.start, range.end + 1),
            });
            // 202 means "chunk accepted, send the next"; 200/201 comes with the
            // finished item on the last one.
            if (isConflict(res.status, res.text)) throw new RemoteChangedError();
            if (res.status >= 400) throw new Error(describeGraphError(res.text, res.status));
            if (res.status < 300) last = parseItem(safeJson(res.text));
        }
        return last;
    }

    /** Set the item's edit time; the item as it stands afterwards, or null. */
    private async stampMtime(
        key: string,
        mtimeCli: number,
        etag: string | undefined
    ): Promise<GraphItem | null> {
        try {
            const res = await this.graph(
                'PATCH',
                this.itemPath(key),
                { fileSystemInfo: { lastModifiedDateTime: new Date(mtimeCli).toISOString() } },
                etag ? ifMatch({ etag }) : {}
            );
            return res.status < 300 ? parseItem(safeJson(res.text)) : null;
        } catch {
            // See the note at the call site: losing the stamp costs fidelity,
            // not correctness.
            return null;
        }
    }

    // ── Request plumbing ─────────────────────────────

    /** A Graph call by path, relative to the service root. */
    private graph(
        method: string,
        path: string,
        body?: unknown,
        headers: Record<string, string> = {}
    ) {
        return this.graphUrl(method, `${GRAPH}${path}`, body, headers);
    }

    /**
     * A Graph call by absolute URL.
     *
     * Needed as well as `graph` because `@odata.nextLink` comes back fully
     * formed, complete with a skip token that must be sent back verbatim —
     * taking it apart to rebuild it would be a way to corrupt it.
     */
    private async graphUrl(
        method: string,
        url: string,
        body?: unknown,
        headers: Record<string, string> = {}
    ) {
        const isBinary = body instanceof ArrayBuffer;
        // The status is read rather than thrown on: 404 is an ordinary answer
        // here, and Graph's error body names the real problem.
        return this.http({
            url,
            method,
            headers: {
                Authorization: `Bearer ${await this.session.accessToken()}`,
                ...(body !== undefined && !isBinary ? { 'Content-Type': 'application/json' } : {}),
                ...headers,
            },
            body: body === undefined ? undefined : isBinary ? body : JSON.stringify(body),
        });
    }

    /** `/me/drive/root/children` at the top, the addressed form below it. */
    private childrenPath(dir: string): string {
        const full = [this.root, dir].filter(Boolean).join('/');
        return full ? `/me/drive/root:/${encodeGraphPath(full)}:/children` : '/me/drive/root/children';
    }

    private itemPath(key: string): string {
        const full = [this.root, key].filter(Boolean).join('/');
        return `/me/drive/root:/${encodeGraphPath(full)}:`;
    }
}

/** Graph's etags are sent back exactly as they came, quotes included. */
function ifMatch(expected: ExpectedVersion | undefined): Record<string, string> {
    return expected && expected !== 'absent' ? { 'If-Match': expected.etag } : {};
}

/** 412: not the version we named. 409 with this code: the name is taken. */
function isConflict(status: number, body: string): boolean {
    return status === 412 || (status === 409 && String(body).includes('nameAlreadyExists'));
}

// ── Response reading ─────────────────────────────────

export interface GraphChild {
    name: string;
    isFolder: boolean;
    entity: Omit<FileEntity, 'key'> & { key: string };
}

export interface GraphPage {
    items: GraphChild[];
    nextLink?: string;
}

export function parseChildren(raw: unknown): GraphPage {
    const body = (raw ?? {}) as Record<string, unknown>;
    const value = Array.isArray(body.value) ? body.value : [];
    const items: GraphChild[] = [];

    for (const entry of value) {
        if (!entry || typeof entry !== 'object') continue;
        const item = entry as Record<string, unknown>;
        const name = typeof item.name === 'string' ? item.name : '';
        if (!name) continue;

        const isFolder = !!item.folder;
        const parsed = parseItem(item);
        items.push({
            name,
            isFolder,
            entity: {
                key: name,
                size: parsed?.size ?? 0,
                mtimeCli: parsed?.mtimeCli ?? 0,
                mtimeSvr: parsed?.mtimeSvr ?? 0,
                etag: parsed?.etag,
            },
        });
    }

    const next = body['@odata.nextLink'];
    return { items, nextLink: typeof next === 'string' ? next : undefined };
}

export interface GraphItem {
    size: number;
    /** From `fileSystemInfo`, which is the client's own edit time. */
    mtimeCli: number;
    /** `lastModifiedDateTime` on the item — when the service stored it. */
    mtimeSvr: number;
    etag?: string;
}

export function parseItem(raw: unknown): GraphItem | null {
    if (!raw || typeof raw !== 'object') return null;
    const item = raw as Record<string, unknown>;

    const fsInfo = (item.fileSystemInfo ?? {}) as Record<string, unknown>;
    const cli =
        typeof fsInfo.lastModifiedDateTime === 'string' ? Date.parse(fsInfo.lastModifiedDateTime) : NaN;
    const svr =
        typeof item.lastModifiedDateTime === 'string' ? Date.parse(item.lastModifiedDateTime) : NaN;

    const serverTime = Number.isFinite(svr) ? svr : 0;
    return {
        size: typeof item.size === 'number' ? item.size : 0,
        // `fileSystemInfo` is the whole reason to ask for it: it carries the
        // time the file was written on the device that uploaded it. Falling back
        // to the service's own time is honest when it is missing.
        mtimeCli: Number.isFinite(cli) ? cli : serverTime,
        mtimeSvr: serverTime,
        etag: typeof item.eTag === 'string' ? item.eTag : undefined,
    };
}

/**
 * Encode a path for Graph's `root:/…:` addressing.
 *
 * Segment by segment, keeping the separators. `#` and `?` in a filename would
 * otherwise be read as a fragment or a query and silently address the wrong
 * item — which for a DELETE is not a silent problem for long.
 */
export function encodeGraphPath(path: string): string {
    return path
        .split('/')
        .filter(Boolean)
        .map((segment) => encodeURIComponent(segment))
        .join('/');
}

/** Byte ranges for a chunked upload, inclusive on both ends as Graph wants. */
export function chunkRanges(total: number, chunkSize: number): Array<{ start: number; end: number }> {
    const out: Array<{ start: number; end: number }> = [];
    if (total <= 0) return out;
    for (let start = 0; start < total; start += chunkSize) {
        out.push({ start, end: Math.min(start + chunkSize, total) - 1 });
    }
    return out;
}

/** Graph nests the useful part inside `error.message`. */
export function describeGraphError(body: string, status: number): string {
    const parsed = safeJson(body) as Record<string, unknown>;
    const error = (parsed.error ?? {}) as Record<string, unknown>;
    if (typeof error.message === 'string' && error.message) return error.message;
    if (typeof parsed.error_description === 'string' && parsed.error_description) {
        return parsed.error_description;
    }
    return `Microsoft answered ${status}.`;
}
