import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import {
    asciiJson,
    describeDropboxError,
    describeScope,
    DropboxRemote,
    dropboxTime,
    missingScope,
    parseListing,
    parseMetadata,
    SIMPLE_UPLOAD_LIMIT,
    UPLOAD_CHUNK,
} from '../src/modules/sync/services/remotes/dropboxRemote';
import { fnv1a } from '../src/core/hash';
import type { Http } from '../src/modules/sync/services/remotes/http';
import type { TokenStore } from '../src/modules/sync/services/remotes/oauthSession';
import { RemoteChangedError } from '../src/modules/sync/services/remotes/types';

const file = (over: Record<string, unknown> = {}) => ({
    '.tag': 'file',
    name: 'day.md',
    path_lower: '/vault/day.md',
    path_display: '/Vault/Day.md',
    size: 42,
    client_modified: '2026-08-22T10:00:00Z',
    server_modified: '2026-08-22T10:00:05Z',
    rev: '0159abc',
    ...over,
});

describe('parseMetadata', () => {
    it('reads size, both timestamps and the revision', () => {
        expect(parseMetadata(file())).toEqual({
            path: '/Vault/Day.md',
            size: 42,
            clientModified: Date.parse('2026-08-22T10:00:00Z'),
            serverModified: Date.parse('2026-08-22T10:00:05Z'),
            rev: '0159abc',
        });
    });

    it('prefers the display path, which keeps the user casing', () => {
        // `path_lower` is what Dropbox matches on, but turning it into a vault
        // path would rename `Design.md` to `design.md` on the way down.
        expect(parseMetadata(file()).path).toBe('/Vault/Day.md');
        expect(parseMetadata(file({ path_display: undefined })).path).toBe('/vault/day.md');
    });

    it('falls back to the server time when there is no client time', () => {
        expect(parseMetadata(file({ client_modified: undefined })).clientModified).toBe(
            Date.parse('2026-08-22T10:00:05Z')
        );
    });

    it('is null without a path', () => {
        expect(parseMetadata({ '.tag': 'file', size: 1 })).toBeNull();
        expect(parseMetadata(null)).toBeNull();
    });
});

describe('parseListing', () => {
    it('reads the files in a page', () => {
        const listing = parseListing({ entries: [file(), file({ path_display: '/Vault/b.md' })] });
        expect(listing.entries).toHaveLength(2);
        const [first] = listing.entries;
        expect('entity' in first && first.entity('day.md')).toMatchObject({ key: 'day.md', size: 42 });
    });

    it('tells folders and deletions from files', () => {
        // The engine works in files; treating a folder as one would have the
        // plan try to download it. A kept listing has to hear of both.
        const listing = parseListing({
            entries: [
                file(),
                { '.tag': 'folder', path_display: '/Vault/sub' },
                { '.tag': 'deleted', path_display: '/Vault/gone.md' },
            ],
        });
        expect(listing.entries.map((e) => ('entity' in e ? 'file' : e.gone))).toEqual([
            'file',
            false,
            true,
        ]);
    });

    it('reports the cursor when there is more to fetch', () => {
        // Not following it would show the first page only, and every key past it
        // would read as "deleted remotely".
        expect(parseListing({ entries: [], cursor: 'CUR', has_more: true })).toMatchObject({
            cursor: 'CUR',
            hasMore: true,
        });
    });

    it('does not continue when the listing is complete', () => {
        expect(parseListing({ entries: [], cursor: 'CUR', has_more: false }).hasMore).toBe(false);
    });

    it('survives a body that is not what was expected', () => {
        expect(parseListing(null).entries).toEqual([]);
        expect(parseListing({ entries: 'nope' }).entries).toEqual([]);
        expect(parseListing({ entries: [null, 'x', 5] }).entries).toEqual([]);
    });

    it('carries the client time through to the entity', () => {
        // This is the property that makes Dropbox the best remote here: the
        // user's own edit time survives, so the same edit synced twice is
        // recognisable rather than a conflict.
        const [entry] = parseListing({ entries: [file()] }).entries;
        if (!('entity' in entry)) throw new Error('not a file');
        const entity = entry.entity('day.md');
        expect(entity.mtimeCli).toBe(Date.parse('2026-08-22T10:00:00Z'));
        expect(entity.mtimeSvr).toBe(Date.parse('2026-08-22T10:00:05Z'));
        expect(entity.mtimeCli).not.toBe(entity.mtimeSvr);
    });
});

describe('dropboxTime', () => {
    it('emits whole seconds, which is all Dropbox accepts', () => {
        // Milliseconds are rejected outright.
        expect(dropboxTime(Date.parse('2026-08-22T10:00:00.789Z'))).toBe('2026-08-22T10:00:00Z');
    });

    it('round-trips through Date.parse', () => {
        const ms = Date.parse('2026-08-22T10:00:00Z');
        expect(Date.parse(dropboxTime(ms))).toBe(ms);
    });
});

describe('asciiJson', () => {
    it('leaves plain ASCII alone', () => {
        expect(asciiJson({ path: '/vault/day.md' })).toBe('{"path":"/vault/day.md"}');
    });

    it('escapes anything a Latin-1 header cannot carry', () => {
        // Setting a header to a string with a Cyrillic character in it throws,
        // so a note called заметка.md would fail to sync at all.
        const encoded = asciiJson({ path: '/vault/заметка.md' });
        expect(encoded).not.toMatch(/[^\x00-\x7f]/);
        expect(encoded).toContain('\\u0437');
        expect(JSON.parse(encoded).path).toBe('/vault/заметка.md');
    });

    it('survives an emoji in a filename', () => {
        const encoded = asciiJson({ path: '/vault/🎉.md' });
        expect(encoded).not.toMatch(/[^\x00-\x7f]/);
        expect(JSON.parse(encoded).path).toBe('/vault/🎉.md');
    });
});

describe('describeDropboxError', () => {
    it('prefers the dotted summary, which names the real problem', () => {
        expect(
            describeDropboxError('{"error_summary":"path/not_found/..","error":{}}', 409)
        ).toBe('path/not_found/..');
    });

    it('falls back to the description, then to the status', () => {
        expect(describeDropboxError('{"error_description":"bad token"}', 401)).toBe('bad token');
        expect(describeDropboxError('', 500)).toBe('Dropbox answered 500.');
        expect(describeDropboxError('<html>oops</html>', 502)).toBe('Dropbox answered 502.');
    });
});

// ── The client itself ────────────────────────────────
// Reachable now that the transport is injected. Everything below this line was
// beyond reach while the class called `requestUrl` directly — which is most of
// what it actually does.

interface Recorded {
    url: string;
    method: string;
    /** The `Dropbox-API-Arg` header, parsed. Content endpoints only. */
    arg?: unknown;
    /** The request body, parsed. RPC endpoints only. */
    json?: unknown;
    bodyLength: number;
}

function fakeHttp(answers: Array<{ status: number; body?: unknown; text?: string }>) {
    const sent: Recorded[] = [];
    let call = 0;

    const http: Http = async (req) => {
        const arg = req.headers?.['Dropbox-API-Arg'];
        sent.push({
            url: req.url,
            method: req.method,
            arg: typeof arg === 'string' ? JSON.parse(arg) : undefined,
            json: typeof req.body === 'string' ? JSON.parse(req.body) : undefined,
            bodyLength:
                req.body instanceof ArrayBuffer ? req.body.byteLength : (req.body?.length ?? 0),
        });

        const answer = answers[Math.min(call++, answers.length - 1)];
        return {
            status: answer.status,
            headers: {},
            text: answer.text ?? JSON.stringify(answer.body ?? {}),
            arrayBuffer: new ArrayBuffer(0),
        };
    };

    return {
        sent,
        http,
        get calls() {
            return call;
        },
    };
}

const TOKENS: TokenStore = {
    read: () => ({ accessToken: 'tok', refreshToken: 'ref', expiresAt: Date.now() + 3_600_000 }),
    write: () => {},
    clear: () => {},
};

function remoteWith(fake: ReturnType<typeof fakeHttp>, folder = 'vault') {
    return new DropboxRemote({ kind: 'dropbox', clientId: 'app', folder }, TOKENS, {
        http: fake.http,
        // No real waiting: the backoff itself is covered in httpRetry.test.ts.
        retry: { sleep: async () => {}, random: () => 1 },
    });
}

const FILE = {
    '.tag': 'file',
    path_display: '/vault/notes/a.md',
    size: 42,
    client_modified: '2026-01-02T03:04:05Z',
    server_modified: '2026-01-02T03:04:09Z',
    rev: '0123',
};

const NOT_FOUND = { status: 409, text: '{"error_summary":"path/not_found/.."}' };

describe('DropboxRemote.stat', () => {
    it('asks for one file rather than for the whole tree', async () => {
        const fake = fakeHttp([{ status: 200, body: FILE }]);
        const entity = await remoteWith(fake).stat('notes/a.md');

        expect(fake.sent[0].url).toContain('/files/get_metadata');
        expect(fake.calls).toBe(1);
        expect(entity).toEqual({
            key: 'notes/a.md',
            size: 42,
            mtimeCli: Date.parse('2026-01-02T03:04:05Z'),
            mtimeSvr: Date.parse('2026-01-02T03:04:09Z'),
            etag: '0123',
        });
    });

    it('is null for a path that is not there', async () => {
        expect(await remoteWith(fakeHttp([NOT_FOUND])).stat('gone.md')).toBeNull();
    });

    it('is null for a folder, which is not a file however happily it answers', async () => {
        const fake = fakeHttp([
            { status: 200, body: { '.tag': 'folder', path_display: '/vault/x' } },
        ]);
        expect(await remoteWith(fake).stat('x')).toBeNull();
    });

    it('reports a real error rather than swallowing it as absence', async () => {
        const fake = fakeHttp([{ status: 409, text: '{"error_summary":"path/conflict/file/.."}' }]);
        await expect(remoteWith(fake).stat('x.md')).rejects.toThrow(/conflict/);
    });
});

describe('DropboxRemote uploads', () => {
    it('sends a small file in one request', async () => {
        const fake = fakeHttp([{ status: 200, body: { ...FILE, size: 5 } }]);
        await remoteWith(fake).write('notes/a.md', new ArrayBuffer(5), 1_700_000_000_500);

        expect(fake.calls).toBe(1);
        expect(fake.sent[0].url).toContain('/files/upload');
        expect(fake.sent[0].arg).toMatchObject({
            path: '/vault/notes/a.md',
            mode: 'overwrite',
            // Whole seconds: Dropbox rejects milliseconds outright.
            client_modified: '2023-11-14T22:13:20Z',
        });
    });

    it('opens a session for a large one, and walks every byte through it', async () => {
        const fake = fakeHttp([
            { status: 200, body: { session_id: 'sess-1' } },
            { status: 200, body: {} },
            { status: 200, body: {} },
            { status: 200, body: { ...FILE, size: SIMPLE_UPLOAD_LIMIT + 1 } },
        ]);

        await remoteWith(fake).write('big.bin', new ArrayBuffer(SIMPLE_UPLOAD_LIMIT + 1), 1000);

        expect(fake.sent.map((s) => s.url.replace('https://content.dropboxapi.com/2', ''))).toEqual([
            '/files/upload_session/start',
            '/files/upload_session/append_v2',
            '/files/upload_session/append_v2',
            '/files/upload_session/finish',
        ]);

        // The offsets have to walk the file exactly. A gap here corrupts the
        // upload rather than failing it, which is the worst way to be wrong.
        expect(fake.sent[1].arg).toMatchObject({ cursor: { session_id: 'sess-1', offset: 0 } });
        expect(fake.sent[1].bodyLength).toBe(UPLOAD_CHUNK);
        expect(fake.sent[2].arg).toMatchObject({
            cursor: { session_id: 'sess-1', offset: UPLOAD_CHUNK },
        });
        expect(fake.sent[2].bodyLength).toBe(1);
        expect(fake.sent[3].arg).toMatchObject({
            cursor: { offset: SIMPLE_UPLOAD_LIMIT + 1 },
            commit: { path: '/vault/big.bin' },
        });
    });

    it('gives up clearly when the session never opens', async () => {
        const fake = fakeHttp([{ status: 200, body: { no_session: true } }]);
        await expect(
            remoteWith(fake).write('big.bin', new ArrayBuffer(SIMPLE_UPLOAD_LIMIT + 1), 1000)
        ).rejects.toThrow(/did not open an upload session/);
    });
});

describe('DropboxRemote and the rate limiter', () => {
    it('waits out a 429 instead of reporting the file as failed', async () => {
        // Four parallel transfers into a real vault hit this within the first
        // few dozen files, so a client without it never finishes a first sync.
        const fake = fakeHttp([
            { status: 429, text: '{"error_summary":"too_many_requests/.."}' },
            { status: 200, body: { ...FILE, size: 5 } },
        ]);

        const stored = await remoteWith(fake).write('notes/a.md', new ArrayBuffer(5), 1000);
        expect(fake.calls).toBe(2);
        expect(stored.key).toBe('notes/a.md');
    });

    it('waits one out during a listing too', async () => {
        const fake = fakeHttp([
            { status: 503 },
            { status: 200, body: { entries: [FILE], has_more: false } },
        ]);

        expect((await remoteWith(fake).list()).map((e) => e.key)).toEqual(['notes/a.md']);
    });
});

describe('DropboxRemote listing', () => {
    it('is empty for a folder that does not exist yet', async () => {
        expect(await remoteWith(fakeHttp([NOT_FOUND])).list()).toEqual([]);
    });

    it('follows the cursor to the end', async () => {
        const fake = fakeHttp([
            { status: 200, body: { entries: [FILE], has_more: true, cursor: 'c1' } },
            {
                status: 200,
                body: {
                    entries: [{ ...FILE, path_display: '/vault/notes/b.md' }],
                    has_more: false,
                },
            },
        ]);

        expect((await remoteWith(fake).list()).map((e) => e.key)).toEqual([
            'notes/a.md',
            'notes/b.md',
        ]);
        expect(fake.sent[1].url).toContain('/files/list_folder/continue');
        expect(fake.sent[1].json).toEqual({ cursor: 'c1' });
    });

    it('addresses the account root as the empty string, never as a slash', async () => {
        // Sending "/" is an error against Dropbox, and an easy one to write.
        const fake = fakeHttp([{ status: 200, body: { entries: [], has_more: false } }]);
        await remoteWith(fake, '').list();

        expect(fake.sent[0].json).toMatchObject({ path: '', recursive: true });
    });
});

describe('DropboxRemote.remove', () => {
    it('treats an already-missing file as done', async () => {
        await expect(remoteWith(fakeHttp([NOT_FOUND])).remove('gone.md')).resolves.toBeUndefined();
    });

    it('reports anything else', async () => {
        const fake = fakeHttp([{ status: 403, text: '{"error_summary":"insufficient_space/.."}' }]);
        await expect(remoteWith(fake).remove('a.md')).rejects.toThrow(/insufficient_space/);
    });
});

describe('a Dropbox app that was not given a permission', () => {
    const MISSING = JSON.stringify({
        error_summary: 'missing_scope/.',
        error: { '.tag': 'missing_scope', required_scope: 'account_info.read' },
    });

    it('names the scope, and what adding it would allow', async () => {
        // A missing permission and a dead token both arrive as a 401, and the
        // fixes have nothing in common. "Authorize again" against a missing
        // scope sends someone round the same loop indefinitely.
        const fake = fakeHttp([{ status: 401, text: MISSING }]);
        const result = await remoteWith(fake).checkConnection();

        expect(result.ok).toBe(false);
        expect(result.error).toContain('account_info.read');
        expect(result.error).toContain('check who it is signed in as');
        expect(result.error).toMatch(/disconnect and connect again/);
    });

    it('still says "authorize again" when the token is simply dead', async () => {
        const fake = fakeHttp([{ status: 401, text: '{"error_summary":"invalid_access_token/"}' }]);
        const result = await remoteWith(fake).checkConnection();

        expect(result.error).toBe('Dropbox rejected the connection — authorize again.');
    });

    it('reads the scope out of the body, and nothing out of anything else', () => {
        expect(missingScope(MISSING)).toBe('account_info.read');
        expect(missingScope('{"error":{".tag":"invalid_access_token"}}')).toBeNull();
        expect(missingScope('not json at all')).toBeNull();
    });

    it('has plain words for every scope the plugin asks for', () => {
        for (const scope of [
            'account_info.read',
            'files.metadata.read',
            'files.content.read',
            'files.content.write',
        ]) {
            // Never the raw scope name echoed back: the point of the sentence is
            // to say what was refused, not to repeat the identifier.
            expect(describeScope(scope)).not.toContain(scope);
        }
        expect(describeScope('sharing.write')).toContain('sharing.write');
    });
});

describe('DropboxRemote.move', () => {
    it('renames in place, and keeps what the file is known by', async () => {
        const fake = fakeHttp([
            {
                status: 200,
                body: {
                    metadata: file({
                        path_display: '/vault/New/b.md',
                        rev: 'r2',
                        id: 'id:1',
                        content_hash: 'h',
                    }),
                },
            },
        ]);
        const moved = await remoteWith(fake).move('a.md', 'New/b.md');
        expect(fake.sent[0].url).toBe('https://api.dropboxapi.com/2/files/move_v2');
        expect(fake.sent[0].json).toEqual({
            from_path: '/vault/a.md',
            to_path: '/vault/New/b.md',
            autorename: false,
        });
        expect(moved).toMatchObject({ key: 'New/b.md', etag: 'r2', id: 'id:1', hash: 'h' });
    });

    it('tells a file that moved on from a rename Dropbox will not do', async () => {
        const answer = (error_summary: string) => ({ status: 409, body: { error_summary } });
        const fake = fakeHttp([
            answer('from_lookup/not_found/..'),
            answer('to/conflict/file/..'),
            answer('cant_move_shared_folder/..'),
            { status: 400, text: 'no' },
        ]);
        const remote = remoteWith(fake);
        await expect(remote.move('a.md', 'b.md')).rejects.toThrow(RemoteChangedError);
        await expect(remote.move('a.md', 'b.md')).rejects.toThrow(RemoteChangedError);
        expect(await remote.move('a.md', 'b.md')).toBeNull();
        await expect(remote.move('a.md', 'b.md')).rejects.toThrow();
    });
});

describe('DropboxRemote, asking only for what changed', () => {
    const at = (path: string, over: Record<string, unknown> = {}) =>
        file({ path_display: path, path_lower: path.toLowerCase(), ...over });
    const page = (entries: unknown[], cursor: string, has_more = false) => ({
        status: 200,
        body: { entries, cursor, has_more },
    });
    const keys = async (remote: DropboxRemote, fresh = false) =>
        (await remote.list(fresh)).map((f) => f.key).sort();

    it('reads the whole list once, then only the changes', async () => {
        const fake = fakeHttp([
            page([at('/vault/a.md'), at('/vault/Sub/b.md'), at('/vault/Sub/c.md')], 'C1'),
            page(
                [
                    at('/vault/a.md', { rev: 'new' }),
                    { '.tag': 'deleted', path_display: '/vault/sub' },
                    at('/vault/Sub/d.md'),
                ],
                'C2'
            ),
            page([], 'C3'),
        ]);
        const remote = remoteWith(fake);
        expect(await keys(remote)).toEqual(['Sub/b.md', 'Sub/c.md', 'a.md']);
        const second = await remote.list();
        // A deleted folder takes what was in it; what came after it stays.
        expect(second.map((f) => f.key).sort()).toEqual(['Sub/d.md', 'a.md']);
        expect(second.find((f) => f.key === 'a.md')?.etag).toBe('new');
        expect(await keys(remote)).toEqual(['Sub/d.md', 'a.md']);
        expect(fake.sent.map((r) => (r.json as { cursor?: string }).cursor)).toEqual([
            undefined,
            'C1',
            'C2',
        ]);
    });

    it('takes a file for gone when a folder stands in its place', async () => {
        const fake = fakeHttp([
            page([at('/vault/plan')], 'C1'),
            page([{ '.tag': 'folder', path_display: '/vault/plan' }, at('/vault/plan/a.md')], 'C2'),
        ]);
        const remote = remoteWith(fake);
        await remote.list();
        expect(await keys(remote)).toEqual(['plan/a.md']);
    });

    it('starts over when asked to, and when Dropbox lost the thread', async () => {
        const fake = fakeHttp([
            page([at('/vault/a.md')], 'C1'),
            page([at('/vault/b.md')], 'C2'),
            { status: 409, body: { error_summary: 'reset/', error: { '.tag': 'reset' } } },
            page([at('/vault/c.md')], 'C3'),
        ]);
        const remote = remoteWith(fake);
        expect(await keys(remote)).toEqual(['a.md']);
        expect(await keys(remote, true)).toEqual(['b.md']);
        expect(await keys(remote)).toEqual(['c.md']);
        expect(fake.sent.map((r) => r.url.split('/2/')[1])).toEqual([
            'files/list_folder',
            'files/list_folder',
            'files/list_folder/continue',
            'files/list_folder',
        ]);
    });

    it('starts over when the mark itself is refused', async () => {
        const fake = fakeHttp([
            page([at('/vault/a.md')], 'C1'),
            { status: 400, text: 'cursor: unsupported cursor type' },
            page([at('/vault/b.md')], 'C2'),
        ]);
        const remote = remoteWith(fake);
        await remote.list();
        expect(await keys(remote)).toEqual(['b.md']);
    });

    it('keeps what it had when an answer breaks off in the middle', async () => {
        const fake = fakeHttp([
            page([at('/vault/a.md')], 'C1'),
            page([{ '.tag': 'deleted', path_display: '/vault/a.md' }], 'C2', true),
            { status: 400, text: 'no' },
            page([], 'C4'),
        ]);
        const remote = remoteWith(fake);
        await remote.list();
        await expect(remote.list()).rejects.toThrow();
        await keys(remote);
        // Asked again from where it stood, not from the page that was lost.
        expect((fake.sent[3].json as { cursor: string }).cursor).toBe('C1');
    });

    it('asks whether anything changed, and can be held until it does', async () => {
        const fake = fakeHttp([
            page([at('/vault/a.md')], 'C1'),
            page([], 'C2'),
            page([at('/vault/a.md')], 'C2'),
            { status: 200, body: { changes: false } },
            { status: 200, body: { changes: true } },
            { status: 200, body: { changes: false, backoff: 60 } },
        ]);
        const remote = remoteWith(fake);
        expect(await remote.changed(false)).toBe(true);
        await remote.list();
        expect(await remote.changed(false)).toBe(false);
        expect(await remote.changed(false)).toBe(true);
        expect(await remote.changed(true)).toBe(false);
        expect(await remote.changed(true)).toBe(true);
        await expect(remote.changed(true)).rejects.toThrow('pause');

        const wait = fake.sent[3];
        expect(wait.url).toBe('https://notify.dropboxapi.com/2/files/list_folder/longpoll');
        expect(wait.json).toEqual({ cursor: 'C1', timeout: 60 });
        // Asking moved nothing: the next run still hears of the change.
        expect(fake.sent.slice(1).every((r) => (r.json as { cursor: string }).cursor === 'C1')).toBe(
            true
        );
    });

    it('hashes a file the way Dropbox does', async () => {
        const sha = (data: Uint8Array) => createHash('sha256').update(data).digest();
        const remote = remoteWith(fakeHttp([]));
        const block = 4 * 1024 * 1024;
        const big = new Uint8Array(block + 5).fill(7);
        const expected = sha(Buffer.concat([sha(big.subarray(0, block)), sha(big.subarray(block))]));
        expect(await remote.hashOf(big.buffer)).toBe(expected.toString('hex'));
        expect(await remote.hashOf(new ArrayBuffer(0))).toBe(sha(new Uint8Array(0)).toString('hex'));
        expect(parseMetadata(file({ content_hash: 'abc' }))?.hash).toBe('abc');
    });
});

describe('DropboxRemote.readVersion', () => {
    it('asks for the revision itself, not for the path', async () => {
        const calls: string[] = [];
        const remote = new DropboxRemote({ kind: 'dropbox', clientId: 'app', folder: 'v' }, TOKENS, {
            http: async (request) => {
                calls.push(request.headers?.['Dropbox-API-Arg'] ?? '');
                return { status: 200, text: '', headers: {}, arrayBuffer: new ArrayBuffer(3) };
            },
        });
        expect((await remote.readVersion('a.md', '0159abc')).byteLength).toBe(3);
        expect(calls).toEqual(['{"path":"rev:0159abc"}']);
    });
});

describe('DropboxRemote.id', () => {
    const storeWith = (accountId?: string): TokenStore => ({
        read: () => ({ accessToken: 'tok', refreshToken: 'ref', expiresAt: 0, accountId }),
        write: () => {},
        clear: () => {},
    });
    const idFor = (accountId?: string, folder = 'vault') =>
        new DropboxRemote({ kind: 'dropbox', clientId: 'app', folder }, storeWith(accountId)).id;

    it('differs between two accounts with the same folder', () => {
        // The id keys the previous-sync record. Sharing it would make every file
        // missing from the second account read as deleted there.
        expect(idFor('dbid:AAA')).not.toBe(idFor('dbid:BBB'));
    });

    it('is the same for the same account', () => {
        expect(idFor('dbid:AAA')).toBe(idFor('dbid:AAA'));
    });

    it('is unchanged for tokens stored before the account was recorded', () => {
        // Existing connections keep their history instead of starting again.
        expect(idFor(undefined)).toBe(`dropbox-${fnv1a('app|/vault')}`);
    });
});
