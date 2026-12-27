// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Notice } from './mocks/obsidian';
import { resetZenithStore, useZenithStore } from '../src/store';
import {
    NotificationCenter,
    type NotificationDraft,
} from '../src/core/notifications/NotificationCenter';
import { DEFAULT_LIFE_MS } from '../src/core/notifications/notificationState';
import { ZenithNotice } from '../src/core/zenithNotice';
import type ZenithPlugin from '../src/main';

/** The few helpers Obsidian puts on the DOM that a notice is built with. */
beforeAll(() => {
    type Options = { cls?: string; text?: string; attr?: Record<string, string> };
    const make = function (this: Node, tag: string, o: Options = {}) {
        const el = document.createElement(tag);
        if (o.cls) el.className = o.cls;
        if (o.text) el.textContent = o.text;
        for (const [k, v] of Object.entries(o.attr ?? {})) el.setAttribute(k, v);
        this.appendChild(el);
        return el;
    };
    Object.assign(Node.prototype, {
        createEl: make,
        createDiv(this: Node, o?: Options) {
            return make.call(this, 'div', o);
        },
        createSpan(this: Node, o?: Options) {
            return make.call(this, 'span', o);
        },
        empty(this: Node) {
            this.textContent = '';
        },
        setText(this: Node, text: string) {
            this.textContent = text;
        },
        addClass(this: HTMLElement, name: string) {
            this.classList.add(name);
        },
    });
    vi.stubGlobal('createFragment', () => document.createDocumentFragment());
});

const root = () => (Notice.shown.at(-1) as DocumentFragment).firstElementChild as HTMLElement;
const press = (text: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent === text)!.click();

describe('a notice', () => {
    it('is one mark, the words and one button', () => {
        const run = vi.fn();
        const onPress = vi.fn();
        new ZenithNotice({
            mark: { icon: 'bell' },
            title: 'Stand-up',
            body: 'in 10 min',
            action: { label: 'Done', run },
            onPress,
        });
        expect(root().getAttribute('role')).toBe('status');
        expect(root().querySelectorAll('button')).toHaveLength(1);
        press('Done');
        expect(run).toHaveBeenCalledOnce();
        // The button is not the notice: pressing it opens nothing.
        expect(onPress).not.toHaveBeenCalled();
        root().click();
        expect(onPress).toHaveBeenCalledOnce();
    });

    it('turns its ring rather than drawing another', () => {
        const notice = new ZenithNotice({ mark: { ring: 0.1, text: '10' }, title: 'Syncing' });
        const ring = root().querySelector('.zenith-note__ring');
        notice.set({ mark: { ring: 0.6, text: '60' }, body: '6 / 10' });
        expect(root().querySelector('.zenith-note__ring')).toBe(ring);
        expect(root().querySelector('.zenith-note__inside')?.textContent).toBe('60');
        expect(root().querySelector('.zenith-note__body')?.textContent).toBe('6 / 10');
    });
});

describe('what the center keeps', () => {
    let center: NotificationCenter;
    const now = () => Date.now();
    const draft = (over: Partial<NotificationDraft> = {}): NotificationDraft => ({
        key: 'k',
        source: 'tasks',
        title: 'Call Anna',
        at: now(),
        ...over,
    });
    const records = () => useZenithStore.getState().notifications.records;

    beforeEach(() => {
        resetZenithStore();
        Notice.shown = [];
        useZenithStore.getState().updateSettings({ notifyQuietFrom: -1, notifyQuietTo: -1 });
        center = new NotificationCenter({ app: {} } as unknown as ZenithPlugin);
    });

    it('shows a passing word and does not keep it', () => {
        center.notify(draft({ passing: true }), false);
        expect(Notice.shown).toHaveLength(1);
        expect(records()).toEqual([]);
    });

    it('keeps a passing word that was not allowed to show, for a few hours', () => {
        useZenithStore.getState().updateSettings({ notifyMuted: ['tasks'] });
        const at = now();
        center.notify(draft({ passing: true, at }), false);
        expect(Notice.shown).toHaveLength(0);
        expect(records()[0].until).toBe(at + 3 * 3600_000);
        // Late, it is not news at all.
        center.notify(draft({ passing: true, key: 'late' }), true);
        expect(records()).toHaveLength(1);
    });

    it('keeps nothing whose time was already over', () => {
        center.notify(draft({ at: now() - 7200_000, until: now() - 3600_000 }), true);
        expect(Notice.shown).toHaveLength(0);
        expect(records()).toEqual([]);
    });

    it('gives what did not say its time three days', () => {
        const at = now();
        center.notify(draft({ at }), false);
        expect(records()[0].until).toBe(at + DEFAULT_LIFE_MS);
    });

    it('counts down in the notice and not in the list', () => {
        center.notify(draft({ body: 'in 10 min', kept: { body: 'at 16:00' } }), false);
        expect(root().querySelector('.zenith-note__body')?.textContent).toBe('in 10 min');
        expect(records()[0].body).toBe('at 16:00');
    });

    it('asks the source whether the thing is dealt with, and whether it can be', () => {
        let ready = false;
        let ticked = false;
        center.registerActions('tasks', {
            complete: () => Promise.resolve(true),
            ready: () => ready,
            settled: () => ticked,
        });
        center.notify(draft({ completable: true }), false);
        const [record] = records();
        expect(center.canComplete(record)).toBe(false);
        ready = true;
        expect(center.canComplete(record)).toBe(true);
        expect(center.settled(record)).toBe(false);
        ticked = true;
        expect(center.settled(record)).toBe(true);
    });
});
