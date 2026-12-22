import { Notice } from 'obsidian';
import { translateNow } from './i18n';

/**
 * A notice that can be answered: what happened, and one word to press.
 *
 * `zenith-surface`: a notice is outside every root, and the word is from the
 * button vocabulary all the same.
 */
export function actionNotice(
    message: string,
    action: string,
    run: () => void,
    timeout = 10_000
): Notice {
    const fragment = createFragment((frag) => {
        const box = frag.createDiv({ cls: 'zenith-surface zenith-action-notice' });
        box.createSpan({ text: message });
        const button = box.createEl('button', { cls: 'zenith-btn zenith-btn--link', text: action });
        button.addEventListener('click', () => {
            notice.hide();
            run();
        });
    });
    const notice = new Notice(fragment, timeout);
    return notice;
}

/** What was just done, and the way back. */
export function undoNotice(message: string, undo: () => void, timeout = 6000): Notice {
    return actionNotice(message, translateNow('tasks.undo'), undo, timeout);
}
