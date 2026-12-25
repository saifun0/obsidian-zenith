import React, { useMemo, type CSSProperties, type FC } from 'react';
import { Target } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { ICON } from '../../../components/shared/iconSize';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { useCardNote } from '../../dashboard/cardRoom';
import { WidgetEmpty } from '../../dashboard/components/WidgetEmpty';
import { buildGoals, habitsUnder, type GoalNode } from '../services/goalTree';
import { askForGoals } from '../services/taskViewState';
import { quotaShown } from '../services/taskHours';
import { projectSteps } from '../../projects/services/projectGoals';
import { goalMeasure } from '../services/goalMeasure';
import { QuotaTally } from './QuotaTally';

/** Goals on the card; the rest are a press away, in the tree. */
const SHOWN = 5;

/**
 * The goals on the dashboard: each by name, how far along it is, and the
 * week's hours of its habits, which can be put in from here. A press on a goal
 * opens the tree.
 */
export const GoalsWidget: FC<DashboardWidgetProps> = () => {
    const { plugin } = useApp();
    const t = useTranslation();
    const tasks = useZenithStore((s) => s.tasks);
    const goalTag = useZenithStore((s) => s.settings.tasksGoalTag);
    const timerOn = useFeature('tasks.timer');
    const projects = useZenithStore((s) => s.projects);
    const goals = useMemo(
        () =>
            buildGoals(tasks, goalTag, projectSteps(projects, tasks)).filter(
                (goal) => goal.status !== 'done' && goal.status !== 'cancelled'
            ),
        [tasks, goalTag, projects]
    );
    useCardNote(goals.length ? t.plural('tasks.goals.active', goals.length) : '');

    const open = () => {
        askForGoals();
        void plugin.moduleManager.get('tasks')?.activateView();
    };

    if (goals.length === 0) {
        return <WidgetEmpty icon={<Target size={ICON.sm} />}>{t('tasks.goals.empty')}</WidgetEmpty>;
    }

    const hidden = goals.length - SHOWN;
    return (
        <>
            <ul className="zenith-wgoals">
                {goals.slice(0, SHOWN).map((goal) => (
                    <GoalLine key={goal.key} goal={goal} timerOn={timerOn} onOpen={open} />
                ))}
            </ul>
            {hidden > 0 && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-wmore"
                    onClick={open}
                >
                    {t('tasks.lines.more', { count: hidden })}
                </button>
            )}
        </>
    );
};

/** One goal on the card. */
const GoalLine: FC<{ goal: GoalNode; timerOn: boolean; onOpen: () => void }> = ({
    goal,
    timerOn,
    onOpen,
}) => {
    const t = useTranslation();
    const habits = habitsUnder(goal).filter((habit) => quotaShown(habit.target, timerOn));
    const measure = goalMeasure(goal, t);
    return (
        <li>
            <button
                type="button"
                className="zenith-wline"
                title={goal.next && t('tasks.goals.nextIs', { name: goal.next.title })}
                onClick={onOpen}
            >
                <span className="zenith-wline__name">{goal.title}</span>
                {measure && <span className="zenith-wline__end">{measure}</span>}
            </button>
            <span
                className="zenith-wbar"
                style={{ '--zenith-wbar': `${goal.progress * 100}%` } as CSSProperties}
                role="progressbar"
                aria-label={goal.title}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(goal.progress * 100)}
            >
                <span className="zenith-wbar__fill" />
            </span>
            {habits.map((habit) => (
                <span key={habit.key} className="zenith-wgoals__habit">
                    <span className="zenith-wcap">{habit.title}</span>
                    <QuotaTally item={habit} />
                </span>
            ))}
        </li>
    );
};
