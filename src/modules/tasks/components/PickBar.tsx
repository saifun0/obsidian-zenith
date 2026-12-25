import React, { useState, type FC } from 'react';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { confirmDelete } from '../../../core/ConfirmModal';
import { getTodayString } from '../../../core/dateUtils';
import { Rolling } from '../../../components/shared/Rolling';
import type { Task } from '../../../store/taskSlice';
import { runBulk, type BulkAction } from '../services/bulkTasks';
import { addDays } from '../services/taskBuckets';

/** What can be done with the tasks picked, at the foot of the list while it is scrolled. */
export const PickBar: FC<{
    picked: Task[];
    /** Pick every one there is; left out when they are. */
    onAll?: () => void;
    onNone: () => void;
    /** Something was done with them, and the picking is over. */
    onDone: () => void;
}> = ({ picked, onAll, onNone, onDone }) => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const [busy, setBusy] = useState(false);
    const today = getTodayString();

    const run = async (action: BulkAction) => {
        if (busy) return;
        if (action.kind === 'delete') {
            const question = t.plural('tasks.bulk.askDelete', picked.length);
            if (!(await confirmDelete(app, question))) return;
        }
        setBusy(true);
        await runBulk(app, plugin, picked, action);
        onDone();
    };

    const act = (label: string, action: BulkAction, look = 'ghost') => (
        <button
            type="button"
            className={`zenith-btn zenith-btn--${look} zenith-btn--sm`}
            disabled={picked.length === 0 || busy}
            onClick={() => void run(action)}
        >
            {label}
        </button>
    );

    return (
        <div className="zenith-tpick" role="toolbar" aria-label={t('tasks.pick')}>
            <span aria-live="polite">
                {t('tasks.pick.count')} <Rolling value={picked.length} />
            </span>
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                onClick={onAll ?? onNone}
            >
                {t(onAll ? 'tasks.pick.all' : 'tasks.pick.none')}
            </button>
            {act(t('tasks.menu.today'), { kind: 'move', to: today })}
            {act(t('tasks.menu.tomorrow'), { kind: 'move', to: addDays(today, 1) })}
            {act(t('common.delete'), { kind: 'delete' }, 'danger')}
            {act(t('tasks.pick.close'), { kind: 'done' }, 'cta')}
        </div>
    );
};
