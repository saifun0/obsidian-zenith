import { useContext, useEffect, useId, useLayoutEffect, useState } from 'react';
import { AppContext } from './AppContext';
import type { ViewActionGroup } from '../core/viewMenu';

/**
 * Offer these actions to the "…" menu Obsidian draws over the view.
 *
 * Answers whether they went there. If not — a desktop, a tablet, a theme that
 * hides the header, a part of a page drawn outside a view — the caller keeps
 * its own marks.
 */
export function useViewActions(groups: ViewActionGroup[]): boolean {
    const menu = useContext(AppContext)?.menu;
    const source = useId();
    const [taken, setTaken] = useState(() => menu?.available() ?? false);

    useLayoutEffect(() => {
        if (!menu) return;
        const check = () => setTaken(menu.available());
        check();
        return menu.onChange(check);
    }, [menu]);

    // Every render: the actions close over it. Cheap — the menu is only told
    // when what it would read has changed.
    useEffect(() => {
        menu?.set(source, taken ? groups : []);
    });
    useEffect(() => () => menu?.set(source, []), [menu, source]);

    return taken;
}
