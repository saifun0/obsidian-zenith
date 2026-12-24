import { describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import { extendNewMenu, type NewMenuItem } from '../src/core/newMenu';

/** Zenith's line in the "+" menu a phone keeps by the thumb. */

interface Line {
    title?: string;
    section?: string;
    run?: () => void;
}
class FakeMenu {
    lines: Line[] = [];
    sections: string[] = [];
    addSections(sections: string[]) {
        this.sections = sections;
        return this;
    }
    addItem(fill: (item: unknown) => void) {
        const line: Line = {};
        const item = {
            setTitle: (v: string) => ((line.title = v), item),
            setIcon: () => item,
            setSection: (v: string) => ((line.section = v), item),
            onClick: (v: () => void) => ((line.run = v), item),
        };
        fill(item);
        this.lines.push(line);
        return this;
    }
}

function setup(view: string) {
    class Navbar {
        createNewMenu() {
            return new FakeMenu().addItem((item) => (item as FakeItem).setTitle('Note'));
        }
    }
    type FakeItem = { setTitle: (v: string) => unknown };
    const mobileNavbar = new Navbar();
    const app = {
        mobileNavbar,
        workspace: { getMostRecentLeaf: () => ({ view: { getViewType: () => view } }) },
    } as unknown as App;
    return { app, open: () => mobileNavbar.createNewMenu(), mobileNavbar };
}
const task = (over: Partial<NewMenuItem> = {}): NewMenuItem => ({
    title: () => 'Task',
    icon: 'lucide-circle-check',
    offered: () => true,
    run: vi.fn(),
    ...over,
});

describe('the "+" menu', () => {
    it('offers a task, nearest the thumb in a Zenith view and after the rest elsewhere', () => {
        const zenith = setup('zenith-tasks');
        extendNewMenu(zenith.app, [task()]);
        expect(zenith.open().lines.map((l) => l.title)).toEqual(['Note', 'Task']);
        expect(zenith.open().sections).toEqual(['zenith-new', '']);

        const note = setup('markdown');
        extendNewMenu(note.app, [task()]);
        expect(note.open().sections).toEqual(['', 'zenith-new']);
    });

    it('leaves the menu as it was while the module is off, and once taken out', () => {
        const { app, open, mobileNavbar } = setup('zenith-tasks');
        let on = false;
        const remove = extendNewMenu(app, [task({ offered: () => on })]);
        expect(open().lines).toHaveLength(1);
        on = true;
        expect(open().lines).toHaveLength(2);
        remove();
        expect(open().lines).toHaveLength(1);
        expect(Object.keys(mobileNavbar)).toEqual([]);
    });

    it('does not touch a wrapper put over it since', () => {
        const { app, mobileNavbar } = setup('zenith-tasks');
        const remove = extendNewMenu(app, [task()]);
        const theirs = vi.fn();
        mobileNavbar.createNewMenu = theirs;
        remove();
        expect(mobileNavbar.createNewMenu).toBe(theirs);
    });

    it('does nothing where Obsidian has no such bar', () => {
        expect(() => extendNewMenu({ workspace: {} } as unknown as App, [task()])()).not.toThrow();
    });
});
