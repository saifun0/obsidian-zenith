import React, { type FC } from 'react';
import { Notice } from 'obsidian';
import { Plus, ExternalLink, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { coerceTrackerValue, type JournalTracker } from '../../../core/journalConfig';
import type { JournalEntry, TrackerValue } from '../../../store/journalSlice';
import type { Task } from '../../../store/taskSlice';
import type { TaskStatus } from '../../../core/constants';
import { useFeature } from '../../../core/useFeature';
import { TaskWriter } from '../../tasks/services/taskWriter';
import { useZenithStore } from '../../../store';
import { TaskStatusControl } from '../../tasks/components/taskStatusUi';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { keptOn, type HabitStreak } from '../services/habitMonth';
import { notesSection } from '../services/journalParser';
import { TrackerControl } from './TrackerControl';
import { dayTitle } from '../services/journalDates';
import { TaskTitle } from '../../tasks/components/TaskTitle';

import { ICON } from '../../../components/shared/iconSize';
/** How much of the day's writing the panel shows; the rest is the note's. */
const DAY_PREVIEW_CHARS = 600;

interface DayPanelProps {
    date: string;
    today: string;
    entry?: JournalEntry;
    trackers: JournalTracker[];
    /** Tasks due on this day, or living in this day's note. */
    tasks: Task[];
    /** Each habit's current run as of this day, by tracker id. */
    streaks?: Map<string, HabitStreak>;
    onOpen: () => void;
    onCreate: () => void;
    onTrackerChange: (tracker: JournalTracker, next: TrackerValue | null) => void;
    onShiftDay: (delta: number) => void;
}

/**
 * The selected day: its check-in, its tasks and a way into the note.
 *
 * The check-in controls are live even for a day with no note yet — they create
 * it on first use — so recording a mood for a day you never wrote about takes
 * one click rather than "create note, then rate".
 */

export const DayPanel: FC<DayPanelProps> = ({
    date,
    today,
    entry,
    trackers,
    tasks,
    streaks,
    onOpen,
    onCreate,
    onTrackerChange,
    onShiftDay,
}) => {
    const t = useTranslation();
    const wordsOn = useFeature('journal.wordCount');
    const { app, plugin } = useApp();
    const setTaskStatus = useZenithStore((s) => s.setTaskStatus);
    const locale = intlLocale(t.locale);

    const { kept, total } = keptOn(entry, trackers);
    /** What the day says about its note: that there is none, or how long it is. */
    const about = !entry
        ? t('journal.noNote')
        : wordsOn
          ? t.plural('journal.words', entry.words)
          : null;
    /** What was actually written, as opposed to what the template laid down. */
    // The notes section, or — a note written without the template — the
    // whole of it, as the word count reads it; the first few lines of either.
    const body = entry?.body ?? '';
    const section = notesSection(body);
    const prose = (section ?? (/^#{1,6}\s/m.test(body) ? '' : body))
        .trim()
        .slice(0, DAY_PREVIEW_CHARS);

    const changeStatus = async (task: Task, status: TaskStatus) => {
        const previous = task.status;
        setTaskStatus(task.id, status);
        try {
            const ok = await new TaskWriter(app).setStatusInFile(
                task.filePath,
                task.lineNumber,
                status,
                task.title
            );
            if (!ok) {
                setTaskStatus(task.id, previous);
                new Notice(t('tasks.error.update'));
            } else if (status === 'done' && task.recurrence) {
                void plugin.dataService.reloadTasks();
            }
        } catch {
            setTaskStatus(task.id, previous);
        }
    };

    return (
        <div className="zenith-jday">
            <div className="zenith-jday__head">
                <div className="zenith-jday__heading">
                    <div className="zenith-jday__title-row">
                        {/* The date, and its arrows after it — as a page's title
                            carries its own. */}
                        <h2 className="zenith-jday__title">{dayTitle(date, locale)}</h2>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                            aria-label={t('journal.prevDay')}
                            title={t('journal.prevDay')}
                            onClick={() => onShiftDay(-1)}
                        >
                            <ChevronLeft size={ICON.md} />
                        </button>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                            aria-label={t('journal.nextDay')}
                            title={t('journal.nextDay')}
                            onClick={() => onShiftDay(1)}
                        >
                            <ChevronRight size={ICON.md} />
                        </button>
                    </div>
                    {(date === today || about) && (
                        <span className="zenith-jday__sub">
                            {date === today && (
                                <span className="zenith-jday__today">{t('journal.today')}</span>
                            )}
                            {date === today && about && <span aria-hidden="true">·</span>}
                            {about}
                        </span>
                    )}
                </div>
                {/* Icon only, at every width. The label was the first thing to
                    wrap in a narrow pane, pushing the date onto three lines —
                    and "open the note" is what a note icon already says. */}
                <button
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-jday__open"
                    onClick={entry ? onOpen : onCreate}
                    aria-label={entry ? t('journal.openNote') : t('journal.createNote')}
                    title={entry ? t('journal.openNote') : t('journal.createNote')}
                >
                    {entry ? <ExternalLink size={ICON.md} /> : <Plus size={ICON.md} />}
                </button>
            </div>

            {/* What the day comes to, in one line. It is the same column the
                habit grid totals from below — the panel and the grid stop being
                two unrelated readings of the same day. */}
            {total > 0 && (
                <div className="zenith-jday__strip">
                    <span className="zenith-jday__strip-figure">
                        {t('journal.keptOn', { kept, total })}
                    </span>
                    <span className="zenith-jday__strip-bar">
                        <i style={{ width: `${(kept / total) * 100}%` }} />
                    </span>
                    {kept === total && (
                        <span className="zenith-jday__strip-done">{t('journal.dayClosed')}</span>
                    )}
                </div>
            )}

            {/* Check-in on one side, the tasks and the note on the other
                when the page is wide enough: the day under the month is the
                month's width, and a single column of it left a row of dots at
                the far end of every line. */}
            <div className="zenith-jday__body">
                <div className="zenith-jday__section zenith-jday__checkin">
                    <span className="zenith-jday__section-title">{t('journal.trackers')}</span>
                    {trackers.length === 0 ? (
                        <p className="zenith-jday__empty">{t('journal.noTrackers')}</p>
                    ) : (
                        /* A row per tracker: name on the left, control on the right,
                       every control on one axis. The wrapping rail this replaced
                       interleaved names and controls differently at every width,
                       so no two panes read the same. */
                        <div className="zenith-jday__trackers">
                            {trackers.map((tracker) => {
                                // The run the habit is on, from two days up: one
                                // day is not yet a run. Lit when it is alive only
                                // because today isn't over — the one thing on the
                                // page that can still be saved today.
                                const streak = streaks?.get(tracker.id);
                                const run =
                                    streak && streak.days >= 2 ? (
                                        <span
                                            className={`zenith-jday__streak ${
                                                streak.atRisk ? 'is-at-risk' : ''
                                            }`}
                                            title={t(
                                                streak.atRisk
                                                    ? 'habits.streakAtRisk'
                                                    : 'habits.streakNow',
                                                { count: streak.days }
                                            )}
                                        >
                                            <Flame size={ICON.xs} />
                                            {streak.days}
                                        </span>
                                    ) : null;
                                const name = (
                                    <span className="zenith-jday__tracker-name">
                                        <DynamicIcon name={tracker.icon} size={ICON.md} />
                                        <span>{tracker.label}</span>
                                        {run}
                                    </span>
                                );
                                const style = { ['--jday-color' as string]: tracker.color };

                                // A habit that is done or not is a dot, as it
                                // is in the grid above, and the whole row is
                                // what you press: a "Mark" pill at the end of
                                // a line said in words what every other row
                                // here says in dots.
                                if (tracker.kind === 'check') {
                                    const on =
                                        coerceTrackerValue(
                                            tracker.kind,
                                            entry?.values[tracker.id]
                                        ) === true;
                                    return (
                                        <button
                                            key={tracker.id}
                                            type="button"
                                            // A habit being quit records the slip, and
                                            // a filled dot is "kept" everywhere else —
                                            // so a slip is drawn as a crossed ring.
                                            className={`zenith-jday__tracker is-toggle ${
                                                on ? 'is-on' : ''
                                            } ${tracker.mode === 'quit' ? 'is-quit' : ''}`}
                                            style={style}
                                            aria-pressed={on}
                                            onClick={() =>
                                                onTrackerChange(tracker, on ? null : true)
                                            }
                                        >
                                            {name}
                                            <span
                                                className="zenith-jday__tick"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    );
                                }

                                return (
                                    <div
                                        key={tracker.id}
                                        className="zenith-jday__tracker"
                                        style={style}
                                    >
                                        {name}
                                        <TrackerControl
                                            tracker={tracker}
                                            value={entry?.values[tracker.id]}
                                            onChange={(next) => onTrackerChange(tracker, next)}
                                            variant="row"
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="zenith-jday__section">
                    <span className="zenith-jday__section-title">
                        {t('journal.dayTasks')}
                        {tasks.length > 0 && (
                            <span className="zenith-jday__count">{tasks.length}</span>
                        )}
                    </span>
                    {tasks.length === 0 ? (
                        <p className="zenith-jday__empty">{t('journal.noTasks')}</p>
                    ) : (
                        <ul className="zenith-jday__tasks">
                            {tasks.map((task) => (
                                <li key={task.id} className="zenith-jday__task">
                                    <TaskStatusControl
                                        status={task.status}
                                        onChange={(status) => void changeStatus(task, status)}
                                        size={ICON.md}
                                    />
                                    <span
                                        className={`zenith-jday__task-title ${
                                            task.status === 'done' || task.status === 'cancelled'
                                                ? 'is-done'
                                                : ''
                                        }`}
                                    >
                                        {/* Rendered as the task list renders it: as
                                        raw text, `[[Website Redesign]]` showed
                                        its brackets. */}
                                        <TaskTitle title={task.title} sourcePath={task.filePath} />
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                {/* The note, as what was written rather than as the file. Printing
                the body verbatim meant the template itself — a code fence, three
                empty headings, a stray dash — was the largest thing on the panel
                on precisely the days that had nothing in them. Only the section
                the word count is taken from is shown, so the two agree. */}
                <div className="zenith-jday__section">
                    <span className="zenith-jday__section-title">{t('journal.preview')}</span>
                    {prose ? (
                        <p className="zenith-jday__note" onClick={entry ? onOpen : onCreate}>
                            {prose}
                        </p>
                    ) : (
                        <button
                            className="zenith-jday__note zenith-jday__note--empty"
                            onClick={entry ? onOpen : onCreate}
                        >
                            {t('journal.writeInvite')}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
