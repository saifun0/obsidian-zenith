import React, { useMemo, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { useNow } from '../../../core/useNow';
import { getTodayString } from '../../../core/dateUtils';
import type { JournalTracker } from '../../../core/journalConfig';
import type { TrackerValue } from '../../../store/journalSlice';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { useCardNote } from '../../dashboard/cardRoom';
import { TaskWriter } from '../../tasks/services/taskWriter';
import { resolveTaskTarget } from '../../tasks/services/taskTarget';
import { quickParse } from '../../tasks/services/quickParse';
import { draftOf } from '../../tasks/components/TaskQuickLine';
import { usableTrackers } from '../services/usableTrackers';
import { entriesByDate } from '../services/journalStats';
import { setTrackerValue } from '../services/journalActions';
import { JournalWriter, journalConfig } from '../services/journalWriter';
import { FOCUS_KEY, doneToday, ritualFor, todaysTasks } from '../services/rituals';
import { CAPTURE_KINDS, noteLine, withHighlight, type CaptureKind } from '../services/todayCapture';
import { RitualModal } from '../RitualModal';
import { formatMinutes } from '../../tasks-calendar/services/calendarTime';
import { useListedTasks } from '../../tasks/components/useListedTasks';
import { DayPrompt, useDayAsk } from './DayPrompt';
import { useDayClasses } from './useDayClasses';
import { TrackerMarks } from './TrackerMarks';

/**
 * "Today": what is said about the day in passing. The day's main task, or the
 * ritual the hour calls for, and the way into it; the trackers as round marks;
 * and a line to write on, with where it goes beside it — a note, a highlight,
 * a task.
 */
export const TodayWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const now = useNow(60_000);
    const tasks = useZenithStore((s) => s.tasks);
    const entries = useZenithStore((s) => s.journalEntries);
    const settings = useZenithStore((s) => s.settings);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const ritualsOn = useFeature('journal.rituals');
    const natural = useFeature('tasks.naturalInput');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);

    const today = getTodayString();
    const entry = useMemo(() => entriesByDate(entries).get(today), [entries, today]);
    const kind = ritualFor(now.getHours());
    const focus = entry?.texts?.[FOCUS_KEY];

    const trackers = usableTrackers(settings);

    const listed = useListedTasks();
    const ahead = useMemo(
        () => todaysTasks(listed, today, entry?.filePath),
        [listed, today, entry?.filePath]
    );
    const ask = useDayAsk(today, now.getHours(), ahead);

    const into: CaptureKind = settings.journalCaptureKind;
    const planOn = useFeature('journal.dayPlan');
    const classes = useDayClasses(today);
    // The classes still to come, and when the first of them starts.
    const minutes = now.getHours() * 60 + now.getMinutes();
    const lessons = planOn ? classes.filter((c) => c.end > minutes) : [];
    const lessonsText = lessons.length
        ? `${t.plural('today.classes', lessons.length, { time: formatMinutes(lessons[0].start) })} · `
        : '';
    const ritualCount =
        kind === 'morning'
            ? lessonsText + t.plural('ritual.card.tasks', ahead.length)
            : t('ritual.card.done', { count: doneToday(tasks, today).length });

    const changeTracker = (tracker: JournalTracker, next: TrackerValue | null) =>
        void setTrackerValue(app, settings, today, tracker.id, next);

    const write = async () => {
        const said = text.trim();
        if (!said || busy) return;
        setBusy(true);
        try {
            if (into === 'task') {
                const draft = draftOf(
                    said,
                    natural ? quickParse(said, today, undefined, settings.journalWeekStart) : null
                );
                await new TaskWriter(app).addTask(
                    settings.tasksFolderPath,
                    {
                        title: draft.title || said,
                        priority: draft.priority ?? 'none',
                        dueDate: draft.dueDate,
                        dueTime: draft.dueDate ? draft.dueTime : undefined,
                        dueEndTime: draft.dueDate ? draft.dueEndTime : undefined,
                        recurrence: draft.recurrence,
                        timerMinutes: draft.timerMinutes,
                        tags: [],
                    },
                    await resolveTaskTarget(app, settings)
                );
                void plugin.dataService.reloadTasks();
            } else {
                const journal = new JournalWriter(app);
                const file = await journal.ensureNote(journalConfig(settings), today);
                if (into === 'note') {
                    await journal.appendUnderHeading(
                        file,
                        t('journal.template.notes'),
                        `${noteLine(said, new Date())}\n`
                    );
                } else {
                    const heading = t('journal.template.highlights');
                    await app.vault.process(file, (data) => {
                        const lines = data.split('\n');
                        const placed = withHighlight(lines, heading, said);
                        return placed
                            ? placed.join('\n')
                            : `${data.replace(/\n*$/, '')}\n- ${said}\n`;
                    });
                }
            }
            setText('');
        } catch (err) {
            console.error('Zenith: failed to write from the Today card:', err);
            new Notice(t('today.failed'));
        } finally {
            setBusy(false);
        }
    };

    const marked = trackers.filter((tr) => entry?.values?.[tr.id] !== undefined).length;
    useCardNote(
        trackers.length ? t('today.marked', { count: marked, total: trackers.length }) : ''
    );

    return (
        <div className="zenith-today">
            {(ritualsOn || focus) && (
                <div className="zenith-today__day">
                    <span>
                        <b>{focus ?? t(`ritual.${kind}.title`)}</b>
                        <small>{ritualCount}</small>
                    </span>
                    {ritualsOn && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            title={t(`ritual.${kind}.title`)}
                            onClick={() => new RitualModal(app, plugin, kind).open()}
                        >
                            {t('ritual.card.open')}
                        </button>
                    )}
                </div>
            )}

            {ask && <DayPrompt key={ask.id} ask={ask} />}

            {trackers.length > 0 ? (
                <TrackerMarks
                    trackers={trackers}
                    values={entry?.values ?? {}}
                    onChange={changeTracker}
                />
            ) : (
                <p className="zenith-wempty">{t('journal.noTrackers')}</p>
            )}

            <div className="zenith-today__write">
                <input
                    className="zenith-today__input"
                    value={text}
                    placeholder={t(`today.placeholder.${into}`)}
                    aria-label={t(`today.placeholder.${into}`)}
                    enterKeyHint="done"
                    // Not disabled while it writes: a disabled field loses
                    // the focus, and the next line is meant to follow at once.
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            void write();
                        }
                    }}
                />
                <div className="zenith-today__into" role="radiogroup" aria-label={t('today.into')}>
                    {CAPTURE_KINDS.map((k) => (
                        <button
                            key={k}
                            type="button"
                            role="radio"
                            aria-checked={k === into}
                            className={`zenith-today__kind${k === into ? ' is-on' : ''}`}
                            onClick={() => updateSettings({ journalCaptureKind: k })}
                        >
                            {t(`today.kind.${k}`)}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};
