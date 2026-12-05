import type { Menu } from 'obsidian';
import type React from 'react';

/**
 * Open a menu where the gesture that asked for it happened.
 *
 * `showAtMouseEvent` takes the pointer's position from the event, and a click
 * made with the keyboard — Enter or Space on a focused button — has none: it
 * reports (0, 0), and the menu opened in the window's top-left corner, far
 * from the button it belongs to. Such a click is placed under its button
 * instead.
 */
export function showMenuAt(menu: Menu, e: MouseEvent | React.MouseEvent): void {
    const native = 'nativeEvent' in e ? e.nativeEvent : e;
    const fromKeyboard = native.detail === 0 && native.clientX === 0 && native.clientY === 0;
    const el = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    if (fromKeyboard && el) {
        const r = el.getBoundingClientRect();
        menu.showAtPosition({ x: r.left, y: r.bottom }, el.ownerDocument);
        return;
    }
    menu.showAtMouseEvent(native);
}
