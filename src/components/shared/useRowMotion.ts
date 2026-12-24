import { useLayoutEffect, useRef, type RefObject } from 'react';
import { DUR, EASE } from '../../core/motion';

/** Where a row was seen, against its list, and in which part of the list. */
interface Spot {
    x: number;
    y: number;
    width: number;
    part: string;
    el: HTMLElement;
}

export interface RowMotionOptions {
    /** Rows now behind a fold, each with the name of the row it flies to and fades in. */
    folded?: ReadonlyMap<string, string>;
    /** Rows that have left the list for good, and fade where they stood. */
    leaving?: ReadonlySet<string>;
    /** What page of the thing this is: a page being turned is not rows moving. */
    scene?: string;
}

const MOTION_ID = 'zenith-row-motion';

/** The rows of a list by name: what carries `data-row`, short of a list within it. */
function rowsOf(list: HTMLElement): HTMLElement[] {
    return Array.from(list.querySelectorAll<HTMLElement>('[data-row]')).filter(
        (el) => el.closest('[data-rows]') === list
    );
}

function spots(list: HTMLElement): Map<string, Spot> {
    // Against the list, not the page: scrolling is not a move.
    const base = list.getBoundingClientRect();
    const out = new Map<string, Spot>();
    for (const el of rowsOf(list)) {
        const name = el.dataset.row;
        if (!name) continue;
        const box = el.getBoundingClientRect();
        out.set(name, {
            x: box.left - base.left,
            y: box.top - base.top,
            width: box.width,
            part: el.dataset.part ?? '',
            el,
        });
    }
    return out;
}

/**
 * Rows that travel to their new places instead of being found there.
 *
 * The list is laid out by React as ever; each row then starts from where it
 * was and moves to where it is. One that went from what is open to what is
 * done — or back — goes over the others and takes longer, so the eye can
 * follow it down. When what is done is folded away there is no row to arrive,
 * so the old one flies to the fold and fades there.
 *
 * Rows are named by `data-row`, at any depth under the list, and `data-part`
 * says which part they are in. A name has to outlast the move: a task's line
 * in its note does not, when a line goes in above it.
 *
 * @param layout What the list shows, as a string: rows move when it changes,
 *   and only then — typing in a row's note, which makes it taller, is not a move.
 */
export function useRowMotion(
    ref: RefObject<HTMLElement | null>,
    layout: string,
    { folded, leaving, scene = '' }: RowMotionOptions = {}
): void {
    const drawn = useRef({ layout, scene });
    const before = useRef<Map<string, Spot> | null>(null);

    // While this renders the page is still the old one: the only moment the
    // old places can be read, whatever has grown or shrunk since the last time.
    if (drawn.current.layout !== layout || drawn.current.scene !== scene) {
        const turned = drawn.current.scene !== scene;
        drawn.current = { layout, scene };
        if (ref.current && !turned) before.current = spots(ref.current);
    }

    useLayoutEffect(() => {
        const was = before.current;
        const list = ref.current;
        before.current = null;
        if (!list) return;
        list.dataset.rows = '';
        if (!was || typeof list.animate !== 'function') return;
        if (list.ownerDocument.body.classList.contains('zenith-no-motion')) return;

        // Rows still on their way were read where they were seen; where they
        // are going is read with nothing holding them back.
        for (const el of rowsOf(list))
            for (const a of el.getAnimations()) if (a.id === MOTION_ID) a.cancel();

        const now = spots(list);
        const screen = list.ownerDocument.defaultView?.innerHeight ?? 0;
        const top = list.getBoundingClientRect().top;
        /** Whether a row standing at `y` in the list is on the screen, or nearly. */
        const seen = (y: number) => y + top > -screen / 4 && y + top < screen * 1.25;

        for (const [name, { el, x, y, part }] of now) {
            const old = was.get(name);
            if (!old) {
                if (!seen(y)) continue;
                el.animate(
                    [
                        { opacity: 0, transform: 'translateY(-6px)' },
                        { opacity: 1, transform: 'none' },
                    ],
                    { duration: DUR.base, easing: EASE.settle, id: MOTION_ID }
                );
                continue;
            }
            if (!seen(y) && !seen(old.y)) continue;
            const dx = old.x - x;
            // From no further than the screen's edge: a row that comes from a
            // long way off would otherwise pass in a blur.
            const dy = Math.max(-screen, Math.min(screen, old.y - y));
            if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
            const far = old.part !== part;
            const move = el.animate(
                [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
                {
                    duration: far ? DUR.draw : DUR.slow,
                    easing: EASE.standard,
                    id: MOTION_ID,
                }
            );
            if (far) {
                el.dataset.flying = '';
                move.onfinish = move.oncancel = () => delete el.dataset.flying;
            }
        }

        for (const [name, old] of was) {
            if (now.has(name) || !seen(old.y)) continue;
            // React has the node on the page still, drawing something else.
            if (old.el.isConnected) continue;
            const to = folded?.get(name);
            const fold = to !== undefined && old.part !== 'done' ? now.get(to) : undefined;
            if (!fold && !leaving?.has(name)) continue;
            const ghost = old.el;
            if (fold) ghost.dataset.flying = '';
            delete ghost.dataset.row;
            ghost.setAttribute('aria-hidden', 'true');
            ghost.setCssStyles({
                position: 'absolute',
                left: `${old.x}px`,
                top: `${old.y}px`,
                width: `${old.width}px`,
                margin: '0',
                pointerEvents: 'none',
            });
            list.appendChild(ghost);
            ghost.animate(
                [
                    { transform: 'none', opacity: 0.9 },
                    {
                        transform: fold ? `translateY(${fold.y - old.y}px)` : 'none',
                        opacity: 0,
                    },
                ],
                {
                    duration: fold ? DUR.slow : DUR.fast,
                    easing: EASE.exit,
                    fill: 'forwards',
                }
            ).onfinish = () => ghost.remove();
        }
    });
}
