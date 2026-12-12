// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetZenithStore, useZenithStore } from '../src/store';
import { FileSyncAuto } from '../src/modules/sync/services/fileSyncAuto';
import type { FileSyncService, FileSyncStatus } from '../src/modules/sync/services/fileSync';
import type { SyncPlan } from '../src/modules/sync/fileSyncTypes';
import type ZenithPlugin from '../src/main';

type Handler = (file: { path: string }, oldPath?: string) => void;

/** Just enough of the plugin for the scheduler: vault events and a layout. */
function fakePlugin() {
    const handlers: Record<string, Handler[]> = {};
    const plugin = {
        app: {
            vault: {
                on: (name: string, fn: Handler) => {
                    (handlers[name] ??= []).push(fn);
                    return { name, fn };
                },
                offref: () => undefined,
            },
            workspace: { onLayoutReady: (fn: () => void) => fn() },
        },
        registerInterval: (id: number) => id,
        moduleManager: { get: () => null },
    };
    const emit = (name: string, path: string) => handlers[name]?.forEach((fn) => fn({ path }));
    return { plugin: plugin as unknown as ZenithPlugin, emit };
}

const EMPTY_PLAN: SyncPlan = {
    items: [],
    stats: { push: 0, pull: 0, deleteLocal: 0, deleteRemote: 0, conflict: 0, skipped: 0, equal: 0 },
    actionable: 0,
    blocked: null,
};

/** A service that records looks and lets each test steer the answers. */
function fakeService() {
    const status: FileSyncStatus = {
        configured: true,
        running: false,
        plan: null,
        lastRunAt: 0,
        checkedAt: 0,
        lastResult: null,
        lastRun: null,
        remoteBytes: null,
        progress: null,
        error: null,
    };
    const own = new Set<string>();
    let fail = false;
    const service = {
        previews: 0,
        status,
        own,
        failNext: (value: boolean) => {
            fail = value;
        },
        getStatus: () => status,
        isOwnWrite: (path: string) => own.has(path),
        preview: async () => {
            service.previews++;
            status.error = fail ? 'The server answered 503.' : null;
            return fail ? null : EMPTY_PLAN;
        },
        discard: () => undefined,
        apply: async () => null,
    };
    return service;
}

describe('the automatic scheduler', () => {
    let auto: FileSyncAuto;

    beforeEach(() => {
        vi.useFakeTimers();
        resetZenithStore();
        useZenithStore.getState().updateSettings({ syncFilesEnabled: true, syncFilesAuto: true });
    });

    afterEach(() => {
        auto?.stop();
        vi.useRealTimers();
    });

    function start() {
        const { plugin, emit } = fakePlugin();
        const service = fakeService();
        auto = new FileSyncAuto(plugin, service as unknown as FileSyncService);
        auto.start();
        return { service, emit };
    }

    it('ignores the files a run itself wrote', async () => {
        const { service, emit } = start();
        service.own.add('notes/pulled.md');

        emit('modify', 'notes/pulled.md');
        await vi.advanceTimersByTimeAsync(0);

        expect(service.previews).toBe(0);
    });

    it('carries an edit made while a run is going once the run is over', async () => {
        const { service, emit } = start();
        service.status.running = true;

        emit('modify', 'notes/typed.md');
        await vi.advanceTimersByTimeAsync(0);
        expect(service.previews).toBe(0);

        service.status.running = false;
        await vi.advanceTimersByTimeAsync(5_000);
        expect(service.previews).toBe(1);
    });

    it('comes back for an edit made just after a run, but not for a focus', async () => {
        const { service, emit } = start();
        await auto.run(false, 'timer');
        expect(service.previews).toBe(1);

        window.dispatchEvent(new Event('focus'));
        await vi.advanceTimersByTimeAsync(61_000);
        expect(service.previews).toBe(1);

        emit('modify', 'notes/typed.md');
        await vi.advanceTimersByTimeAsync(61_000);
        expect(service.previews).toBe(2);
    });

    it('waits longer after each failure, and a press of the button starts afresh', async () => {
        const { service } = start();
        service.failNext(true);

        await auto.run(false, 'timer');
        expect(service.previews).toBe(1);

        // One failure doubles the minute to two.
        await vi.advanceTimersByTimeAsync(61_000);
        await auto.run(false, 'timer');
        expect(service.previews).toBe(1);

        await vi.advanceTimersByTimeAsync(60_000);
        await auto.run(false, 'timer');
        expect(service.previews).toBe(2);

        // Pressed: asked now, whatever came before.
        service.failNext(false);
        await auto.run(true);
        expect(service.previews).toBe(3);
        await vi.advanceTimersByTimeAsync(61_000);
        await auto.run(false, 'timer');
        expect(service.previews).toBe(4);
    });
});
