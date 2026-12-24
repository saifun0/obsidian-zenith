import React, { useEffect, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { displayClock, remainingSeconds } from '../services/taskTimer';
import { TimerService } from '../services/timerService';
import { TaskWriter } from '../services/taskWriter';
import { closedNotice } from '../services/closedNotice';
import { plainTitle } from '../services/titleLinks';
import { StatusBox } from './taskStatusUi';
import { ICON } from '../../../components/shared/iconSize';

/**
 * The task being timed, on the Tasks page: a card in the side column of a wide
 * pane, one line above the list on a narrow one. Whatever tab or search hides
 * its row, the clock stays in sight, with the two things there are to do.
 */
export const TimerCard: FC<{ line?: boolean }> = ({ line = false }) => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const timerOn = useFeature('tasks.timer');
    const session = useZenithStore((s) => s.settings.activeTimer);
    const running = timerOn && !!session;

    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!running) return;
        setNow(Date.now());
        const id = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(id);
    }, [running]);

    if (!running || !session) return null;

    const finish = async () => {
        // The time first: it is added to the line as it is now.
        await new TimerService(app).stopRunning();
        try {
            const { ok, undo } = await new TaskWriter(app).setStatusUndoable(
                session.filePath,
                session.lineNumber,
                'done',
                session.title
            );
            if (!ok) new Notice(t('tasks.error.update'));
            else if (undo) closedNotice(plugin, session.title, undo);
        } catch (err) {
            console.error('Zenith: failed to close the timed task:', err);
            new Notice(t('tasks.error.save'));
        }
        await plugin.dataService.reloadTasks();
    };

    const left = remainingSeconds(session, now);
    const clock = (
        <span
            className={`zenith-tcard__clock ${left !== null && left < 0 ? 'is-over' : ''}`}
            role="timer"
        >
            {displayClock(session, now)}
        </span>
    );
    const title = <span className="zenith-tcard__title">{plainTitle(session.title)}</span>;

    return (
        <section
            className={`zenith-tcard ${line ? 'is-line' : ''}`}
            aria-label={t('status.inProgress')}
        >
            <span className="zenith-tcard__kicker">
                <StatusBox status="in-progress" size={line ? ICON.lg : ICON.sm} />
                {!line && t('status.inProgress')}
            </span>
            {line ? (
                <span className="zenith-tcard__what">
                    {title}
                    {clock}
                </span>
            ) : (
                <>
                    {clock}
                    {title}
                </>
            )}
            <span className="zenith-tcard__actions">
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline zenith-btn--sm"
                    onClick={() => void new TimerService(app).stopRunning()}
                >
                    {t('tasks.timer.stopShort')}
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                    onClick={() => void finish()}
                >
                    {t('status.done')}
                </button>
            </span>
        </section>
    );
};
