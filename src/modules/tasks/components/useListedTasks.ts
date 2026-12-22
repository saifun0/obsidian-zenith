import { useMemo } from 'react';
import { getTodayString } from '../../../core/dateUtils';
import { useFeature } from '../../../core/useFeature';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { listedTasks } from '../services/goalTree';

/**
 * The tasks as the list shows them: the goals left to their tree, and their
 * steps that have a day among the rest.
 *
 * Whatever counts "today" beside the list goes by this, or two cards on one
 * dashboard give two numbers for one day.
 */
export function useListedTasks(): Task[] {
    const all = useZenithStore((s) => s.tasks);
    const goalsOn = useFeature('tasks.goals');
    const goalTag = useZenithStore((s) => s.settings.tasksGoalTag);
    const weekStart = useZenithStore((s) => s.settings.journalWeekStart);
    const today = getTodayString();
    return useMemo(
        () => (goalsOn ? listedTasks(all, goalTag, { today, weekStart }) : all),
        [goalsOn, all, goalTag, weekStart, today]
    );
}
