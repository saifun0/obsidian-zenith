import { describe, expect, it } from 'vitest';
import { DropboxRemote } from '../src/modules/sync/services/remotes/dropboxRemote';
import { guarded } from '../src/modules/sync/services/remotes/guarded';
import type { Http, HttpRequest, HttpResponse } from '../src/modules/sync/services/remotes/http';
import { OneDriveRemote } from '../src/modules/sync/services/remotes/onedriveRemote';
import { S3Remote } from '../src/modules/sync/services/remotes/s3Remote';
import { RemoteChangedError, type SyncRemote } from '../src/modules/sync/services/remotes/types';
import type { FileEntity } from '../src/modules/sync/fileSyncTypes';

/** How each server is told "only over the version I saw", and how it says no. */

const DATA = new TextEncoder().encode('hello').buffer as ArrayBuffer;

const answer = (status: number, body: unknown = {}, headers = {}): HttpResponse => ({
    status,
    headers,
    text: typeof body === 'string' ? body : JSON.stringify(body),
    arrayBuffer: new ArrayBuffer(0),
});

/** Answers in order, the last one for good; every request is kept. */
function wire(...answers: HttpResponse[]) {
    const sent: HttpRequest[] = [];
    const http: Http = async (req) => {
        sent.push(req);
        return answers[Math.min(sent.length, answers.length) - 1];
    };
    return { sent, deps: { http, retry: { attempts: 1 } } };
}

const store = {
    read: () => ({ accessToken: 't', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 }),
    write: async () => undefined,
};
const post = async () => ({ status: 200, json: {} });
const config = { clientId: 'c', folder: 'Vault' };

describe('Dropbox', () => {
    const conflict = answer(409, { error_summary: 'path/conflict/file/..' });
    const make = (...answers: HttpResponse[]) => {
        const { sent, deps } = wire(...answers);
        const remote: SyncRemote = new DropboxRemote({ kind: 'dropbox', ...config }, store, {
            ...deps,
            post,
        });
        return { sent, remote };
    };
    const mode = (req: HttpRequest) => JSON.parse(req.headers?.['Dropbox-API-Arg'] ?? '{}').mode;

    it('adds a new file, updates a known one, and overwrites only when not told', async () => {
        const { sent, remote } = make(answer(200));
        await remote.write('a.md', DATA, 0, 'absent');
        await remote.write('a.md', DATA, 0, { etag: 'r5' });
        await remote.write('a.md', DATA, 0);
        expect(sent.map(mode)).toEqual(['add', { '.tag': 'update', update: 'r5' }, 'overwrite']);
    });

    it('removes only the version it was told of', async () => {
        const { sent, remote } = make(answer(200));
        await remote.remove('a.md', { etag: 'r5' });
        expect(JSON.parse(String(sent[0].body))).toMatchObject({ parent_rev: 'r5' });
    });

    it('tells another version from any other refusal', async () => {
        await expect(make(conflict).remote.write('a.md', DATA, 0, 'absent')).rejects.toThrow(
            RemoteChangedError
        );
        await expect(make(conflict).remote.remove('a.md', { etag: 'r5' })).rejects.toThrow(
            RemoteChangedError
        );
        const folder = make(answer(409, { error_summary: 'path/conflict/folder/..' })).remote;
        await expect(folder.write('a.md', DATA, 0, 'absent')).rejects.toThrow(
            'path/conflict/folder'
        );
    });
});

describe('OneDrive', () => {
    const item = (eTag: string) => ({
        size: 5,
        eTag,
        lastModifiedDateTime: '2026-09-24T10:00:00Z',
    });
    const make = (...answers: HttpResponse[]) => {
        const { sent, deps } = wire(...answers);
        const remote = new OneDriveRemote({ kind: 'onedrive', ...config }, store, post, deps);
        return { sent, remote };
    };

    it('asks for a new name only, or for the version it saw', async () => {
        const { sent, remote } = make(answer(200, item('"v2"')));
        await remote.write('a.md', DATA, 0, 'absent');
        await remote.write('a.md', DATA, 0, { etag: '"v1"' });
        await remote.remove('a.md', { etag: '"v2"' });
        const puts = sent.filter((r) => r.method === 'PUT');
        expect(puts[0].url).toMatch(/content\?@microsoft\.graph\.conflictBehavior=fail$/);
        expect(puts[1].headers?.['If-Match']).toBe('"v1"');
        expect(sent.at(-1)).toMatchObject({ method: 'DELETE', headers: { 'If-Match': '"v2"' } });
    });

    it('never takes the version of another device for its own upload', async () => {
        // Replaced between the upload and the stamping of its time.
        const { sent, remote } = make(answer(200, item('"ours"')), answer(412));
        expect((await remote.write('a.md', DATA, 0)).etag).toBe('"ours"');
        expect(sent[1].headers?.['If-Match']).toBe('"ours"');
    });

    it('recognises both refusals', async () => {
        const taken = answer(409, { error: { code: 'nameAlreadyExists', message: 'taken' } });
        await expect(make(taken).remote.write('a.md', DATA, 0, 'absent')).rejects.toThrow(
            RemoteChangedError
        );
        await expect(make(answer(412)).remote.remove('a.md', { etag: '"v1"' })).rejects.toThrow(
            RemoteChangedError
        );
    });
});

describe('S3', () => {
    const make = (...answers: HttpResponse[]) => {
        const { sent, deps } = wire(...answers);
        const remote = new S3Remote(
            {
                kind: 's3',
                endpoint: 'https://s3.example.com',
                region: 'us-east-1',
                bucket: 'b',
                accessKeyId: 'k',
                secretAccessKey: 's',
                prefix: '',
                forcePathStyle: true,
            },
            deps
        );
        return { sent, remote };
    };

    it('signs the condition along with the rest', async () => {
        const { sent, remote } = make(answer(200));
        await remote.write('a.md', DATA, 0, 'absent');
        await remote.write('a.md', DATA, 0, { etag: 'abc' });
        const headers = sent.map((r) => JSON.stringify(r.headers).toLowerCase());
        expect(headers[0]).toContain('"if-none-match":"*"');
        expect(headers[1]).toContain('"if-match":"\\"abc\\""');
        expect(headers[1]).toMatch(/signedheaders=[^,]*if-match/);
    });

    it('goes without the condition on a server that has never heard of it', async () => {
        const { sent, remote } = make(answer(501), answer(404), answer(200));
        await remote.write('a.md', DATA, 0, 'absent');
        expect(sent.map((r) => r.method)).toEqual(['PUT', 'HEAD', 'PUT']);
    });

    it('takes two uploads that met for a change', async () => {
        await expect(make(answer(409)).remote.write('a.md', DATA, 0, 'absent')).rejects.toThrow(
            RemoteChangedError
        );
    });
});

describe('a refusal checked against what is there', () => {
    const entity = (etag: string): FileEntity => ({ key: 'a.md', size: 5, mtimeCli: 0, etag });
    const run = (now: FileEntity | null, expected: { etag: string } | 'absent') => {
        const conditions: Record<string, string>[] = [];
        const done = guarded(
            expected,
            async (condition) => {
                conditions.push(condition);
                return answer(Object.keys(condition).length > 0 ? 412 : 201);
            },
            async () => now
        );
        return { conditions, done };
    };

    it('stands when somebody else got there first', async () => {
        await expect(run(entity('new'), { etag: 'old' }).done).rejects.toThrow(RemoteChangedError);
        await expect(run(entity('new'), 'absent').done).rejects.toThrow(RemoteChangedError);
        await expect(run(null, { etag: 'old' }).done).rejects.toThrow(RemoteChangedError);
    });

    it('is worked around when the server refuses its own etag', async () => {
        const { conditions, done } = run(entity('same'), { etag: 'same' });
        expect((await done).status).toBe(201);
        expect(conditions).toEqual([{ 'If-Match': '"same"' }, {}]);
    });
});
