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
            workspace: {
                onLayoutReady: (fn: () => void) => fn(),
                on: (name: string, fn: Handler) => {
                    (handlers[name] ??= []).push(fn);
                    return { name, fn };
                },
            },
        },
        registerInterval: (id: number) => id,
        moduleManager: { get: () => null },
    };
    const emit = (name: string, path: string) => handlers[name]?.forEach((fn) => fn({ path }));
    const type = (path: string) =>
        handlers['editor-change']?.forEach((fn) => fn({ path: '' }, { file: { path } } as never));
    return { plugin: plugin as unknown as ZenithPlugin, emit, type };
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
    const typed: string[] = [];
    let fail = false;
    const service = {
        previews: 0,
        looks: [] as unknown[],
        applied: [] as unknown[],
        plan: EMPTY_PLAN,
        result: null as unknown,
        /** A server that can be asked for changes, and what it says. */
        asksForChanges: false,
        readUpTo: null as string | null,
        questions: 0,
        answers: [] as boolean[],
        changedOnServer: async () => {
            service.questions++;
            return service.answers.shift() ?? false;
        },
        typed,
        typingIn: (path: string) => typed.push(path),
        status,
        own,
        failNext: (value: boolean) => {
            fail = value;
        },
        getStatus: () => status,
        isOwnWrite: (path: string) => own.has(path),
        preview: async (look: unknown) => {
            service.previews++;
            service.looks.push(look);
            status.error = fail ? 'The server answered 503.' : null;
            return fail ? null : service.plan;
        },
        discard: () => undefined,
        apply: async (_plan: SyncPlan, _force: boolean, how: unknown) => {
            service.applied.push(how);
            return service.result;
        },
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

    function start(changesOnly = false) {
        const { plugin, emit, type } = fakePlugin();
        const service = fakeService();
        if (changesOnly) Object.assign(service, { asksForChanges: true, readUpTo: 'C1' });
        auto = new FileSyncAuto(plugin, service as unknown as FileSyncService);
        auto.start();
        return { service, emit, type };
    }

    it('ignores the files a run itself wrote', async () => {
        const { service, emit } = start();
        service.own.add('notes/pulled.md');

        emit('modify', 'notes/pulled.md');
        emit('modify', 'notes/pulled.md');
        await vi.advanceTimersByTimeAsync(7_000);

        expect(service.previews).toBe(0);
    });

    it('carries an edit made while a run is going once the run is over', async () => {
        const { service, emit } = start();
        service.status.running = true;

        emit('modify', 'notes/typed.md');
        await vi.advanceTimersByTimeAsync(20_000);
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

    describe('with a server that says what changed', () => {
        const PLAN: SyncPlan = { ...EMPTY_PLAN, actionable: 1 };
        const done = (over: object = {}) => ({
            failed: [],
            pending: [],
            cancelled: false,
            ...over,
        });
        /** Past the first run, which reads everything. */
        async function settled() {
            const world = start(true);
            await vi.advanceTimersByTimeAsync(8_000);
            expect(world.service.looks).toEqual([{ quick: false }]);
            await vi.advanceTimersByTimeAsync(6_000);
            return world;
        }

        it('sends an edit five seconds after the last one, at a glance', async () => {
            const { service, emit } = await settled();
            emit('modify', 'a.md');
            await vi.advanceTimersByTimeAsync(3_000);
            emit('modify', 'a.md');
            await vi.advanceTimersByTimeAsync(4_900);
            expect(service.previews).toBe(1);
            await vi.advanceTimersByTimeAsync(200);
            expect(service.looks[1]).toEqual({ quick: true });
        });

        it('sends once a minute while the typing goes on', async () => {
            const { service, emit } = await settled();
            for (let second = 0; second < 118; second += 2) {
                emit('modify', 'a.md');
                await vi.advanceTimersByTimeAsync(2_000);
            }
            expect(service.previews).toBe(2);
        });

        it('says nothing on screen, and leaves alone a note being typed in', async () => {
            const { service, emit, type } = await settled();
            type('a.md');
            expect(service.typed).toEqual(['a.md']);
            service.plan = PLAN;
            service.result = done({ pending: ['a.md'] });
            emit('modify', 'b.md');
            await vi.advanceTimersByTimeAsync(5_000);
            expect(service.applied).toEqual([{ quiet: true, onlySend: false }]);
            // It comes back for that note by itself.
            service.result = done();
            await vi.advanceTimersByTimeAsync(5_000);
            expect(service.applied).toHaveLength(2);
        });

        it('comes back to a file that changed under it, less and less often', async () => {
            const { service, emit } = await settled();
            service.plan = PLAN;
            service.result = done({ failed: [{ key: 'a.md', error: '', stale: true }] });
            emit('modify', 'a.md');
            await vi.advanceTimersByTimeAsync(5_000);
            await vi.advanceTimersByTimeAsync(5_000);
            expect(service.applied).toHaveLength(2);
            // From the disk itself this time.
            expect(service.looks[2]).toEqual({ quick: false });
            await vi.advanceTimersByTimeAsync(60_000);
            expect(service.applied.length).toBeLessThan(6);
        });

        it('tries a file that will not go up once a minute, not after every pause', async () => {
            const { service, emit } = await settled();
            service.plan = PLAN;
            service.result = done({ failed: [{ key: 'big.pdf', error: 'no space' }] });
            for (let second = 0; second < 58; second += 8) {
                emit('modify', 'a.md');
                await vi.advanceTimersByTimeAsync(8_000);
            }
            expect(service.applied).toHaveLength(1);
            await vi.advanceTimersByTimeAsync(10_000);
            expect(service.applied).toHaveLength(2);
        });

        it('sends what is not sent when the app is left, and nothing else', async () => {
            const { service, emit } = await settled();
            const show = (state: string) => {
                Object.defineProperty(document, 'visibilityState', {
                    value: state,
                    configurable: true,
                });
                document.dispatchEvent(new Event('visibilitychange'));
            };
            show('hidden');
            await vi.advanceTimersByTimeAsync(0);
            expect(service.previews).toBe(1);

            service.plan = PLAN;
            service.result = done();
            emit('modify', 'a.md');
            show('hidden');
            await vi.advanceTimersByTimeAsync(0);
            expect(service.applied).toEqual([{ quiet: true, onlySend: true }]);
            show('visible');
        });

        it('sends what was typed without a network once there is one', async () => {
            const { service, emit } = await settled();
            const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
            emit('modify', 'a.md');
            await vi.advanceTimersByTimeAsync(20_000);
            expect(service.previews).toBe(1);
            online.mockReturnValue(true);
            window.dispatchEvent(new Event('online'));
            await vi.advanceTimersByTimeAsync(0);
            expect(service.previews).toBe(2);
            online.mockRestore();
        });

        it('hears of an edit elsewhere within half a minute, and does not ask in a loop', async () => {
            const { service } = await settled();
            const asked = service.questions;
            service.answers = [true];
            await vi.advanceTimersByTimeAsync(31_000);
            expect(service.previews).toBe(2);
            expect(service.looks[1]).toEqual({ quick: true });
            // The server keeps saying yes, and no run reads any further.
            service.answers = Array.from({ length: 100 }, () => true);
            await vi.advanceTimersByTimeAsync(120_000);
            expect(service.questions - asked).toBeLessThan(8);
        });

        it('asks nothing while a plan waits for a person, or once stopped', async () => {
            const { service } = await settled();
            service.status.plan = PLAN;
            await vi.advanceTimersByTimeAsync(31_000);
            const asked = service.questions;
            await vi.advanceTimersByTimeAsync(120_000);
            expect(service.questions).toBe(asked);
            service.status.plan = null;
            auto.stop();
            await vi.advanceTimersByTimeAsync(120_000);
            expect(service.questions).toBe(asked);
        });
    });
});
