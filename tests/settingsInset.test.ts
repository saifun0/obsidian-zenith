// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { floatingChromeBottom } from '../src/core/mobileInsets';

const HEIGHT = 800;

/** A box at `top`…`bottom`, the width of the phone unless told otherwise. */
function place(el: HTMLElement, top: number, bottom: number, left = 0, right = 393): HTMLElement {
    el.getBoundingClientRect = () => new DOMRect(left, top, right - left, bottom - top);
    return el;
}

function div(parent: HTMLElement, cls: string): HTMLElement {
    const el = parent.appendChild(document.createElement('div'));
    el.className = cls;
    return el;
}

describe('what lies over the settings page on a phone', () => {
    afterEach(() => document.body.replaceChildren());

    /** The settings as Obsidian 1.16 has them: the list, and the open page over it. */
    function build() {
        const modal = place(div(document.body, 'modal'), 0, HEIGHT);
        const list = place(div(modal, 'vertical-tab-header'), 0, HEIGHT);
        const row = place(div(list, 'vertical-tab-nav-item'), 198, 242);
        const page = place(div(modal, 'vertical-tab-content'), 0, HEIGHT);
        const back = place(div(modal, 'modal-setting-back-button'), 12, 56, 16, 60);
        // Topmost first, as the browser answers.
        document.elementsFromPoint = (x, y) =>
            [back, page, row, list, modal].filter((el) => {
                const r = el.getBoundingClientRect();
                return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
            });
        return page;
    }

    it('is the back button, and not a row of the list beneath', () => {
        expect(floatingChromeBottom(build(), HEIGHT)).toBe(56);
    });
});
