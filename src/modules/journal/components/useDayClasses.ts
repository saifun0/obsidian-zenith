import { useMemo } from 'react';
import { useZenithStore } from '../../../store';
import { useCalendarClasses } from '../../study/calendarClasses';
import type { PlanClass } from '../services/dayPlan';

const NONE: PlanClass[] = [];

/** One day's classes, from the timetable; none while the Study module is off. */
export function useDayClasses(date: string): PlanClass[] {
    const on = useZenithStore((s) => s.settings.activeModuleIds.includes('study'));
    const dates = useMemo(() => [date], [date]);
    return useCalendarClasses(dates, on)?.get(date) ?? NONE;
}
