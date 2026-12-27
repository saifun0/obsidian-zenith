// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { Http, HttpRequest } from '../src/modules/sync/services/remotes/http';
import { RemoteChangedError } from '../src/modules/sync/services/remotes/types';
import { WebdavRemote } from '../src/modules/sync/services/remotes/webdavRemote';

/** Uploading to a WebDAV server when another device is doing the same. */

const DATA = new TextEncoder().encode('hello').buffer as ArrayBuffer;

interface Reply {
    status: number;
    etag?: string;
}

/** A server that answers PUTs in order and always describes the file one way. */
function make(puts: Reply[], stored: { etag: string; size: number } | null) {
    const sent: HttpRequest[] = [];
    const http: Http = async (req) => {
        sent.push(req);
        const put = req.method === 'PUT' ? puts.shift() : undefined;
        const found = req.method === 'PROPFIND' && stored;
        return {
            status: put?.status ?? (req.method === 'PROPFIND' ? (stored ? 207 : 404) : 201),
            headers: put?.etag ? { etag: put.etag } : ({} as Record<string, string>),
            text: found
                ? `<?xml version="1.0"?><multistatus xmlns="DAV:"><response>
                   <href>/dav/Vault/a.md</href><propstat><prop><resourcetype/>
                   <getcontentlength>${found.size}</getcontentlength>
                   <getlastmodified>Thu, 24 Sep 2026 10:00:00 GMT</getlastmodified>
                   <getetag>"${found.etag}"</getetag></prop></propstat></response></multistatus>`
                : '',
            arrayBuffer: new ArrayBuffer(0),
        };
    };
    const remote = new WebdavRemote(
        {
            kind: 'webdav',
            url: 'https://example.com/dav',
            username: 'u',
            password: 'p',
            remoteDir: 'Vault',
        },
        { http, retry: { attempts: 1 } }
    );
    const conditions = () =>
        sent
            .filter((r) => r.method === 'PUT' || r.method === 'DELETE')
            .map((r) => r.headers?.['If-Match'] ?? r.headers?.['If-None-Match'] ?? null);
    return { remote, conditions };
}

describe('WebDAV', () => {
    it('names the version it saw, or that it saw none', async () => {
        const { remote, conditions } = make([{ status: 201 }, { status: 204 }], {
            etag: 'v2',
            size: 5,
        });
        await remote.write('a.md', DATA, 0, 'absent');
        await remote.write('a.md', DATA, 0, { etag: 'v1' });
        await remote.remove('a.md', { etag: 'v2' });
        expect(conditions()).toEqual(['*', '"v1"', '"v2"']);
    });

    it('leaves the version of another device alone', async () => {
        const { remote } = make([{ status: 412 }], { etag: 'theirs', size: 7 });
        await expect(remote.write('a.md', DATA, 0, { etag: 'v1' })).rejects.toThrow(
            RemoteChangedError
        );
    });

    it('still uploads to a server that refuses its own etag', async () => {
        const { remote, conditions } = make([{ status: 412 }, { status: 204 }], {
            etag: 'v1',
            size: 5,
        });
        await remote.write('a.md', DATA, 0, { etag: 'v1' });
        expect(conditions()).toEqual(['"v1"', null]);
    });

    it('records its own upload when another one has replaced it already', async () => {
        const replaced = make([{ status: 201, etag: '"ours"' }], { etag: 'theirs', size: 5 });
        expect((await replaced.remote.write('a.md', DATA, 0)).etag).toBe('ours');

        // With no etag in the answer, the size gives it away.
        const longer = make([{ status: 201 }], { etag: 'theirs', size: 9 });
        expect(await longer.remote.write('a.md', DATA, 0)).toMatchObject({
            size: 5,
            etag: undefined,
        });
    });
});
