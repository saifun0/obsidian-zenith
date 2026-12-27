// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FileSyncService, FileSyncStatus } from '../src/modules/sync/services/fileSync';

const shown = vi.hoisted(() => ({ count: 0 }));
vi.mock('../src/core/zenithNotice', () => ({
    ZenithNotice: class {
        constructor() {
            shown.count++;
        }
        set() {}
        hide() {}
    },
}));
const { SyncProgressNotice } = await import('../src/modules/sync/SyncProgressNotice');

let tell: (status: Partial<FileSyncStatus>) => void = () => undefined;

beforeEach(() => {
    vi.useFakeTimers();
    shown.count = 0;
    const service = {
        subscribe: (listener: typeof tell) => {
            tell = listener;
            return () => undefined;
        },
    };
    new SyncProgressNotice(service as unknown as FileSyncService);
});
afterEach(() => void vi.useRealTimers());

const at = (startedAt: number, done = 1) => ({
    done,
    total: 9,
    key: 'a.md',
    bytes: 1,
    totalBytes: 9,
    startedAt,
});

it('reports a run somebody asked for at once', () => {
    tell({ running: true, quiet: false, progress: at(Date.now()) });
    expect(shown.count).toBe(1);
});

it('keeps silent about a short run nobody asked for, and tells of a long one', () => {
    const startedAt = Date.now();
    tell({ running: true, quiet: true, progress: at(startedAt) });
    tell({ running: false, quiet: true, progress: null });
    expect(shown.count).toBe(0);

    tell({ running: true, quiet: true, progress: at(startedAt) });
    vi.advanceTimersByTime(5_000);
    tell({ running: true, quiet: true, progress: at(startedAt, 2) });
    tell({ running: true, quiet: true, progress: at(startedAt, 3) });
    expect(shown.count).toBe(1);
});
