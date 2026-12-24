import React, { useEffect, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { ArrowUpRight } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { undoNotice } from '../../../core/undoNotice';
import { Modal } from '../../../components/shared/Modal';
import { TaskWriter } from '../services/taskWriter';
import { countSubtasks } from '../services/taskStats';
import { marginText } from '../services/taskMargin';
import { askForTask } from '../services/taskViewState';
import { plainTitle } from '../services/titleLinks';
import { StepList } from './StepList';

import { ICON } from '../../../components/shared/iconSize';
interface SubtasksDialogProps {
    /** The task whose subtasks these are — read from the store, so the list is live. */
    taskId: string;
    onClose: () => void;
}

/**
 * A task's subtasks, as a page of their own.
 *
 * On the dashboard's card they used to unfold in place: the card has a budget
 * of rows, so it showed the first few that were still open, pushed the tasks
 * below them off the card, and said "+2 more" about the rest. Here all of
 * them are, the same list as in the task's own window (`StepList`).
 *
 * The task itself is edited in the Tasks view — one mark away, beside the
 * close button, which opens that view on this task. What can be done to it
 * here is to close it, once everything under it is.
 */
export const SubtasksDialog: FC<SubtasksDialogProps> = ({ taskId, onClose }) => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const task = useZenithStore((s) => s.tasks.find((x) => x.id === taskId));
    const [closing, setClosing] = useState(false);

    // The task was finished or deleted from somewhere else: nothing to show.
    useEffect(() => {
        if (!task) onClose();
    }, [task, onClose]);
    if (!task) return null;

    const { done, total } = countSubtasks(task.subtasks);
    const when = marginText(task, getTodayString(), t, false);

    const closeTask = async () => {
        if (closing) return;
        setClosing(true);
        try {
            const { ok, undo } = await new TaskWriter(app).setStatusUndoable(
                task.filePath,
                task.lineNumber,
                'done',
                task.title
            );
            if (!ok) {
                new Notice(t('tasks.error.update'));
                return;
            }
            if (undo) {
                undoNotice(t('tasks.closed', { name: plainTitle(task.title) }), () => {
                    void undo()
                        .then((done) => {
                            if (!done) new Notice(t('tasks.undo.failed'));
                            return plugin.dataService.reloadTasks();
                        })
                        .catch((err) => console.error('Zenith: failed to undo:', err));
                });
            }
            onClose();
            void plugin.dataService.reloadTasks();
        } catch (err) {
            console.error('Zenith: failed to close task:', err);
            new Notice(t('tasks.error.save'));
        } finally {
            setClosing(false);
        }
    };

    const openInList = () => {
        askForTask(task);
        onClose();
        void plugin.moduleManager.get('tasks')?.activateView();
    };

    const header = (
        <div className="zenith-subdlg__head">
            <h2 className="zenith-subdlg__title">{plainTitle(task.title)}</h2>
            <p className="zenith-subdlg__tally">
                {when.text && (
                    <>
                        <span className={`zenith-subdlg__when is-${when.tone}`}>{when.text}</span>
                        <span aria-hidden="true">·</span>
                    </>
                )}
                <span>{t('tasks.subtasks.progress', { done, total })}</span>
            </p>
        </div>
    );
    // Beside the close button, which the shell draws after the header.
    const head = (
        <>
            {header}
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-subdlg__open"
                aria-label={t('tasks.subtasks.openInList')}
                title={t('tasks.subtasks.openInList')}
                onClick={openInList}
            >
                <ArrowUpRight size={ICON.lg} />
            </button>
        </>
    );

    return (
        <Modal
            title={task.title}
            header={head}
            onClose={onClose}
            size="sm"
            className="zenith-subdlg"
        >
            <StepList
                filePath={task.filePath}
                parentLine={task.lineNumber}
                subtasks={task.subtasks}
                onCloseTask={
                    task.status === 'done' || task.status === 'cancelled'
                        ? undefined
                        : () => void closeTask()
                }
            />
        </Modal>
    );
};
