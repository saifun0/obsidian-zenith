import type { FileEntity } from '../../fileSyncTypes';
import type { HttpResponse } from './http';
import { RemoteChangedError, type ExpectedVersion } from './types';

/**
 * Send a write that the server should refuse if somebody got there first.
 *
 * For the backends that speak plain HTTP conditions, S3 and WebDAV. Neither
 * can be trusted to: a server may have no idea of conditions at all (501), or
 * hand out etags it will not itself accept back. So a refusal is checked
 * against what is there now. If that is what the caller expected, the server
 * is refusing the condition rather than the write, and the write goes without.
 */
export async function guarded(
    expected: ExpectedVersion | undefined,
    send: (condition: Record<string, string>) => Promise<HttpResponse>,
    stat: () => Promise<FileEntity | null>
): Promise<HttpResponse> {
    if (!expected) return send({});

    const res = await send(
        expected === 'absent' ? { 'If-None-Match': '*' } : { 'If-Match': `"${expected.etag}"` }
    );
    if (res.status !== 412 && res.status !== 501) return res;

    const now = await stat();
    const asExpected = expected === 'absent' ? !now : now?.etag === expected.etag;
    if (!asExpected) throw new RemoteChangedError();
    return send({});
}
