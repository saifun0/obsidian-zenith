import { useLayoutEffect, useState, type RefObject } from 'react';

/** Track an element's content width (0 until first measure). */
export function useElementWidth<T extends HTMLElement>(ref: RefObject<T>): number {
    const [width, setWidth] = useState(0);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        setWidth(el.getBoundingClientRect().width);
        const ro = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width ?? 0;
            setWidth((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [ref]);

    return width;
}
