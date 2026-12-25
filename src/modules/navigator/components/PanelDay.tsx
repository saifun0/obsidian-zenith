import React, { useMemo, type FC } from 'react';
import { DayLine } from '../../../components/shared/DayLine';
import { dayTitle } from '../../../core/calendarDates';
import { toLocalIsoDate } from '../../../core/dateUtils';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useNow } from '../../../core/useNow';
import { useZenithStore } from '../../../store';
import { useDayClasses } from '../../journal/components/useDayClasses';
import { dayPlan, planParts } from '../../journal/services/dayPlan';
import { todaysTasks } from '../../journal/services/rituals';
import { formatMinutes } from '../../tasks-calendar/services/calendarTime';
import { useListedTasks } from '../../tasks/components/useListedTasks';
import { plainTitle } from '../../tasks/services/titleLinks';

/** The day's line at the top of the panel, on a day that has something at an hour. */
export const PanelDay: FC = () => {
    const t = useTranslation();
    const clock = useNow();
    const today = toLocalIsoDate(clock);
    const now = clock.getHours() * 60 + clock.getMinutes();
    const listed = useListedTasks();
    const classes = useDayClasses(today);
    const parts = useMemo(
        () =>
            planParts(dayPlan(todaysTasks(listed, today), classes), now).map((part) => ({
                ...part,
                title: plainTitle(part.title ?? ''),
            })),
        [listed, today, classes, now]
    );
    if (parts.length === 0) return null;
    const said = parts.map((p) => `${formatMinutes(p.start)} ${p.title}`);
    return (
        <DayLine
            size="small"
            parts={parts}
            now={now}
            label={[dayTitle(today, intlLocale(t.locale)), ...said].join(', ')}
        />
    );
};

/**
 * What stands at the end of a section's row: the tasks left for today, the
 * projects under way, the hour of the next class. Nothing where it is nothing.
 */
export function usePanelFigures(): Readonly<Record<string, string>> {
    const clock = useNow();
    const today = toLocalIsoDate(clock);
    const now = clock.getHours() * 60 + clock.getMinutes();
    const listed = useListedTasks();
    const classes = useDayClasses(today);
    const projects = useZenithStore((s) => s.projects);
    return useMemo(() => {
        const left = todaysTasks(listed, today).length;
        const active = projects.filter(
            (p) => p.status === 'active' || p.status === 'in-progress'
        ).length;
        const next = classes.map((c) => c.start).filter((start) => start > now);
        return {
            'tasks.view': left > 0 ? String(left) : '',
            'projects.view': active > 0 ? String(active) : '',
            'study.view': next.length > 0 ? formatMinutes(Math.min(...next)) : '',
        };
    }, [listed, today, classes, projects, now]);
}
