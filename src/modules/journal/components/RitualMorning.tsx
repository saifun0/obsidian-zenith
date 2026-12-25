import React, { useMemo, useRef, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { useFeature } from '../../../core/useFeature';
import { useNow } from '../../../core/useNow';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { preferredPlace } from '../../../services/geocode';
import { DayLine } from '../../../components/shared/DayLine';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling } from '../../../components/shared/Rolling';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { TaskWriter } from '../../tasks/services/taskWriter';
import { marginText } from '../../tasks/services/taskMargin';
import { plainTitle } from '../../tasks/services/titleLinks';
import { runSpreadOverdue } from '../../tasks/services/spreadRun';
import { TaskLines } from '../../tasks/components/TaskLines';
import { TaskTitle } from '../../tasks/components/TaskTitle';
import { useListedTasks } from '../../tasks/components/useListedTasks';
import { formatMinutes } from '../../tasks-calendar/services/calendarTime';
import { temperature } from '../../weather/weatherFormat';
import { getCachedWeather } from '../../weather/weatherService';
import { JournalWriter, journalConfig } from '../services/journalWriter';
import {
    FOCUS_KEY,
    overdueTasks,
    todaysTasks,
    triagePatch,
    type RitualStep,
    type TriageAction,
} from '../services/rituals';
import { dayPlan, planParts } from '../services/dayPlan';
import { useDayClasses } from './useDayClasses';

/** Tasks to choose the main one from before "3 more". */
const CHOICES = 6;

/**
 * The morning: the day on its line, what is left over from before, and the one
 * thing that matters most.
 */
export const RitualMorning: FC<{ onClose: () => void }> = ({ onClose }) => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const planOn = useFeature('journal.dayPlan');
    const spreadOn = useFeature('tasks.spreadOverdue');
    const listed = useListedTasks();
    const entries = useZenithStore((s) => s.journalEntries);
    const settings = useZenithStore((s) => s.settings);
    const [busy, setBusy] = useState<Set<string>>(() => new Set());
    const [all, setAll] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);
    const clock = useNow(60_000);
    const now = clock.getHours() * 60 + clock.getMinutes();

    const today = getTodayString();
    const entry = entries.find((e) => e.date === today);
    const notePath =
        entry?.filePath ?? new JournalWriter(app).pathFor(journalConfig(settings), today);
    const focus = entry?.texts?.[FOCUS_KEY];
    const shows = (step: RitualStep) => !settings.ritualSkip.includes(step);

    const tasks = useMemo(() => todaysTasks(listed, today, notePath), [listed, today, notePath]);
    const overdue = useMemo(() => overdueTasks(listed, today), [listed, today]);
    const lessons = useDayClasses(today);
    // By the clock, and what has no hour by weight. Without the feature the
    // classes stay out of it.
    const classes = planOn ? lessons : [];
    const plan = dayPlan(tasks, classes);
    const parts = planParts(plan, now);
    const planned = plan.flatMap((item) => (item.kind === 'task' ? [item.task] : []));
    const shown = all || planned.length <= CHOICES + 1 ? planned : planned.slice(0, CHOICES);

    useRowMotion(listRef, [...overdue, { id: '/' }, ...shown].map((x) => x.id).join(' '));

    const triage = async (task: Task, action: TriageAction) => {
        if (busy.has(task.id)) return;
        setBusy((b) => new Set(b).add(task.id));
        const writer = new TaskWriter(app);
        const ok =
            action === 'cancel'
                ? await writer.setStatusInFile(
                      task.filePath,
                      task.lineNumber,
                      'cancelled',
                      task.title
                  )
                : await writer.updateTaskInFile(
                      task.filePath,
                      task.lineNumber,
                      triagePatch(action, today, task),
                      task.title
                  );
        if (!ok) new Notice(t('ritual.failed'));
        setBusy((b) => {
            const next = new Set(b);
            next.delete(task.id);
            return next;
        });
    };

    const setFocus = async (task: Task) => {
        const journal = new JournalWriter(app);
        const file = await journal.ensureNote(journalConfig(settings), today);
        await journal.setValues(file, { [FOCUS_KEY]: focus === task.title ? null : task.title });
    };

    const weather = settings.activeModuleIds.includes('weather')
        ? getCachedWeather(preferredPlace(settings.weatherPlace, settings.location))
        : null;
    const high = weather?.daily.find((d) => d.date === today)?.tempMaxC;
    const degrees = (c: number) => temperature(c, settings.weatherUnit);

    const first = plan.find((item) => item.start !== null && item.start >= now);
    const foot = classes.length
        ? t('ritual.classes', {
              classes: t.plural('ritual.classCount', classes.length),
              time: formatMinutes(Math.min(...classes.map((c) => c.start))),
          })
        : first?.kind === 'task'
          ? t('ritual.first', {
                time: formatMinutes(first.start ?? 0),
                title: plainTitle(first.task.title),
            })
          : '';

    return (
        <div className="zenith-ritual" ref={listRef}>
            {weather && high !== undefined && (
                <p className="zenith-ritual__sub">
                    {t('ritual.weather', { now: degrees(weather.tempC), max: degrees(high) })}
                </p>
            )}
            {planOn && parts.length > 0 && (
                <DayLine parts={parts} now={now} label={foot || t('ritual.morning.today')} />
            )}

            {shows('morning.overdue') && overdue.length > 0 && (
                <section>
                    <header className="zenith-ritual__head">
                        <h4 className="zenith-jday__section-title">
                            {t('ritual.morning.overdue')}
                            <small>
                                <Rolling value={overdue.length} />
                            </small>
                        </h4>
                        {spreadOn && overdue.length > 1 && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word"
                                title={t('tasks.spread.hint')}
                                onClick={() => void runSpreadOverdue(app, plugin)}
                            >
                                {t('tasks.spread')}
                            </button>
                        )}
                    </header>
                    {overdue.map((task) => (
                        <div
                            key={task.id}
                            data-row={task.id}
                            className={`zenith-ritual__task ${busy.has(task.id) ? 'is-busy' : ''}`}
                        >
                            <span className="zenith-ritual__when">
                                {marginText(task, today, t, false).text}
                            </span>
                            <span className="zenith-ritual__title">
                                <TaskTitle title={task.title} sourcePath={task.filePath} />
                            </span>
                            <span className="zenith-ritual__actions">
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--outline zenith-btn--md"
                                    onClick={() => void triage(task, 'today')}
                                >
                                    {t('ritual.today')}
                                </button>
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--md"
                                    onClick={() => void triage(task, 'postpone')}
                                >
                                    {t('ritual.postpone')}
                                </button>
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                                    title={t('ritual.cancel')}
                                    aria-label={t('ritual.cancel')}
                                    onClick={() => void triage(task, 'cancel')}
                                >
                                    <X size={ICON.sm} />
                                </button>
                            </span>
                        </div>
                    ))}
                </section>
            )}

            {shows('morning.today') && (
                <section>
                    <h4 className="zenith-jday__section-title">
                        {t(shows('morning.focus') ? 'ritual.focus.pick' : 'ritual.morning.today')}
                        {planned.length > 1 && (
                            <small>{t('journal.marks.of', { total: planned.length })}</small>
                        )}
                    </h4>
                    {planned.length === 0 ? (
                        <p className="zenith-jday__empty">{t('ritual.empty.today')}</p>
                    ) : shows('morning.focus') ? (
                        <div role="radiogroup" aria-label={t('ritual.focus.pick')}>
                            {shown.map((task) => {
                                const on = focus === task.title;
                                return (
                                    <button
                                        key={task.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={on}
                                        data-row={task.id}
                                        className={`zenith-btn zenith-btn--ghost zenith-ritual__pick ${on ? 'is-on' : ''}`}
                                        onClick={() => void setFocus(task)}
                                    >
                                        <i aria-hidden="true" />
                                        <span className="zenith-ritual__title">
                                            <TaskTitle
                                                title={task.title}
                                                sourcePath={task.filePath}
                                            />
                                        </span>
                                        <span className="zenith-ritual__when">
                                            {task.dueTime ?? ''}
                                        </span>
                                    </button>
                                );
                            })}
                            {shown.length < planned.length && (
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--word zenith-ritual__more"
                                    onClick={() => setAll(true)}
                                >
                                    {t('tasks.lines.more', {
                                        count: planned.length - shown.length,
                                    })}
                                </button>
                            )}
                        </div>
                    ) : (
                        <TaskLines tasks={planned} day={today} limit={CHOICES} />
                    )}
                </section>
            )}

            <footer className="zenith-ritual__foot">
                <span>{foot}</span>
                <button type="button" className="zenith-btn zenith-btn--cta" onClick={onClose}>
                    {t('ritual.morning.go')}
                </button>
            </footer>
        </div>
    );
};
