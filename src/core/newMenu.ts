import type { App, Menu } from 'obsidian';

/**
 * Zenith's own lines in a phone's "+" menu.
 *
 * On a phone Obsidian keeps a "+" by the thumb, and it offers what Obsidian
 * makes: a note, a base, a canvas. What is written down most in Zenith belongs
 * in the same place rather than behind a button of its own.
 *
 * The menu is not in the published API: Obsidian builds it in
 * `mobileNavbar.createNewMenu()`, whether it or the system draws it, and that
 * one method is wrapped. Where it is not there — another version, Android's
 * native bar, which takes its list from elsewhere — the "+" stays Obsidian's.
 */
export interface NewMenuItem {
    title: () => string;
    /** A Lucide icon by name, as Obsidian's menus take it. */
    icon: string;
    /** Whether it is offered now: its module may be off. */
    offered: () => boolean;
    run: () => void;
}

/** Obsidian's, not in the published typings; each is used only if it is there. */
interface Navbar {
    createNewMenu?: () => Menu;
}
interface SectionedMenu {
    addSections?: (sections: string[]) => unknown;
}

const SECTION = 'zenith-new';

/** Add the items to the "+" menu; returns what takes them out again. */
export function extendNewMenu(app: App, items: NewMenuItem[]): () => void {
    const navbar = (app as unknown as { mobileNavbar?: Navbar | null }).mobileNavbar;
    const original = navbar?.createNewMenu;
    if (!navbar || typeof original !== 'function') return () => {};

    const extended = function (this: Navbar): Menu {
        const menu = original.call(this);
        try {
            const offered = items.filter((item) => item.offered());
            if (offered.length === 0) return menu;
            // The first line is the one nearest the thumb. In a Zenith view that
            // is Zenith's; anywhere else a new note stays where it was.
            const type = app.workspace.getMostRecentLeaf()?.view.getViewType();
            const order = type?.startsWith('zenith-') ? [SECTION, ''] : ['', SECTION];
            (menu as unknown as SectionedMenu).addSections?.(order);
            for (const { title, icon, run } of offered)
                menu.addItem((item) =>
                    item.setTitle(title()).setIcon(icon).setSection(SECTION).onClick(run)
                );
        } catch (err) {
            // Obsidian's own lines are worth more than ours.
            console.error('Zenith: could not add to the "+" menu:', err);
        }
        return menu;
    };
    const own = Object.prototype.hasOwnProperty.call(navbar, 'createNewMenu');
    navbar.createNewMenu = extended;
    return () => {
        // Another plugin may have wrapped it since; ours then stays under theirs.
        if (navbar.createNewMenu !== extended) return;
        if (own) navbar.createNewMenu = original;
        else delete navbar.createNewMenu;
    };
}
