import React, { type FC } from 'react';
import { useTranslation } from '../../../core/i18n';
import type { TaskStatus } from '../../../core/constants';
import type { Task } from '../../../store/taskSlice';
import { clearFailed, failureOf, useFailedWrites } from '../services/failedWrites';

/** A tick that did not reach the note: why, and the one thing to do about it. */
export const TaskFailed: FC<{
    task: Task;
    onAgain: (status: TaskStatus) => void;
    onReload: () => void;
    className?: string;
}> = ({ task, onAgain, onReload, className = '' }) => {
    const t = useTranslation();
    const failed = useFailedWrites((s) => failureOf(s.items, task));
    if (!failed) return null;
    const changed = failed.kind === 'changed';
    return (
        <span className={`zenith-tfailed ${className}`.trim()} role="alert">
            {t(changed ? 'tasks.failed.changed' : 'tasks.failed.unsaved')}{' '}
            <button
                type="button"
                className="zenith-btn zenith-btn--link zenith-btn--inline"
                onClick={(e) => {
                    e.stopPropagation();
                    clearFailed(task.id);
                    if (changed) onReload();
                    else onAgain(failed.status);
                }}
            >
                {t(changed ? 'tasks.failed.reload' : 'tasks.failed.again')}
            </button>
        </span>
    );
};
