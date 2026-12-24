// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Modal } from '../src/components/shared/Modal';

/**
 * A dialog takes the focus once, when it opens.
 *
 * It used to take it on every render. The effect that focuses the first field
 * named `onClose` as a dependency, and nearly every caller passes an arrow
 * written in place — a new function each time the form re-renders, which is
 * each keystroke. Typing in a tag, a note or a subtask of the task editor sent
 * the cursor back to the title after every character.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Two things Obsidian adds to the page that the dialog leans on.
(globalThis as { activeDocument?: Document }).activeDocument = document;
(
    HTMLElement.prototype as { setCssStyles?: (styles: Record<string, string>) => void }
).setCssStyles = function (this: HTMLElement, styles: Record<string, string>) {
    Object.assign(this.style, styles);
};

let host: HTMLElement;
let root: Root;

/** Past the dialog's own `setTimeout(…, 0)`. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));

function dialog(onClose: () => void): React.ReactElement {
    return React.createElement(
        Modal,
        { title: 'Dialog', onClose },
        React.createElement('textarea', { 'data-field': 'title' }),
        React.createElement('input', { 'data-field': 'tag' })
    );
}

const field = (name: string) => document.querySelector<HTMLElement>(`[data-field="${name}"]`);

describe('Modal', () => {
    beforeEach(() => {
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it('leaves the fields alone when asked to, and still holds the keys', async () => {
        const onClose = vi.fn();
        act(() =>
            root.render(
                React.createElement(
                    Modal,
                    { title: 'Dialog', onClose, quietStart: true },
                    React.createElement('textarea', { 'data-field': 'title' })
                )
            )
        );
        await settle();
        expect(document.activeElement?.className).toContain('zenith-dialog__panel');
    });

    it('focuses the first field when it opens', async () => {
        act(() => root.render(dialog(() => {})));
        await settle();
        expect(document.activeElement).toBe(field('title'));
    });

    it('leaves the focus where it is when the form re-renders', async () => {
        act(() => root.render(dialog(() => {})));
        await settle();

        field('tag')?.focus();
        expect(document.activeElement).toBe(field('tag'));

        // What a keystroke does: the parent renders again and hands over a
        // new `onClose`.
        act(() => root.render(dialog(() => {})));
        await settle();

        expect(document.activeElement).toBe(field('tag'));
    });

    it('closes with the latest onClose, not the one it opened with', async () => {
        const first = vi.fn();
        const latest = vi.fn();
        act(() => root.render(dialog(first)));
        act(() => root.render(dialog(latest)));
        await settle();

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });

        expect(latest).toHaveBeenCalledTimes(1);
        expect(first).not.toHaveBeenCalled();
    });

    // The dialog stops its keys at its root so they do not bubble through
    // React to whatever drew it. That stopped the page's copy too, short of the
    // window the dialog listened on: Escape pressed in a field closed nothing.
    it('closes on Escape pressed in one of its fields', async () => {
        const onClose = vi.fn();
        act(() => root.render(dialog(onClose)));
        await settle();

        act(() => {
            field('title')?.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
            );
        });

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('keeps its keys from whatever drew it', async () => {
        const rowKey = vi.fn();
        act(() =>
            root.render(
                React.createElement(
                    'div',
                    { onKeyDown: rowKey },
                    dialog(() => {})
                )
            )
        );
        await settle();

        act(() => {
            field('tag')?.dispatchEvent(
                new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
            );
        });

        expect(rowKey).not.toHaveBeenCalled();
    });
});

/**
 * Closing from inside plays the exit first. The dialog says it is leaving,
 * waits as long as the stylesheet's exit takes, and only then tells the caller
 * to unmount it — once, however many times it was asked on the way out.
 */
describe('Modal leaving', () => {
    let realStyle: typeof window.getComputedStyle;

    beforeEach(() => {
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        realStyle = window.getComputedStyle;
        // happy-dom computes no animation; stand in for the stylesheet's exit.
        window.getComputedStyle = ((el: Element) => {
            const style = realStyle(el);
            const leaving = (el as HTMLElement).closest?.('.zenith-dialog.is-leaving');
            return new Proxy(style, {
                get: (target, key) =>
                    key === 'animationDuration'
                        ? leaving
                            ? '0.14s'
                            : '0s'
                        : Reflect.get(target, key),
            });
        }) as typeof window.getComputedStyle;
    });

    afterEach(() => {
        window.getComputedStyle = realStyle;
        act(() => root.unmount());
        host.remove();
    });

    it('plays its exit before it asks to be closed', async () => {
        const onClose = vi.fn();
        act(() => root.render(dialog(onClose)));
        await settle();

        act(() => {
            document.querySelector<HTMLElement>('.zenith-dialog__close')?.click();
        });
        expect(document.querySelector('.zenith-dialog')?.classList).toContain('is-leaving');
        expect(onClose).not.toHaveBeenCalled();

        // Escape on the way out changes nothing.
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });

        await act(() => new Promise<void>((resolve) => setTimeout(resolve, 200)));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
