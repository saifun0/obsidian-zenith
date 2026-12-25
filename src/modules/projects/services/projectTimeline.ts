import { addDays, addMonths } from '../../../core/calendarDates';
import type { Project } from '../projectsTypes';
import { daysBetween } from './projectSheet';

/**
 * The projects on a line of months: where each runs from and to, where today
 * is, and how far behind the ones that are late have fallen.
 *
 * Pure, so the arithmetic is tested where it can be: the component only
 * turns these numbers into percentages of a track.
 */

/** How far back and ahead of today the line reaches, at most, in months. */
export const REACH_BACK = 4;
export const REACH_AHEAD = 6;

export interface TimelineRange {
    /** First day shown — the first of a month. */
    from: string;
    /** Last day shown — the last of a month. */
    to: string;
    /** Days from `from` to `to`, both counted. */
    days: number;
}

export interface TimelineMonth {
    /** The first of the month, `YYYY-MM-DD`. */
    iso: string;
    /** Where the month starts, as a share of the line, 0–1. */
    at: number;
    /** Whether a new year starts here — the label then carries the year. */
    newYear: boolean;
}

export interface TimelineBar {
    project: Project;
    /** Where the bar starts and ends, as shares of the line, 0–1. */
    start: number;
    end: number;
    /** The bar runs on past the left or right edge of the line. */
    cutStart: boolean;
    cutEnd: boolean;
    /** No start date: the deadline alone, drawn as a mark. */
    pointOnly: boolean;
    /** No deadline: the bar runs from its start to the edge, fading. */
    openEnd: boolean;
    /** Past its deadline and not over: from the deadline to today, in red. */
    late?: { start: number; end: number };
}

const firstOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`;
const lastOfMonth = (iso: string) => addDays(addMonths(firstOfMonth(iso), 1), -1);
const isOver = (p: Project) => p.status === 'completed' || p.status === 'archived';

/** The projects the line can place: those with a date, the archived left out. */
export function datedProjects(projects: readonly Project[]): Project[] {
    return projects.filter((p) => p.status !== 'archived' && (p.startDate || p.targetDate));
}

/**
 * The months the line spans: from the earliest date to the latest, today
 * always inside, widened to whole months — and held to four months back and
 * half a year ahead, so that one project finished in 2023 does not shrink this
 * autumn to a sliver.
 */
export function timelineRange(projects: readonly Project[], today: string): TimelineRange {
    const dates = [today];
    for (const p of projects) {
        if (p.startDate) dates.push(p.startDate);
        if (p.targetDate) dates.push(p.targetDate);
    }
    dates.sort();
    const floor = firstOfMonth(addMonths(today, -REACH_BACK));
    const ceil = lastOfMonth(addMonths(today, REACH_AHEAD));
    let from = firstOfMonth(dates[0]);
    let to = lastOfMonth(dates[dates.length - 1]);
    if (from < floor) from = floor;
    if (to > ceil) to = ceil;
    // A line of one month says nothing about time: three at least.
    if (daysBetween(from, to) < 85) to = lastOfMonth(addMonths(from, 2));
    return { from, to, days: daysBetween(from, to) + 1 };
}

/** Where a day falls on the line, 0 at the left edge of `from`, 1 at the right of `to`. */
export function placeOf(range: TimelineRange, iso: string): number {
    return daysBetween(range.from, iso) / range.days;
}

/** The months of the line, each with where it begins. */
export function timelineMonths(range: TimelineRange): TimelineMonth[] {
    const out: TimelineMonth[] = [];
    for (let iso = range.from; iso <= range.to; iso = addMonths(iso, 1)) {
        out.push({ iso, at: placeOf(range, iso), newYear: iso.slice(5, 7) === '01' });
    }
    return out;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** One project's bar on the line. */
export function timelineBar(project: Project, range: TimelineRange, today: string): TimelineBar {
    const { startDate, targetDate } = project;
    const pointOnly = !startDate && !!targetDate;
    const openEnd = !!startDate && !targetDate;
    const from = startDate ?? targetDate ?? today;
    // The deadline's own day is part of the project: the bar ends after it.
    const to = targetDate ? addDays(targetDate, 1) : addDays(range.to, 1);
    const start = placeOf(range, from);
    const end = placeOf(range, to);

    let late: TimelineBar['late'];
    if (targetDate && targetDate < today && !isOver(project)) {
        late = {
            start: clamp01(placeOf(range, addDays(targetDate, 1))),
            end: clamp01(placeOf(range, addDays(today, 1))),
        };
    }

    return {
        project,
        start: clamp01(start),
        end: clamp01(Math.max(end, start)),
        cutStart: start < 0,
        cutEnd: !openEnd && end > 1,
        pointOnly,
        openEnd,
        late,
    };
}
