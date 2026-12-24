import { useLayoutEffect, useRef, type RefObject } from 'react';
import { DUR, EASE } from '../../../core/motion';

/** Where a row stood, and in which part of the list. */
interface Spot {
    top: number;
    part: string;
    el: HTMLElement;
}

const MOTION_ID = 'zenith-row-motion';

/** The rows of a list by name: its direct children that carry `data-row`. */
function spots(list: HTMLElement): Map<string, Spot> {
    const out = new Map<string, Spot>();
    for (const el of Array.from(list.children) as HTMLElement[]) {
        const name = el.dataset.row;
        if (!name) continue;
        // Against the list, not the page: scrolling is not a move.
        const top = el.offsetParent === list ? el.offsetTop : el.offsetTop - list.offsetTop;
        out.set(name, { top, part: el.dataset.part ?? '', el });
    }
    return out;
}

/** How far a row still is from its place, when it was already on its way. */
function drift(el: HTMLElement): number {
    const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform);
    return m ? Number(m[1].split(',')[5]) || 0 : 0;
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
 * @param layout What the list shows, as a string: rows move when it changes,
 *   and only then — typing in a row's note, which makes it taller, is not a move.
 * @param folded Names now behind the fold, which is the row marked `data-fold`.
 */
export function useRowMotion(
    ref: RefObject<HTMLElement | null>,
    layout: string,
    folded?: ReadonlySet<string>
): void {
    const drawn = useRef(layout);
    const before = useRef<Map<string, Spot> | null>(null);

    // While this renders the page is still the old one: the only moment the
    // old places can be read, whatever has grown or shrunk since the last time.
    if (drawn.current !== layout) {
        drawn.current = layout;
        if (ref.current) before.current = spots(ref.current);
    }

    useLayoutEffect(() => {
        const was = before.current;
        const list = ref.current;
        before.current = null;
        if (!was || !list || typeof list.animate !== 'function') return;
        if (list.ownerDocument.body.classList.contains('zenith-no-motion')) return;

        const now = spots(list);
        for (const [name, { el, top, part }] of now) {
            const old = was.get(name);
            if (!old) {
                el.animate(
                    [
                        { opacity: 0, transform: 'translateY(-6px)' },
                        { opacity: 1, transform: 'none' },
                    ],
                    { duration: DUR.base, easing: EASE.settle }
                );
                continue;
            }
            const from = old.top + drift(el) - top;
            const running = el.getAnimations().filter((a) => a.id === MOTION_ID);
            if (Math.abs(from) < 1 && running.length === 0) continue;
            for (const a of running) a.cancel();
            const far = old.part !== part;
            const move = el.animate(
                [{ transform: `translateY(${from}px)` }, { transform: 'none' }],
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

        const fold = list.querySelector<HTMLElement>('[data-fold]');
        if (!fold || !folded) return;
        for (const [name, old] of was) {
            if (now.has(name) || !folded.has(name) || old.part === 'done') continue;
            const ghost = old.el;
            ghost.dataset.flying = '';
            delete ghost.dataset.row;
            ghost.setAttribute('aria-hidden', 'true');
            ghost.setCssStyles({
                position: 'absolute',
                insetInline: '0',
                top: `${old.top}px`,
                pointerEvents: 'none',
            });
            list.appendChild(ghost);
            ghost.animate(
                [
                    { transform: 'none', opacity: 0.9 },
                    { transform: `translateY(${fold.offsetTop - old.top}px)`, opacity: 0 },
                ],
                { duration: DUR.slow, easing: EASE.exit, fill: 'forwards' }
            ).onfinish = () => ghost.remove();
        }
    });
}
