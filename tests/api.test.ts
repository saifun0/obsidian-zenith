import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ZenithApi, matchesTaskFilter, readNewTask, type ApiHost } from '../src/api/zenithApi';
import { compareTimetables, readProposal } from '../src/api/studyProposal';
import type { ZenithTask } from '../src/api/types';
import type { EventSource } from '../src/core/scheduler';
import { dashboardWidgets } from '../src/modules/dashboard/widgets';
import { navActions } from '../src/modules/navigator/navigation';
import { searchSources } from '../src/modules/search/searchSources';
import { resetZenithStore, useZenithStore } from '../src/store';
import type { Task } from '../src/store/taskSlice';

/** A companion plugin: what `connect` needs, and a way to unload it. */
function companion(id = 'zenith-ecampus', name = 'eCampus') {
    const onUnload: Array<() => void> = [];
    return {
        manifest: { id, name },
        register: (cb: () => void) => onUnload.push(cb),
        unload: () => onUnload.splice(0).forEach((cb) => cb()),
    };
}

function host(over: Partial<ApiHost> = {}) {
    const sources = new Map<string, EventSource>();
    const h = {
        zenithVersion: '0.8.0',
        isModuleActive: vi.fn((id: string) => id === 'study' || id === 'tasks'),
        registerSource: vi.fn((s: EventSource) => {
            sources.set(s.id, s);
            return () => sources.delete(s.id);
        }),
        reschedule: vi.fn(),
        notify: vi.fn(),
        confirm: vi.fn(async () => true),
        resolveTaskTarget: vi.fn(async () => null),
        addTask: vi.fn(async (_folder: string, input: { title: string }) => ({
            filePath: 'Tasks/Inbox.md',
            line: `- [ ] ${input.title}`,
        })),
        setTaskStatus: vi.fn(async () => true),
        ...over,
    };
    return { h, sources };
}

const widgetIds = () => dashboardWidgets.getSnapshot().map((w) => w.id);

beforeEach(() => {
    resetZenithStore();
    for (const w of dashboardWidgets.getSnapshot()) dashboardWidgets.unregister(w.id);
});

describe('connecting', () => {
    it('gives one handle per plugin, with versions', () => {
        const api = new ZenithApi(host().h);
        const p = companion();
        const a = api.connect(p);
        expect(api.connect(p)).toBe(a);
        expect(a.owner).toBe('zenith-ecampus');
        expect(a.zenithVersion).toBe('0.8.0');
        expect(a.version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('refuses a plugin without an id', () => {
        const api = new ZenithApi(host().h);
        expect(() => api.connect({ manifest: { id: '', name: '' }, register: () => {} })).toThrow();
    });
});

describe('what a companion registers', () => {
    const widget = { id: 'today', title: 'Today', render: () => {} };

    it('is namespaced and grouped under the plugin', () => {
        const api = new ZenithApi(host().h);
        api.connect(companion()).ui.registerDashboardWidget(widget);
        const def = dashboardWidgets.getSnapshot().find((w) => w.id === 'ext.zenith-ecampus.today');
        expect(def?.group).toBe('eCampus');
        expect(def?.component).toBeTypeOf('function');
    });

    it('goes when the companion unloads', () => {
        const api = new ZenithApi(host().h);
        const p = companion();
        const z = api.connect(p);
        z.ui.registerDashboardWidget(widget);
        z.ui.registerNavAction({ id: 'open', label: 'eCampus', viewType: 'ecampus' });
        z.ui.registerSearchSource({ id: 'subjects', label: 'Subjects', items: () => [] });
        p.unload();
        expect(widgetIds()).not.toContain('ext.zenith-ecampus.today');
        expect(navActions.getSnapshot().map((a) => a.id)).not.toContain('ext.zenith-ecampus.open');
        expect(searchSources.getSnapshot().map((s) => s.id)).not.toContain('ext.zenith-ecampus.subjects');
        expect(z.alive).toBe(false);
    });

    it('goes when Zenith unloads, and the handle then does nothing', async () => {
        const api = new ZenithApi(host().h);
        const z = api.connect(companion());
        z.ui.registerDashboardWidget(widget);
        api.dispose();
        expect(widgetIds()).not.toContain('ext.zenith-ecampus.today');
        expect(z.tasks.list()).toEqual([]);
        z.ui.registerDashboardWidget(widget);
        expect(widgetIds()).not.toContain('ext.zenith-ecampus.today');
        await expect(z.tasks.create({ title: 'x' })).rejects.toThrow(/closed/);
    });

    it('can be taken back by hand, once', () => {
        const api = new ZenithApi(host().h);
        const dispose = api.connect(companion()).ui.registerDashboardWidget(widget);
        dispose();
        dispose();
        expect(widgetIds()).not.toContain('ext.zenith-ecampus.today');
    });

    it('keeps a failing search source from failing the panel', () => {
        const api = new ZenithApi(host().h);
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        api.connect(companion()).ui.registerSearchSource({
            id: 'broken',
            label: 'Broken',
            items: () => {
                throw new Error('boom');
            },
        });
        const src = searchSources.getSnapshot().find((s) => s.id === 'ext.zenith-ecampus.broken');
        expect(src?.items?.()).toEqual([]);
        spy.mockRestore();
    });
});

describe('events', () => {
    it('fire on a change and stop when unsubscribed', () => {
        const api = new ZenithApi(host().h);
        const cb = vi.fn();
        const off = api.connect(companion()).on('tasks-changed', cb);
        useZenithStore.getState().setTasks([{ id: 'a' } as unknown as Task]);
        expect(cb).toHaveBeenCalledTimes(1);
        off();
        useZenithStore.getState().setTasks([]);
        expect(cb).toHaveBeenCalledTimes(1);
    });

    it('stop when the companion unloads', () => {
        const api = new ZenithApi(host().h);
        const p = companion();
        const cb = vi.fn();
        api.connect(p).on('study-changed', cb);
        p.unload();
        useZenithStore.getState().updateSettings({ studyTwoWeeks: true });
        expect(cb).not.toHaveBeenCalled();
    });
});

describe('tasks', () => {
    const t: ZenithTask = {
        id: '1',
        title: 'Lab report',
        status: 'todo',
        completed: false,
        priority: 'none',
        tags: ['study', 'physics'],
        dueDate: '2026-12-20',
        filePath: 'Tasks/Inbox.md',
        lineNumber: 3,
        subtasks: [],
    };

    it('are filtered by status, tags and dates', () => {
        expect(matchesTaskFilter(t, { status: ['todo', 'done'], tags: ['#study'] })).toBe(true);
        expect(matchesTaskFilter(t, { tags: ['study', 'math'] })).toBe(false);
        expect(matchesTaskFilter(t, { dueFrom: '2026-12-21' })).toBe(false);
        expect(matchesTaskFilter(t, { dueTo: '2026-12-20' })).toBe(true);
    });

    it('are written only when they make sense', () => {
        expect(readNewTask({ title: '  ' })).toMatch(/title/);
        expect(readNewTask({ title: 'x', dueDate: '20.12.2026' })).toMatch(/YYYY-MM-DD/);
        expect(readNewTask({ title: 'x', dueTime: '10:00' })).toMatchObject({ dueTime: undefined });
        expect(
            readNewTask({ title: ' Pay  dorm ', priority: 'high', tags: ['#money', 'two words'] })
        ).toMatchObject({ title: 'Pay dorm', priority: 'high', tags: ['money'] });
        expect(readNewTask({ title: 'x', subtasks: ['one\n- [x] two', '  '] })).toMatchObject({
            subtasks: ['one - [x] two'],
        });
    });

    it('go into a note of the user’s naming only when it is a Markdown note', async () => {
        const { h } = host();
        const z = new ZenithApi(h).connect(companion());
        await expect(z.tasks.create({ title: 'x' }, { filePath: 'Board.canvas' })).rejects.toThrow(
            /Markdown/
        );
        expect(h.addTask).not.toHaveBeenCalled();

        await z.tasks.create({ title: 'x' }, { filePath: ' Study/Week.md ', heading: 'Todo' });
        expect(h.resolveTaskTarget).not.toHaveBeenCalled();
        expect(h.addTask).toHaveBeenCalledWith(expect.any(String), expect.anything(), {
            filePath: 'Study/Week.md',
            heading: 'Todo',
        });
    });

    it('go through Zenith’s writer, to where a typed one would', async () => {
        const { h } = host();
        const api = new ZenithApi(h);
        useZenithStore.getState().updateSettings({ tasksFolderPath: '10 Tasks' });
        const out = await api.connect(companion()).tasks.create({ title: 'Pay', dueDate: '2026-12-20' });
        expect(h.resolveTaskTarget).toHaveBeenCalled();
        expect(h.addTask).toHaveBeenCalledWith(
            '10 Tasks',
            expect.objectContaining({ title: 'Pay', dueDate: '2026-12-20' }),
            null
        );
        expect(out.line).toBe('- [ ] Pay');
    });
});

describe('notifications', () => {
    it('are namespaced, and put the plugin among the sources that can be muted', () => {
        const { h, sources } = host();
        const api = new ZenithApi(h);
        api.connect(companion()).notifications.notify({ key: 'grade:1', title: 'New grade: 5' });
        expect(sources.has('ext:zenith-ecampus')).toBe(true);
        expect(api.sourceLabel('ext:zenith-ecampus')).toBe('eCampus');
        expect(h.notify).toHaveBeenCalledWith(
            expect.objectContaining({
                key: 'ext:zenith-ecampus:grade:1',
                source: 'ext:zenith-ecampus',
                title: 'New grade: 5',
            }),
            false
        );
    });

    it('drop one with no title', () => {
        const { h } = host();
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        new ZenithApi(h).connect(companion()).notifications.notify({ key: 'k', title: ' ' });
        expect(h.notify).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it('come from a reminder source at their time, and a missed one only if asked', () => {
        const { h, sources } = host();
        const z = new ZenithApi(h).connect(companion());
        z.notifications.registerReminders({
            events: () => [{ key: 'kt:1', title: 'Checkpoint tomorrow', at: 1000 }],
            recordMissed: false,
        });
        const src = sources.get('ext:zenith-ecampus')!;
        const [event] = src.events(0, 2000);
        expect(event.key).toBe('ext:zenith-ecampus:kt:1');
        src.deliver(event, true);
        expect(h.notify).not.toHaveBeenCalled();
        src.deliver(event, false);
        expect(h.notify).toHaveBeenCalledTimes(1);
    });
});

describe('a proposed timetable', () => {
    const lesson = { day: 1, n: 1, subject: 'Physics', kind: 'lecture' as const };
    const bells = [{ n: 1, start: '08:00', end: '09:30' }];

    it('is compared by what the classes say, not by their ids', () => {
        const current = {
            schedule: readProposal({ bells, lessons: [lesson] }).schedule,
            twoWeeks: false,
            weekAnchor: '',
            termStart: '',
            termEnd: '',
        };
        const same = compareTimetables(current, readProposal({ bells, lessons: [lesson] }));
        expect(same).toEqual({ added: 0, removed: 0, bellsChanged: false, settingsChanged: false });
        const next = readProposal({
            bells,
            lessons: [{ ...lesson, room: '401' }, { ...lesson, day: 2, week: 1 }],
        });
        expect(next.twoWeeks).toBe(true);
        expect(compareTimetables(current, next)).toMatchObject({ added: 2, removed: 1, settingsChanged: true });
    });

    it('is saved only when the user agrees', async () => {
        const declined = host({ confirm: vi.fn(async () => false) });
        const z = new ZenithApi(declined.h).connect(companion());
        expect(await z.study.propose({ bells, lessons: [lesson] })).toBe('declined');
        expect(useZenithStore.getState().settings.studySchedule.lessons).toEqual([]);

        const agreed = host();
        const z2 = new ZenithApi(agreed.h).connect(companion('other', 'Other'));
        expect(await z2.study.propose({ bells, lessons: [lesson], termStart: '2026-09-01' })).toBe('applied');
        const s = useZenithStore.getState().settings;
        expect(s.studySchedule.lessons).toHaveLength(1);
        expect(s.studyTermStart).toBe('2026-09-01');
        expect(agreed.h.confirm).toHaveBeenCalledWith(
            expect.objectContaining({ body: expect.stringContaining('Other') })
        );
        expect(await z2.study.propose({ bells, lessons: [lesson] })).toBe('unchanged');
    });

    it('is not offered when it is empty, or while Study is off', async () => {
        const z = new ZenithApi(host().h).connect(companion());
        expect(await z.study.propose({ bells, lessons: [{ day: 9, subject: '' }] })).toBe('invalid');
        const off = new ZenithApi(host({ isModuleActive: () => false }).h).connect(companion('x', 'X'));
        expect(await off.study.propose({ bells, lessons: [lesson] })).toBe('module-off');
    });
});

describe('the published types', () => {
    it('are the ones the API is written against', () => {
        const root = resolve(__dirname, '..');
        const src = readFileSync(resolve(root, 'src/api/types.ts'), 'utf8').replace(/\r\n/g, '\n');
        const pub = readFileSync(resolve(root, 'types/zenith-api.d.ts'), 'utf8').replace(/\r\n/g, '\n');
        expect(pub).toBe(src);
    });
});
