// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetZenithStore, useZenithStore } from '../src/store';
import { SettingsSyncService, type SyncStatus } from '../src/modules/sync/services/settingsSync';
import { encode, MAX_DRIFT_MS, parse } from '../src/modules/sync/hlc';
import { DEVICE_DOC_VERSION } from '../src/modules/sync/syncTypes';
import type ZenithPlugin from '../src/main';

const SELF = 'self-device';
const PEER = 'peer-device';
const ROOT = '.obsidian/plugins/zenith/sync';

/** An in-memory vault adapter, enough for `vaultModuleFs`. */
function fakeAdapter(files: Map<string, string>, failWrite?: (path: string) => boolean) {
    const folders = new Set<string>();
    const children = (path: string) => {
        const prefix = `${path}/`;
        const direct = (p: string) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/');
        return {
            files: [...files.keys()].filter(direct),
            folders: [...folders].filter(direct),
        };
    };
    return {
        exists: (p: string) => Promise.resolve(files.has(p) || folders.has(p)),
        read: (p: string) => {
            const text = files.get(p);
            return text === undefined
                ? Promise.reject(new Error(`missing ${p}`))
                : Promise.resolve(text);
        },
        write: (p: string, data: string) => {
            if (failWrite?.(p)) return Promise.reject(new Error(`cannot write ${p}`));
            files.set(p, data);
            return Promise.resolve();
        },
        mkdir: (p: string) => {
            folders.add(p);
            return Promise.resolve();
        },
        list: (p: string) => Promise.resolve(children(p)),
        stat: (p: string) =>
            Promise.resolve(
                files.has(p)
                    ? { type: 'file', size: files.get(p)!.length, mtime: 0, ctime: 0 }
                    : folders.has(p)
                      ? { type: 'folder', size: 0, mtime: 0, ctime: 0 }
                      : null
            ),
    };
}

function fakePlugin(files: Map<string, string>, failWrite?: (path: string) => boolean) {
    const storage: Record<string, unknown> = { 'zenith:sync:deviceId': SELF };
    const intervals: number[] = [];
    const plugin = {
        manifest: { dir: '.obsidian/plugins/zenith', version: '0.0.0-test' },
        app: {
            vault: { adapter: fakeAdapter(files, failWrite) },
            loadLocalStorage: (key: string) => storage[key] ?? null,
            saveLocalStorage: (key: string, value: unknown) => {
                storage[key] = value;
            },
        },
        registerInterval: (id: number) => {
            intervals.push(id);
            return id;
        },
        secrets: { withoutSecrets: <T>(values: T) => values },
        fileSyncAuto: null,
    };
    return { plugin: plugin as unknown as ZenithPlugin, intervals };
}

function peerDoc(values: Record<string, unknown>, stamps: Record<string, string>, id = PEER) {
    return JSON.stringify({
        version: DEVICE_DOC_VERSION,
        values,
        stamps,
        device: { id, name: id, platform: 'desktop', pluginVersion: '', lastSeenAt: 1 },
    });
}

/** Let the work `start` leaves running in the background settle. */
async function settle(): Promise<void> {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
    resetZenithStore();
});

let service: SettingsSyncService | null = null;
afterEach(() => {
    service?.stop();
    service = null;
});

describe('starting and stopping settings sync', () => {
    it('keeps its listeners across a stop and tells them about it', async () => {
        const { plugin } = fakePlugin(new Map());
        service = new SettingsSyncService(plugin);
        const heard: boolean[] = [];
        service.subscribe((s: SyncStatus) => heard.push(s.enabled));

        await service.start();
        service.stop();
        await service.start();
        await settle();

        expect(heard).toContain(false);
        expect(heard[heard.length - 1]).toBe(true);
    });

    it('leaves one poll timer when a stop lands in the middle of a start', async () => {
        const { plugin, intervals } = fakePlugin(new Map());
        service = new SettingsSyncService(plugin);

        const first = service.start();
        service.stop();
        const second = service.start();
        await Promise.all([first, second]);
        await settle();

        expect(intervals).toHaveLength(1);
        expect(service.getStatus().enabled).toBe(true);
    });

    it('does not adopt a clock from the far future it once published itself', async () => {
        const files = new Map<string, string>();
        const future = Date.now() + 10 * 365 * 24 * 3600_000;
        files.set(
            `${ROOT}/outbox/${SELF}.json`,
            peerDoc(
                { tasksFolderPath: 'Old' },
                { tasksFolderPath: encode({ wall: future, counter: 0, node: SELF }) },
                SELF
            )
        );
        useZenithStore.getState().updateSettings({ tasksFolderPath: 'Old' });

        const { plugin } = fakePlugin(files);
        service = new SettingsSyncService(plugin);
        await service.start();
        await settle();

        useZenithStore.getState().updateSettings({ tasksFolderPath: 'New' });
        await service.publish();

        const out = JSON.parse(files.get(`${ROOT}/outbox/${SELF}.json`)!) as {
            stamps: Record<string, string>;
        };
        const stamp = parse(out.stamps.tasksFolderPath)!;
        expect(stamp.wall).toBeLessThanOrEqual(Date.now() + MAX_DRIFT_MS);
    });
});

describe('exchanging settings', () => {
    it('stamps a change once when two publishes start together', async () => {
        const files = new Map<string, string>();
        const { plugin } = fakePlugin(files);
        service = new SettingsSyncService(plugin);
        await service.start();
        await settle();

        const journalPath = `${ROOT}/journal/${SELF}.jsonl`;
        const before = (files.get(journalPath) ?? '').length;

        // The store subscription publishes as well (the test `debounce` fires
        // at once), so three publishes start before the first has written.
        useZenithStore.getState().updateSettings({ tasksFolderPath: 'Both' });
        await Promise.all([service.publish(), service.publish()]);

        const lines = (files.get(journalPath) ?? '')
            .slice(before)
            .trim()
            .split('\n')
            .map((l) => JSON.parse(l) as { kind: string; keys: string[] })
            .filter((e) => e.kind === 'publish' && e.keys.includes('tasksFolderPath'));
        expect(lines).toHaveLength(1);
    });

    it('remembers what a peer said only once its values are applied', async () => {
        const files = new Map<string, string>();
        let journalFails = false;
        const { plugin } = fakePlugin(files, (p) => journalFails && p.includes('/journal/'));
        service = new SettingsSyncService(plugin);
        await service.start();
        await settle();

        // A second ahead of now: this device's first publish stamps the same
        // key, and in the same millisecond the tie goes to this device, so the
        // peer's value would lose and nothing would be applied at all.
        files.set(
            `${ROOT}/outbox/${PEER}.json`,
            peerDoc(
                { tasksFolderPath: 'From peer' },
                { tasksFolderPath: encode({ wall: Date.now() + 1000, counter: 0, node: PEER }) }
            )
        );
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        journalFails = true;
        expect(await service.pull()).toBeNull();
        error.mockRestore();
        expect(files.has(`${ROOT}/base/${SELF}/${PEER}.json`)).toBe(false);

        journalFails = false;
        const outcome = await service.pull();
        expect(outcome?.peers).toBe(1);
        expect(files.has(`${ROOT}/base/${SELF}/${PEER}.json`)).toBe(true);
        expect(useZenithStore.getState().settings.tasksFolderPath).toBe('From peer');
    });
});

describe('a device on a newer version', () => {
    const ahead = (key: string) => ({
        [key]: encode({ wall: Date.now() + 1000, counter: 0, node: PEER }),
    });
    const outbox = (files: Map<string, string>) =>
        JSON.parse(files.get(`${ROOT}/outbox/${SELF}.json`)!) as {
            schema: number;
            values: Record<string, unknown>;
            stamps: Record<string, string>;
        };

    it('gets its value back whole, though only part of it is read here', async () => {
        const files = new Map<string, string>();
        const { plugin } = fakePlugin(files);
        service = new SettingsSyncService(plugin);
        await service.start();
        await settle();

        // A session with a field from the future: reading drops it.
        const session = {
            taskId: 'a.md:3',
            filePath: 'a.md',
            lineNumber: 3,
            title: 'Write',
            startedAt: 1000,
            countdownMinutes: 0,
            baseMinutes: 0,
            notified: false,
            pauses: [[1, 2]],
        };
        const stamps = ahead('activeTimer');
        files.set(`${ROOT}/outbox/${PEER}.json`, peerDoc({ activeTimer: session }, stamps));
        await service.pull();
        await settle();
        expect(useZenithStore.getState().settings.activeTimer).not.toHaveProperty('pauses');
        expect(useZenithStore.getState().settings.activeTimer?.title).toBe('Write');

        // Whatever is edited here next, the reading is not taken for an edit.
        useZenithStore.getState().updateSettings({ tasksFolderPath: 'Mine' });
        await service.publish();
        expect(outbox(files).values.activeTimer).toEqual(session);
        expect(outbox(files).stamps.activeTimer).toBe(stamps.activeTimer);
        expect(outbox(files).values.tasksFolderPath).toBe('Mine');
    });

    it('is listed but not merged with when its file is of an unknown format', async () => {
        const files = new Map<string, string>();
        const { plugin } = fakePlugin(files);
        service = new SettingsSyncService(plugin);
        await service.start();
        await settle();
        const before = useZenithStore.getState().settings.tasksFolderPath;

        files.set(
            `${ROOT}/outbox/${PEER}.json`,
            JSON.stringify({
                ...(JSON.parse(
                    peerDoc({ tasksFolderPath: 'Other' }, ahead('tasksFolderPath'))
                ) as object),
                version: DEVICE_DOC_VERSION + 1,
            })
        );
        const outcome = await service.pull();
        expect(outcome).toMatchObject({ peers: 1, received: 0 });
        expect(service.getStatus().peers.map((p) => p.id)).toEqual([PEER]);
        expect(useZenithStore.getState().settings.tasksFolderPath).toBe(before);
        // No record of having merged it, so after the update it is read afresh.
        expect(files.has(`${ROOT}/base/${SELF}/${PEER}.json`)).toBe(false);
    });
});
