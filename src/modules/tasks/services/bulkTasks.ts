import { Notice, TFile, type App } from 'obsidian';
import type ZenithPlugin from '../../../main';
import { translatorNow } from '../../../core/i18n';
import { undoNotice } from '../../../core/undoNotice';
import type { Task } from '../../../store/taskSlice';
import { TaskWriter } from './taskWriter';

/** What can be done to several tasks at once. */
export type BulkAction =
    /** The deadline moved to a day. */
    { kind: 'move'; to: string } | { kind: 'done' } | { kind: 'delete' };

export interface BulkResult {
    /** Tasks written. */
    done: number;
    /** Tasks whose line was not where it was read, or could not be written. */
    failed: number;
    /** Put every note back as it was; false where one has been written to since. */
    undo: () => Promise<boolean>;
}

/**
 * Write one change to several tasks.
 *
 * Within a note from the bottom up: closing a repeating task puts its next
 * round in above, and deleting one takes lines out, and either way the lines
 * still to be written are the ones that do not move.
 */
export async function writeBulk(
    app: App,
    tasks: readonly Task[],
    action: BulkAction
): Promise<BulkResult> {
    const writer = new TaskWriter(app);
    const read = async (path: string) => {
        const file = app.vault.getAbstractFileByPath(path);
        return file instanceof TFile ? { file, text: await app.vault.read(file) } : null;
    };
    const write = async ({ filePath, lineNumber, title }: Task) => {
        if (action.kind === 'move')
            return writer.updateTaskInFile(filePath, lineNumber, { dueDate: action.to }, title);
        if (action.kind === 'done')
            return writer.setStatusInFile(filePath, lineNumber, 'done', title);
        return writer.deleteTaskInFile(filePath, lineNumber, title);
    };

    let done = 0;
    const kept: Array<{ file: TFile; before: string; after: string }> = [];
    for (const path of new Set(tasks.map((task) => task.filePath))) {
        const before = await read(path);
        if (!before) continue;
        const lines = tasks
            .filter((task) => task.filePath === path)
            .sort((a, b) => b.lineNumber - a.lineNumber);
        for (const task of lines) {
            try {
                if (await write(task)) done++;
            } catch (err) {
                console.error('Zenith: could not write a task:', err);
            }
        }
        const after = await read(path);
        if (after && after.text !== before.text)
            kept.push({ file: before.file, before: before.text, after: after.text });
    }

    return {
        done,
        failed: tasks.length - done,
        undo: async () => {
            let whole = true;
            for (const { file, before, after } of kept)
                await app.vault.process(file, (now) => {
                    if (now === after) return before;
                    whole = false;
                    return now;
                });
            return whole;
        },
    };
}

/** The same, with what was done said, and a way back. */
export async function runBulk(
    app: App,
    plugin: ZenithPlugin,
    tasks: readonly Task[],
    action: BulkAction
): Promise<void> {
    const t = translatorNow();
    const { done, failed, undo } = await writeBulk(app, tasks, action);
    void plugin.dataService.reloadTasks();
    if (failed > 0) new Notice(t('tasks.error.update'));
    if (done === 0) return;
    undoNotice(
        t.plural(`tasks.bulk.${action.kind}`, done),
        () =>
            void undo().then((whole) => {
                if (!whole) new Notice(t('tasks.undo.failed'));
                void plugin.dataService.reloadTasks();
            }),
        10_000
    );
}
