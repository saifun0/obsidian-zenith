import { useCallback, useRef } from 'react';

/**
 * Callback ref that turns a vertical mouse wheel into horizontal scrolling on
 * the attached element — a PC wheel only scrolls vertically, so a sideways
 * strip (weather's hours, the library's Continue shelf) wouldn't move
 * otherwise, and with its scrollbar hidden there is nothing else to grab. At
 * either end the wheel is let go, so the page still scrolls past a strip the
 * pointer happens to rest on.
 *
 * It also says which way there is more: `data-more` on the element is `start`,
 * `end` or `both`, and the stylesheet fades that edge out (utilities.css). A
 * strip cut clean at the edge of the page looked like the end of it. A native, non-passive listener (so
 * `preventDefault` works) attaches only while the element is mounted.
 */
export function useHorizontalWheelRef() {
    const cleanup = useRef<(() => void) | null>(null);
    return useCallback((el: HTMLDivElement | null) => {
        cleanup.current?.();
        cleanup.current = null;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            if (e.deltaX !== 0 || e.deltaY === 0) return; // already horizontal (trackpad)
            const max = el.scrollWidth - el.clientWidth;
            if (max <= 0) return; // nothing to scroll
            if (e.deltaY < 0 ? el.scrollLeft <= 0 : el.scrollLeft >= max - 1) return;
            el.scrollLeft += e.deltaY;
            e.preventDefault();
        };
        const mark = () => {
            const max = el.scrollWidth - el.clientWidth;
            // Right to left the offset runs from zero down into the negative.
            const at = Math.abs(el.scrollLeft);
            const start = max > 1 && at > 1;
            const end = max > 1 && at < max - 1;
            const more = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
            if (more) el.dataset.more = more;
            else delete el.dataset.more;
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        el.addEventListener('scroll', mark, { passive: true });
        const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark);
        ro?.observe(el);
        // The strip keeps its size while its contents come and go.
        const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(mark);
        mo?.observe(el, { childList: true });
        mark();
        cleanup.current = () => {
            el.removeEventListener('wheel', onWheel);
            el.removeEventListener('scroll', mark);
            ro?.disconnect();
            mo?.disconnect();
        };
    }, []);
}
