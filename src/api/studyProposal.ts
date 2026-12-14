import { normalizeSchedule, type StudyLesson, type StudySchedule } from '../modules/study/studyModel';
import type { ZenithTimetableProposal } from './types';

/**
 * A timetable another plugin offers, held against the one Zenith has.
 *
 * Pure, so what the user is shown before agreeing is tested rather than
 * trusted: the count of classes that would come and go, and whether there is
 * anything to ask about at all.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What the proposal would save, read the way Zenith reads its own settings. */
export interface ProposedTimetable {
    schedule: StudySchedule;
    twoWeeks: boolean;
    /** Only what the proposal names; the rest stays as the user set it. */
    weekAnchor?: string;
    termStart?: string;
    termEnd?: string;
}

export interface TimetableChange {
    added: number;
    removed: number;
    bellsChanged: boolean;
    settingsChanged: boolean;
}

export interface CurrentTimetable {
    schedule: StudySchedule;
    twoWeeks: boolean;
    weekAnchor: string;
    termStart: string;
    termEnd: string;
}

const date = (v: unknown): string | undefined =>
    typeof v === 'string' && (v === '' || DATE.test(v)) ? v : undefined;

/**
 * The proposal as Zenith would keep it. Malformed lessons are dropped by the
 * same rules a hand edit meets; the two-week cycle, when not said, follows
 * from whether any lesson is for one week only.
 */
export function readProposal(raw: ZenithTimetableProposal): ProposedTimetable {
    const schedule = normalizeSchedule(raw);
    const twoWeeks =
        typeof raw.twoWeeks === 'boolean'
            ? raw.twoWeeks
            : schedule.lessons.some((l) => l.week !== 0);
    return {
        schedule,
        twoWeeks,
        weekAnchor: date(raw.weekAnchor),
        termStart: date(raw.termStart),
        termEnd: date(raw.termEnd),
    };
}

/** A lesson by what it says, not by its id: ids are made fresh on every read. */
function lessonKey(l: StudyLesson): string {
    return JSON.stringify([
        l.day,
        l.n ?? null,
        l.start ?? null,
        l.end ?? null,
        l.week,
        l.subject,
        l.kind,
        l.room ?? null,
        l.teacher ?? null,
        l.subgroup ?? null,
        l.note ?? null,
    ]);
}

function counts(lessons: readonly StudyLesson[]): Map<string, number> {
    const out = new Map<string, number>();
    for (const l of lessons) {
        const k = lessonKey(l);
        out.set(k, (out.get(k) ?? 0) + 1);
    }
    return out;
}

/** How many classes come and go — counted as a multiset, so a doubled class counts twice. */
export function compareTimetables(
    current: CurrentTimetable,
    next: ProposedTimetable
): TimetableChange {
    const before = counts(current.schedule.lessons);
    const after = counts(next.schedule.lessons);
    let added = 0;
    let removed = 0;
    for (const [k, n] of after) added += Math.max(0, n - (before.get(k) ?? 0));
    for (const [k, n] of before) removed += Math.max(0, n - (after.get(k) ?? 0));

    const bellsChanged =
        JSON.stringify(current.schedule.bells) !== JSON.stringify(next.schedule.bells);
    const settingsChanged =
        current.twoWeeks !== next.twoWeeks ||
        (next.weekAnchor !== undefined && next.weekAnchor !== current.weekAnchor) ||
        (next.termStart !== undefined && next.termStart !== current.termStart) ||
        (next.termEnd !== undefined && next.termEnd !== current.termEnd);

    return { added, removed, bellsChanged, settingsChanged };
}

export function isNoChange(change: TimetableChange): boolean {
    return !change.added && !change.removed && !change.bellsChanged && !change.settingsChanged;
}
