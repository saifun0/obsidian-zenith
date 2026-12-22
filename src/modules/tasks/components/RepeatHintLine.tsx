import React, { useMemo, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { Repeat } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { getTodayString } from '../../../core/dateUtils';
import { useTranslation } from '../../../core/i18n';
import { undoNotice } from '../../../core/undoNotice';
import { ICON } from '../../../components/shared/iconSize';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { repeatHint, type RepeatHint } from '../services/repeatHint';
import { resolveTaskTarget } from '../services/taskTarget';
import { TaskWriter } from '../services/taskWriter';
import { plainTitle } from '../services/titleLinks';

/** Refusals kept: enough for years, and still a short line in the settings. */
const KEPT = 200;

/**
 * "Water the plants" — four times now, about once a week. Make it repeat?
 *
 * One offer at a time, under the line a task is written on. A refusal is for
 * good: the same words are never offered again.
 */
export const RepeatHintLine: FC<{ tasks: Task[] }> = ({ tasks }) => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const settings = useZenithStore((s) => s.settings);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const [busy, setBusy] = useState(false);
    const dismissed = settings.tasksRepeatDismissed;
    const hint = useMemo(() => repeatHint(tasks, getTodayString(), dismissed), [tasks, dismissed]);
    if (!hint) return null;

    const settle = () =>
        updateSettings({ tasksRepeatDismissed: [...dismissed, hint.key].slice(-KEPT) });

    const agree = async ({ open, last, rule, next }: RepeatHint) => {
        setBusy(true);
        const writer = new TaskWriter(app);
        const done = (undo: () => Promise<boolean>) => {
            void plugin.dataService.reloadTasks();
            undoNotice(t('tasks.repeat.done', { task: plainTitle(hint.title) }), () => {
                void undo().then((ok) => {
                    if (!ok) new Notice(t('tasks.undo.failed'));
                    void plugin.dataService.reloadTasks();
                });
            });
        };
        try {
            if (open) {
                const day = open.dueDate ?? next;
                const write = (patch: { recurrence: string | null; dueDate: string | null }) =>
                    writer.updateTaskInFile(open.filePath, open.lineNumber, patch, open.title);
                if (!(await write({ recurrence: rule, dueDate: day })))
                    throw new Error('not written');
                done(() => write({ recurrence: null, dueDate: open.dueDate ?? null }));
            } else {
                const added = await writer.addTask(
                    settings.tasksFolderPath,
                    {
                        title: last.title,
                        priority: last.priority,
                        tags: last.tags,
                        dueDate: next,
                        dueTime: last.dueTime,
                        dueEndTime: last.dueEndTime,
                        recurrence: rule,
                    },
                    await resolveTaskTarget(app, settings)
                );
                done(() => writer.removeAddedTask(added));
            }
        } catch (err) {
            console.error('Zenith: failed to make the task repeat:', err);
            new Notice(t('tasks.error.save'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="zenith-trepeat">
            <Repeat size={ICON.sm} aria-hidden="true" />
            <span className="zenith-trepeat__text">
                {t.plural('tasks.repeat.ask', hint.times, {
                    task: plainTitle(hint.title),
                    rhythm: t(`tasks.repeat.${hint.rhythm}`),
                })}
            </span>
            <button
                type="button"
                className="zenith-btn zenith-btn--link"
                disabled={busy}
                onClick={() => void agree(hint)}
            >
                {t('tasks.repeat.yes')}
            </button>
            <button type="button" className="zenith-btn zenith-btn--word" onClick={settle}>
                {t('tasks.repeat.no')}
            </button>
        </div>
    );
};
