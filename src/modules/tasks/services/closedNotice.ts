import { Notice } from 'obsidian';
import type ZenithPlugin from '../../../main';
import { translatorNow } from '../../../core/i18n';
import { undoNotice } from '../../../core/undoNotice';
import { plainTitle } from './titleLinks';

/** A task closed from somewhere its row is not: said by name, with a way back. */
export function closedNotice(
    plugin: ZenithPlugin,
    title: string,
    undo: () => Promise<boolean>
): void {
    const t = translatorNow();
    undoNotice(t('tasks.closed', { name: plainTitle(title) }), () => {
        void undo()
            .then((done) => {
                if (!done) new Notice(t('tasks.undo.failed'));
                return plugin.dataService.reloadTasks();
            })
            .catch((err) => console.error('Zenith: failed to undo:', err));
    });
}
