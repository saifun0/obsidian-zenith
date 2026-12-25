import type { Translator } from '../../../core/i18n';
import type { GoalNode } from './goalTree';
import { formatAmount } from './taskHours';

/**
 * How far along a goal is, in what it is counted in: "35 of 60 h", "8 of 12".
 * Its steps, where it asks for no amount of its own. Nothing for a goal that
 * has neither.
 */
export function goalMeasure(goal: GoalNode, t: Translator): string {
    const { target } = goal;
    if (target && !target.weekly) {
        const done = target.count ? goal.countUnder : goal.hoursUnder;
        return t(target.count ? 'tasks.goals.of' : 'tasks.goals.ofHours', {
            done: formatAmount(target, done, t.locale),
            total: formatAmount(target, target.amount, t.locale),
        });
    }
    return goal.total > 0 ? t('tasks.goals.of', { done: goal.done, total: goal.total }) : '';
}
