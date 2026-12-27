import { translateNow } from './i18n';
import { ZenithNotice, type NoticeMark } from './zenithNotice';

const capital = (word: string): string => word.charAt(0).toLocaleUpperCase() + word.slice(1);

/** A notice that can be answered: what happened, and one word to press. */
export function actionNotice(
    message: string,
    action: string,
    run: () => void,
    timeout = 10_000,
    mark: NoticeMark = { icon: 'check', tone: 'good' }
): ZenithNotice {
    return new ZenithNotice({
        mark,
        title: message,
        action: { label: capital(action), run },
        timeout,
    });
}

/** What was just done, and the way back, for as long as the ring runs. */
export function undoNotice(message: string, undo: () => void, timeout = 6000): ZenithNotice {
    return actionNotice(message, translateNow('tasks.undo'), undo, timeout, {
        fading: timeout,
        icon: 'check',
    });
}
