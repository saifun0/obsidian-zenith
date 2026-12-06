import { useCallback, useRef } from 'react';

/**
 * Callback ref that turns a vertical mouse wheel into horizontal scrolling on
 * the attached element — a PC wheel only scrolls vertically, so a sideways
 * strip (weather's hours, the library's Continue shelf) wouldn't move
 * otherwise, and with its scrollbar hidden there is nothing else to grab. At
 * either end the wheel is let go, so the page still scrolls past a strip the
 * pointer happens to rest on. A native, non-passive listener (so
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
        el.addEventListener('wheel', onWheel, { passive: false });
        cleanup.current = () => el.removeEventListener('wheel', onWheel);
    }, []);
}
