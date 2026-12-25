import React, { useMemo, type FC, type ReactNode } from 'react';
import type { Task } from '../../../store/taskSlice';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { isoToDate, weekdayLabels } from '../../../core/calendarDates';
import { getTodayString } from '../../../core/dateUtils';
import { projectSteps } from '../../projects/services/projectGoals';
import { buildGoals } from '../services/goalTree';
import { marginText } from '../services/taskMargin';
import { weekLoad } from '../services/taskOverview';
import { TimerCard } from './TimerCard';

/** Goals beside the list; the rest are in their tree. */
const GOALS_SHOWN = 3;

/**
 * What stands beside the list on a wide pane, where the page used to be empty:
 * the task being timed, the goals, and how full the week is.
 */
export const TasksSide: FC<{
    /** Every task, the goals among them. */
    tasks: Task[];
    /** The tasks the list is of. */
    listed: Task[];
    /** The projects to keep the list to, in place of the goals, when it is long. */
    projects?: ReactNode;
    /** Turn the page to the goals; left out when it is turned to them. */
    onGoals?: () => void;
}> = ({ tasks, listed, projects, onGoals }) => (
    <aside className="zenith-tside">
        <TimerCard />
        {projects}
        {!projects && onGoals && <SideGoals tasks={tasks} onGoals={onGoals} />}
        <SideWeek tasks={listed} />
    </aside>
);

const SideGoals: FC<{ tasks: Task[]; onGoals: () => void }> = ({ tasks, onGoals }) => {
    const t = useTranslation();
    const on = useFeature('tasks.goals');
    const goalTag = useZenithStore((s) => s.settings.tasksGoalTag);
    const projects = useZenithStore((s) => s.projects);
    const goals = useMemo(
        () =>
            on
                ? buildGoals(tasks, goalTag, projectSteps(projects, tasks)).filter(
                      (goal) => goal.status !== 'done' && goal.status !== 'cancelled'
                  )
                : [],
        [on, tasks, goalTag, projects]
    );
    if (goals.length === 0) return null;
    const today = getTodayString();
    return (
        <section className="zenith-tside__part">
            <h3 className="zenith-tside__title">{t('tasks.tab.goals')}</h3>
            {goals.slice(0, GOALS_SHOWN).map((goal) => {
                const when = goal.task?.dueDate ? marginText(goal.task, today, t, false) : null;
                const percent = Math.round(goal.progress * 100);
                return (
                    <button
                        key={goal.key}
                        type="button"
                        className="zenith-tside__goal"
                        title={`${goal.title} · ${percent}%`}
                        onClick={onGoals}
                    >
                        <span className="zenith-tside__name">{goal.title}</span>
                        {when?.text && (
                            <span className={`zenith-tside__when is-${when.tone}`}>
                                {when.text}
                            </span>
                        )}
                        <span className="zenith-tside__bar" aria-hidden="true">
                            <i style={{ width: `${percent}%` }} />
                        </span>
                    </button>
                );
            })}
            {goals.length > GOALS_SHOWN && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--link zenith-btn--inline zenith-tside__more"
                    onClick={onGoals}
                >
                    {t('tasks.goals.all')}
                </button>
            )}
        </section>
    );
};

/** The week in seven bars, today's in the accent. */
const SideWeek: FC<{ tasks: Task[] }> = ({ tasks }) => {
    const t = useTranslation();
    const weekStart = useZenithStore((s) => s.settings.journalWeekStart);
    const today = getTodayString();
    const { days, freest } = useMemo(
        () => weekLoad(tasks, today, weekStart),
        [tasks, today, weekStart]
    );
    const most = Math.max(...days.map((day) => day.count));
    if (most === 0) return null;
    const locale = intlLocale(t.locale);
    const names = weekdayLabels(locale, weekStart);
    return (
        <section className="zenith-tside__part">
            <h3 className="zenith-tside__title">{t('tasks.week.title')}</h3>
            <ol className="zenith-tside__week">
                {days.map((day, i) => {
                    const full = isoToDate(day.date).toLocaleDateString(locale, {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                    });
                    const said = `${full}: ${t.plural('calendar.lens.count', day.count)}`;
                    return (
                        <li
                            key={day.date}
                            className={day.date === today ? 'is-today' : ''}
                            aria-label={said}
                            title={said}
                        >
                            <span className="zenith-tside__column" aria-hidden="true">
                                <i style={{ height: `${(day.count / most) * 100}%` }} />
                            </span>
                            <span aria-hidden="true">{names[i]}</span>
                        </li>
                    );
                })}
            </ol>
            {freest && (
                <p className="zenith-tside__note">
                    {t('tasks.week.freest', {
                        day: isoToDate(freest).toLocaleDateString(locale, { weekday: 'long' }),
                    })}
                </p>
            )}
        </section>
    );
};
