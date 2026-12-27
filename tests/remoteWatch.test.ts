// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileSyncService } from '../src/modules/sync/services/fileSync';
import { RemoteWatch } from '../src/modules/sync/services/remoteWatch';

/** On a computer, where the server holds its answer. */
function setUp(answer: () => Promise<boolean>) {
    const files = {
        status: { configured: true, running: false, plan: null },
        asksForChanges: true,
        readUpTo: 'C1' as string | null,
        asked: 0,
        getStatus: () => files.status,
        changedOnServer: (wait: boolean) => {
            expect(wait).toBe(true);
            files.asked++;
            return answer();
        },
    };
    let runs = 0;
    const run = async () => {
        runs++;
        files.readUpTo = `C${runs + 1}`;
    };
    const watch = new RemoteWatch(files as unknown as FileSyncService, run, true);
    return { files, watch, runs: () => runs };
}

const after = (ms: number, value: boolean) => () =>
    new Promise<boolean>((resolve) => setTimeout(() => resolve(value), ms));

describe('watching the server', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('runs as soon as something changes, and goes on listening', async () => {
        const { files, watch, runs } = setUp(after(2_000, true));
        watch.start();
        await vi.advanceTimersByTimeAsync(2_000);
        expect(runs()).toBe(1);
        expect(files.asked).toBe(2);
        watch.stop();
    });

    it('asks again at once after a quiet minute', async () => {
        const { files, watch, runs } = setUp(after(60_000, false));
        watch.start();
        await vi.advanceTimersByTimeAsync(60_000 * 5);
        expect(files.asked).toBe(6);
        expect(runs()).toBe(0);
        watch.stop();
    });

    it('does not hurry a server that answers without waiting', async () => {
        const { files, watch } = setUp(async () => false);
        watch.start();
        await vi.advanceTimersByTimeAsync(5 * 60_000);
        expect(files.asked).toBeLessThanOrEqual(11);
        watch.stop();
    });

    it('waits longer after each failure', async () => {
        const { files, watch } = setUp(() => Promise.reject(new Error('offline')));
        watch.start();
        await vi.advanceTimersByTimeAsync(30 * 60_000);
        expect(files.asked).toBeLessThan(9);
        watch.stop();
    });

    it('stays silent before the first run, and leaves nothing behind when stopped', async () => {
        const { files, watch, runs } = setUp(after(50_000, true));
        files.readUpTo = null;
        watch.start();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(files.asked).toBe(0);
        files.readUpTo = 'C1';
        await vi.advanceTimersByTimeAsync(10_000);
        expect(files.asked).toBe(1);
        // The answer arrives after the plugin is gone.
        watch.stop();
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect([files.asked, runs(), vi.getTimerCount()]).toEqual([1, 0, 0]);
    });
});
