import { describe, expect, it, vi } from 'vitest';
import type { ItemView, Menu } from 'obsidian';

vi.mock('obsidian', () => ({ ItemView: class {}, Platform: { isPhone: true } }));

import { ViewMenu, fillMenu, type ViewActionGroup } from '../src/core/viewMenu';

/** A menu that writes down what it was given. */
class Recorder {
    lines: string[] = [];
    sections: string[] = [];
    clicks: Array<() => void> = [];
    addItem(build: (item: unknown) => void): this {
        const said: Record<string, unknown> = {};
        const item: unknown = new Proxy(
            {},
            { get: (_, key) => (value: unknown) => ((said[String(key)] = value), item) }
        );
        build(item);
        const mark = said.setIsLabel ? '# ' : said.setChecked ? '✓ ' : '';
        this.lines.push(`${mark}${String(said.setTitle)}`);
        if (said.onClick) {
            this.clicks.push(said.onClick as () => void);
        }
        return this;
    }
    addSeparator(): this {
        this.lines.push('—');
        return this;
    }
    addSections(sections: string[]): void {
        this.sections = sections;
    }
}

const sorted = (by: string, run = () => {}): ViewActionGroup[] => [
    { id: 'page', actions: [{ id: 'search', title: 'Search', run }] },
    { id: 'none', label: 'Nothing here', actions: [] },
    {
        id: 'sort',
        label: 'Sort',
        actions: ['date', 'name'].map((id) => ({ id, title: id, checked: id === by, run })),
    },
];

describe("a view's actions in Obsidian's menu", () => {
    it('stand in groups, an empty one left out with its heading', () => {
        const menu = new Recorder();
        fillMenu(menu as unknown as Menu, sorted('date'));
        expect(menu.lines).toEqual(['Search', '—', '# Sort', '✓ date', 'name']);
    });

    it('go ahead of what Obsidian adds, each group a section', () => {
        const view = new ViewMenu({} as ItemView);
        view.set('a', sorted('name'));
        const menu = new Recorder();
        view.fill(menu as unknown as Menu);
        expect(menu.sections).toEqual(['zenith-page', 'zenith-sort']);
        expect(menu.lines).toEqual(['Search', '# Sort', 'date', '✓ name']);
    });

    it('do what they do now, from a menu built a while ago', () => {
        const before = vi.fn();
        const after = vi.fn();
        const view = new ViewMenu({} as ItemView);
        view.set('a', sorted('date', before));
        const menu = new Recorder();
        view.fill(menu as unknown as Menu);
        view.set('a', sorted('date', after));
        menu.clicks[0]();
        expect(before).not.toHaveBeenCalled();
        expect(after).toHaveBeenCalledOnce();
    });

    it('tell the native header only when the menu would read differently', () => {
        const setMenuVersion = vi.fn();
        const view = new ViewMenu({ moreButton: { setMenuVersion } } as unknown as ItemView);
        view.set('a', sorted('date'));
        view.set('a', sorted('date'));
        expect(setMenuVersion).toHaveBeenCalledTimes(1);
        view.set('a', sorted('name'));
        expect(setMenuVersion).toHaveBeenCalledTimes(2);
    });
});
