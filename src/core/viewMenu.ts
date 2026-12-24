import { ItemView, Platform, type Menu } from 'obsidian';

/**
 * A view's own actions, in the menu Obsidian draws for it.
 *
 * On a phone Obsidian puts a header over every view — with its native interface
 * the system draws it — and that header ends in a "…" menu. The row of small
 * marks Zenith kept under it was a second toolbar a thumb's width below the
 * first. There the marks are lines of that menu instead, named in words; on a
 * desktop and a tablet they stay on the page.
 */
export interface ViewAction {
    id: string;
    title: string;
    /** A Lucide icon by name, as Obsidian's menus take it. */
    icon?: string;
    checked?: boolean;
    disabled?: boolean;
    run: () => void;
}

/** Actions that stand together in the menu, under a heading if they need one. */
export interface ViewActionGroup {
    id: string;
    label?: string;
    actions: ViewAction[];
}

/** Obsidian's own, not in the published typings; each is used only if it is there. */
interface SectionedMenu {
    addSections?: (sections: string[], after?: string) => unknown;
}
interface MoreButton {
    setMenuVersion?: (version: string) => unknown;
}

/** Write the groups into a menu of Zenith's own, a rule between them. */
export function fillMenu(menu: Menu, groups: ViewActionGroup[]): void {
    groups
        .filter((group) => group.actions.length > 0)
        .forEach((group, i) => {
            if (i > 0) menu.addSeparator();
            addGroup(menu, group);
        });
}

function addGroup(
    menu: Menu,
    group: ViewActionGroup,
    section?: string,
    run: (action: ViewAction) => void = (action) => action.run()
): void {
    if (group.label) {
        const label = group.label;
        menu.addItem((item) => {
            item.setTitle(label).setIsLabel(true);
            if (section) item.setSection(section);
        });
    }
    for (const action of group.actions) {
        menu.addItem((item) => {
            item.setTitle(action.title).onClick(() => run(action));
            if (action.icon) item.setIcon(action.icon);
            if (action.checked !== undefined) item.setChecked(action.checked);
            if (action.disabled) item.setDisabled(true);
            if (section) item.setSection(section);
        });
    }
}

const drawn = (el: Element | null | undefined): boolean =>
    !!el && getComputedStyle(el).display !== 'none';

export class ViewMenu {
    private readonly sources = new Map<string, ViewActionGroup[]>();
    private version = '';

    constructor(private readonly view: ItemView) {}

    /**
     * Whether there is a "…" to put them in: a phone, and a header no theme has
     * taken away. Without it the marks have to stay on the page.
     */
    available(): boolean {
        if (!Platform.isPhone) return false;
        const header = this.view.containerEl.querySelector(':scope > .view-header');
        return drawn(header) && drawn(header?.querySelector('.view-actions'));
    }

    /** Hear of a theme or snippet that may have hidden or shown the header. */
    onChange(listener: () => void): () => void {
        const { workspace } = this.view.app;
        const ref = workspace.on('css-change', listener);
        return () => workspace.offref(ref);
    }

    /** The actions one part of the view offers, replacing what it offered before. */
    set(source: string, groups: ViewActionGroup[]): void {
        if (groups.length) this.sources.set(source, groups);
        else this.sources.delete(source);
        this.announce();
    }

    fill(menu: Menu): void {
        const groups = this.groups();
        const section = (group: ViewActionGroup) => `zenith-${group.id}`;
        // Ahead of what Obsidian says about the tab itself.
        (menu as unknown as SectionedMenu).addSections?.(groups.map(section), 'file');
        for (const group of groups) {
            addGroup(menu, group, section(group), (action) => this.run(group.id, action));
        }
    }

    private groups(): ViewActionGroup[] {
        return [...this.sources.values()].flat().filter((group) => group.actions.length > 0);
    }

    /**
     * The action as it is now. The system builds its menu ahead of the tap, so
     * the one tapped may belong to a render long gone.
     */
    private run(group: string, action: ViewAction): void {
        const now = this.groups()
            .find((g) => g.id === group)
            ?.actions.find((a) => a.id === action.id);
        (now ?? action).run();
    }

    /**
     * Tell the native header its menu reads differently now. It keeps the menu
     * it has built until the button's version changes, and would go on showing
     * the tick on the old sort.
     */
    private announce(): void {
        const version = JSON.stringify(
            this.groups().map((g) => [
                g.label,
                g.actions.map((a) => [a.id, a.title, a.checked, a.disabled]),
            ])
        );
        if (version === this.version) return;
        this.version = version;
        const { moreButton } = this.view as unknown as { moreButton?: MoreButton };
        moreButton?.setMenuVersion?.(`zenith:${version}`);
    }
}

/** A view whose page can hand its actions to Obsidian's "…" menu. */
export abstract class ZenithItemView extends ItemView {
    readonly zenithMenu = new ViewMenu(this);

    onPaneMenu(menu: Menu, source: string): void {
        super.onPaneMenu(menu, source);
        if (source === 'more-options') this.zenithMenu.fill(menu);
    }
}
