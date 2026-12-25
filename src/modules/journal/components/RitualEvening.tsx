import React, { useMemo, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling } from '../../../components/shared/Rolling';
import { TaskWriter } from '../../tasks/services/taskWriter';
import { plainTitle } from '../../tasks/services/titleLinks';
import { TaskLines } from '../../tasks/components/TaskLines';
import { useListedTasks } from '../../tasks/components/useListedTasks';
import { formatMinutes } from '../../tasks-calendar/services/calendarTime';
import { JournalWriter, journalConfig } from '../services/journalWriter';
import { setTrackerValue, writeToNotes } from '../services/journalActions';
import { addDays, dayTitle } from '../services/journalDates';
import { dayPlan } from '../services/dayPlan';
import { dayState, habitStreak } from '../services/habitMonth';
import {
    doneToday,
    leftovers,
    todaysTasks,
    triagePatch,
    type RitualStep,
} from '../services/rituals';
import { entriesByDate } from '../services/journalStats';
import { usableTrackers } from '../services/usableTrackers';
import { DayMark } from './DayMark';
import { useDayClasses } from './useDayClasses';

/** A task that was put off, and the dates it had, to put them back. */
type Moved = Pick<Task, 'filePath' | 'lineNumber' | 'title' | 'dueDate' | 'scheduledDate'>;

/**
 * The end of the day: how much of it was done, what was not and where it goes,
 * the marks still missing, and a line to remember the day by.
 */
export const RitualEvening: FC<{
    onClose: () => void;
    /** On a page that has said what day it is. */
    inPage?: boolean;
}> = ({ onClose, inPage = false }) => {
    const t = useTranslation();
    const { app } = useApp();
    const tasks = useZenithStore((s) => s.tasks);
    const listed = useListedTasks();
    const entries = useZenithStore((s) => s.journalEntries);
    const settings = useZenithStore((s) => s.settings);
    const [moving, setMoving] = useState(false);
    const [moved, setMoved] = useState<Moved[]>([]);
    const [text, setText] = useState('');

    const today = getTodayString();
    const tomorrow = addDays(today, 1);
    const entry = entries.find((e) => e.date === today);
    const notePath =
        entry?.filePath ?? new JournalWriter(app).pathFor(journalConfig(settings), today);
    const shows = (step: RitualStep) => !settings.ritualSkip.includes(step);

    const done = useMemo(() => doneToday(tasks, today), [tasks, today]);
    const open = useMemo(() => leftovers(listed, today, notePath), [listed, today, notePath]);
    const total = done.length + open.length;

    // What was not marked when the page was opened. A mark set here stays on
    // its row: one that left from under the finger could not be corrected.
    const trackers = useMemo(() => usableTrackers(settings), [settings]);
    const [unmarked] = useState(
        () =>
            new Set(
                trackers
                    .filter(
                        (tracker) =>
                            tracker.mode !== 'quit' &&
                            !['done', 'rest'].includes(dayState(tracker, entry, today, today))
                    )
                    .map((tracker) => tracker.id)
            )
    );
    const marks = trackers.filter((tracker) => unmarked.has(tracker.id));
    const byDate = useMemo(() => entriesByDate(entries), [entries]);

    const classes = useDayClasses(tomorrow);
    const first = dayPlan(todaysTasks(listed, tomorrow), classes).find((x) => x.start !== null);

    const writer = new TaskWriter(app);
    const putOff = async () => {
        setMoving(true);
        const gone: Moved[] = [];
        // One after another: two of them may stand in the same note.
        for (const task of open) {
            const patch = triagePatch('postpone', today, task);
            if (await writer.updateTaskInFile(task.filePath, task.lineNumber, patch, task.title)) {
                gone.push(task);
            }
        }
        if (gone.length < open.length) new Notice(t('ritual.failed'));
        setMoved(gone);
        setMoving(false);
    };
    const putBack = async () => {
        setMoving(true);
        for (const { filePath, lineNumber, title, dueDate, scheduledDate } of moved) {
            const patch = { dueDate: dueDate ?? null, scheduledDate: scheduledDate ?? null };
            if (!(await writer.updateTaskInFile(filePath, lineNumber, patch, title))) {
                new Notice(t('ritual.failed'));
            }
        }
        setMoved([]);
        setMoving(false);
    };

    const save = async () => {
        const said = text.trim();
        if (!said) return true;
        const ok = await writeToNotes(app, settings, today, said);
        if (ok) setText('');
        return ok;
    };

    return (
        <div className="zenith-ritual">
            {!inPage && (
                <p className="zenith-ritual__sub">{dayTitle(today, intlLocale(t.locale))}</p>
            )}

            {shows('evening.done') && total > 0 && (
                <div className="zenith-ritual__sum">
                    <b>
                        <Rolling value={done.length} />
                    </b>
                    <span>{t('ritual.sum', { total })}</span>
                    <div aria-hidden="true">
                        {Array.from({ length: Math.min(total, 40) }, (_, i) => (
                            <i
                                key={i}
                                className={
                                    i < (done.length / total) * Math.min(total, 40) ? 'is-on' : ''
                                }
                            />
                        ))}
                    </div>
                </div>
            )}

            {shows('evening.open') && (open.length > 0 || done.length > 0) && (
                <section>
                    {open.length > 0 && (
                        <header className="zenith-ritual__head">
                            <h4 className="zenith-jday__section-title">
                                {t('ritual.evening.open')}
                            </h4>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word"
                                disabled={moving}
                                onClick={() => void putOff()}
                            >
                                {t('ritual.putOff')}
                            </button>
                        </header>
                    )}
                    <TaskLines tasks={[...open, ...done]} day={today} />
                </section>
            )}
            {moved.length > 0 && (
                <p className="zenith-ritual__moved">
                    <ArrowRight size={ICON.md} />
                    <span>{t.plural('ritual.moved', moved.length)}</span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link zenith-btn--inline"
                        disabled={moving}
                        onClick={() => void putBack()}
                    >
                        {t('tasks.undo')}
                    </button>
                </p>
            )}
            {total === 0 && moved.length === 0 && (
                <p className="zenith-jday__empty">{t('ritual.empty.open')}</p>
            )}

            {shows('evening.marks') && marks.length > 0 && (
                <section>
                    <h4 className="zenith-jday__section-title">{t('journal.trackers')}</h4>
                    {marks.map((tracker) => (
                        <DayMark
                            key={tracker.id}
                            tracker={tracker}
                            value={entry?.values[tracker.id]}
                            streak={habitStreak(byDate, tracker, today, today)}
                            onChange={(next) =>
                                void setTrackerValue(app, settings, today, tracker.id, next)
                            }
                        />
                    ))}
                </section>
            )}

            {shows('evening.note') && (
                <input
                    className="zenith-ritual__line"
                    value={text}
                    placeholder={t('ritual.note')}
                    aria-label={t('ritual.note')}
                    enterKeyHint="done"
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                        e.preventDefault();
                        void save();
                    }}
                />
            )}

            <footer className="zenith-ritual__foot">
                <span>
                    {first &&
                        t('ritual.tomorrowFirst', {
                            time: formatMinutes(first.start ?? 0),
                            title:
                                first.kind === 'task'
                                    ? plainTitle(first.task.title)
                                    : first.lesson.subject,
                        })}
                </span>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--cta"
                    onClick={() => void save().then((ok) => ok && onClose())}
                >
                    {t('ritual.evening.go')}
                </button>
            </footer>
        </div>
    );
};
