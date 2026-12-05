import { Modal } from 'obsidian';

/**
 * A window that is a page — the prayer tracker, the evening ritual, the year's
 * review, the notifications — rather than a question.
 *
 * Escape does not close it. Obsidian's `Modal` closes on Escape, which is right
 * for a dialog, where Escape means "never mind"; on a page one reads and works
 * in, it was a key pressed to put away a menu or leave a field that took the
 * whole page with it. The cross, a click outside and the phone's back gesture
 * still close it. Dialogs (confirm, prompt, quick add, search) keep Escape.
 */
export class PageModal extends Modal {
    /** Obsidian calls this on Escape; its own version closes the window. */
    onEscapeKey(): void {
        // A page stays open.
    }
}
