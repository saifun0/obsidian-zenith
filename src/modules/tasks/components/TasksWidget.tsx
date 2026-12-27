import React, { useMemo, type FC } from 'react';
import { CircleCheck } from 'lucide-react';
import { useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { ICON } from '../../../components/shared/iconSize';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { useCardNote, useCardRoom } from '../../dashboard/cardRoom';
import { WidgetEmpty } from '../../dashboard/components/WidgetEmpty';
import { isClosingOf, useClosingTasks } from '../services/closingTasks';
import { dayTasks } from '../services/widgetTasks';
import { TaskLines } from './TaskLines';
import { useListedTasks } from './useListedTasks';

/** Rows before "3 more". */
const SHOWN = 8;

/**
 * The day's tasks on the dashboard, in the rows every day has: what is late,
 * what is due, what is under way. What is closed goes down under "Done"; a
 * press on a task opens it, its subtasks with it.
 */
export const TasksWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const tasks = useListedTasks();
    const closings = useClosingTasks((s) => s.items);
    const { open } = useCardRoom();
    const today = getTodayString();
    const day = useMemo(() => {
        const held = Object.values(closings).filter((c) => c.phase === 'held');
        return dayTasks(tasks, today, (task) => held.some((c) => isClosingOf(c, task)));
    }, [tasks, closings, today]);

    const note = [
        day.late > 0 && t.plural('tasks.widget.say.overdue', day.late),
        day.today > 0 && t.plural('tasks.widget.say.today', day.today),
    ].filter(Boolean);
    if (note.length === 0 && day.ahead > 0) {
        note.push(t.plural('tasks.widget.say.ahead', day.ahead));
    }
    useCardNote(note.join(' · '));

    if (day.open.length + day.done.length === 0) {
        return (
            <WidgetEmpty icon={<CircleCheck size={ICON.sm} />}>
                {t('tasks.widget.noActive')}
            </WidgetEmpty>
        );
    }
    return (
        <TaskLines
            tasks={[...day.open, ...day.done]}
            day={today}
            limit={SHOWN}
            onMore={open}
            asGiven
            tagged
        />
    );
};
