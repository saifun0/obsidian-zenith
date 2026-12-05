import { addDays, isoToDate, startOfWeek } from '../../core/calendarDates';
import { daysBetweenIso } from '../../core/dateUtils';
import { lessonTimes, type StudyLesson, type StudySchedule } from './studyModel';

/**
 * Where "now" falls in the timetable: which week of the cycle, which lessons
 * today, what is on now and what comes next.
 *
 * Pure, with the date and the minute passed in, so the widget, the view, the
 * reminders and the tests all ask the same function the same question.
 */

export interface StudyOptions {
    twoWeeks: boolean;
    /**
     * The Monday of a week that is the cycle's first. Empty: odd ISO weeks
     * are the first — a guess, and the reason "this week is the second one"
     * is one click away.
     */
    anchor: string;
    /** 0: every subgroup's lessons; 1, 2…: that subgroup's and the whole group's. */
    subgroup: number;
    termStart: string;
    termEnd: string;
}

/** Which week of the cycle `date` is in: always 1 without a cycle. */
export function weekOfCycle(date: string, opts: Pick<StudyOptions, 'twoWeeks' | 'anchor'>): 1 | 2 {
    if (!opts.twoWeeks) return 1;
    const monday = startOfWeek(date, 'mon');
    // With no anchor of its own, a fixed one: the Monday of ISO week 1 of
    // 2026. The ISO week's parity was used, and it does not alternate across a
    // 53-week year — week 53 and the next week 1 are both odd, so the same
    // week came twice (2026-12-28, 2027-01-04). This anchor agrees with that
    // parity all through 2026 and keeps alternating after it.
    const anchor = opts.anchor || '2025-12-29';
    const weeks = Math.round(daysBetweenIso(startOfWeek(anchor, 'mon'), monday) / 7);
    return ((weeks % 2) + 2) % 2 === 0 ? 1 : 2;
}

/** The anchor that makes the week of `date` the given one. */
export function anchorFor(date: string, week: 1 | 2): string {
    const monday = startOfWeek(date, 'mon');
    return week === 1 ? monday : addDays(monday, -7);
}

export type TermState = 'none' | 'before' | 'in' | 'after';

export function termState(
    date: string,
    opts: Pick<StudyOptions, 'termStart' | 'termEnd'>
): TermState {
    if (!opts.termStart && !opts.termEnd) return 'none';
    if (opts.termStart && date < opts.termStart) return 'before';
    if (opts.termEnd && date > opts.termEnd) return 'after';
    return 'in';
}

/** 1 Monday … 7 Sunday. */
export function isoDay(date: string): number {
    const d = isoToDate(date).getDay();
    return d === 0 ? 7 : d;
}

export interface DayLesson {
    lesson: StudyLesson;
    /** Minutes from midnight. */
    start: number;
    end: number;
}

/** Does this lesson happen in week `week` for this subgroup? */
export function lessonApplies(
    lesson: StudyLesson,
    week: 1 | 2,
    opts: Pick<StudyOptions, 'twoWeeks' | 'subgroup'>
): boolean {
    if (opts.twoWeeks && lesson.week !== 0 && lesson.week !== week) return false;
    if (opts.subgroup && lesson.subgroup && lesson.subgroup !== opts.subgroup) return false;
    return true;
}

/** A weekday's lessons in a given week of the cycle, earliest first. */
export function lessonsForDay(
    schedule: StudySchedule,
    day: number,
    week: 1 | 2,
    opts: Pick<StudyOptions, 'twoWeeks' | 'subgroup'>
): DayLesson[] {
    const out: DayLesson[] = [];
    for (const lesson of schedule.lessons) {
        if (lesson.day !== day || !lessonApplies(lesson, week, opts)) continue;
        const times = lessonTimes(lesson, schedule.bells);
        if (times) out.push({ lesson, ...times });
    }
    return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** The lessons on a date — none outside the term. */
export function lessonsOn(schedule: StudySchedule, date: string, opts: StudyOptions): DayLesson[] {
    const term = termState(date, opts);
    if (term === 'before' || term === 'after') return [];
    return lessonsForDay(schedule, isoDay(date), weekOfCycle(date, opts), opts);
}

export type DayState =
    | { kind: 'free' }
    | { kind: 'before'; next: DayLesson; minutesUntil: number }
    | {
          kind: 'during';
          current: DayLesson;
          next?: DayLesson;
          minutesLeft: number;
          fraction: number;
      }
    | { kind: 'break'; next: DayLesson; minutesUntil: number; previous: DayLesson }
    | { kind: 'after'; last: DayLesson };

/**
 * What the day is doing at `now` (minutes from midnight). Two lessons at
 * once — both subgroups shown — count as one slot: the first of them is
 * "current", and the next is whatever starts after it ends.
 */
export function dayState(lessons: readonly DayLesson[], now: number): DayState {
    if (!lessons.length) return { kind: 'free' };
    const current = lessons.find((l) => l.start <= now && now < l.end);
    if (current) {
        // What starts after now — not only after this one ends: a class that
        // overlaps it, starting later and ending later, was never "next",
        // and never "current" either, so it was not on the card at all.
        const next = lessons.find((l) => l !== current && l.start > now);
        return {
            kind: 'during',
            current,
            next,
            minutesLeft: current.end - now,
            fraction: (now - current.start) / (current.end - current.start),
        };
    }
    const next = lessons.find((l) => l.start > now);
    if (!next) return { kind: 'after', last: lessons[lessons.length - 1] };
    const previous = [...lessons].reverse().find((l) => l.end <= now);
    return previous
        ? { kind: 'break', next, minutesUntil: next.start - now, previous }
        : { kind: 'before', next, minutesUntil: next.start - now };
}

/**
 * The day's time slots: lessons sharing a start and an end are one — both
 * subgroups' labs at 10:10 are one class period, not two. What "3 classes
 * today" counts.
 */
export function slotsOf(lessons: readonly DayLesson[]): DayLesson[][] {
    const out: DayLesson[][] = [];
    for (const l of lessons) {
        const slot = out.find((s) => s[0].start === l.start && s[0].end === l.end);
        if (slot) slot.push(l);
        else out.push([l]);
    }
    return out;
}

/** A stretch of the day's line: a class period, or the break between two. */
export interface DayLinePart {
    /** The period's lessons — more than one when subgroups share it. Empty for a break. */
    lessons: DayLesson[];
    /** Minutes from midnight. */
    start: number;
    end: number;
    /** Where it lies on the line and how long it is, in percent of the day. */
    left: number;
    width: number;
    /** Behind now, under it, or ahead of it. */
    state: 'past' | 'now' | 'later';
    /** How much of it has gone by, in percent: all of what is behind now, none of what is ahead. */
    done: number;
}

export interface DayLine {
    /** The first class's start and the last one's end. */
    from: number;
    to: number;
    /** Periods and the breaks between them, in order, covering the line end to end. */
    parts: DayLinePart[];
    /** Where now stands on the line, in percent — null before the first class and after the last. */
    now: number | null;
    /** The period now is in, if it is in one. */
    current?: DayLinePart;
}

/**
 * The day laid out as one line, from the first class to the end of the last:
 * each period a stretch of it, each break the stretch between two, and how
 * far along every one of them `now` has come. With `now` null the day is
 * simply drawn, none of it gone.
 *
 * Breaks are parts in their own right rather than whatever is left between
 * the classes, because the line fills as the day goes and a break fills too:
 * ten minutes into a twenty-minute one, half of it is behind.
 */
export function dayLine(lessons: readonly DayLesson[], now: number | null): DayLine | null {
    if (!lessons.length) return null;
    const slots = slotsOf(lessons)
        .map((slot) => ({ lessons: slot, start: slot[0].start, end: slot[0].end }))
        .sort((a, b) => a.start - b.start || a.end - b.end);
    const from = slots[0].start;
    const to = Math.max(...slots.map((s) => s.end));
    const span = Math.max(1, to - from);

    const part = (lessonsIn: DayLesson[], start: number, end: number): DayLinePart => {
        const ahead = now === null || now < start;
        const behind = now !== null && now >= end;
        return {
            lessons: lessonsIn,
            start,
            end,
            left: ((start - from) / span) * 100,
            width: ((end - start) / span) * 100,
            state: ahead ? 'later' : behind ? 'past' : 'now',
            done: ahead ? 0 : behind ? 100 : ((now - start) / (end - start)) * 100,
        };
    };

    const parts: DayLinePart[] = [];
    // How far the day has been drawn: a break is what lies between this and
    // the next period's start. Periods that overlap leave none.
    let edge = from;
    for (const slot of slots) {
        const last = parts[parts.length - 1];
        if (last && last.lessons.length > 0 && slot.start < edge) {
            // Overlapping periods are one stretch of the line: drawn apart,
            // the later one lay on top of the earlier.
            parts[parts.length - 1] = part(
                [...last.lessons, ...slot.lessons],
                last.start,
                Math.max(last.end, slot.end)
            );
        } else {
            if (slot.start > edge) parts.push(part([], edge, slot.start));
            parts.push(part(slot.lessons, slot.start, slot.end));
        }
        edge = Math.max(edge, slot.end);
    }

    const inDay = now !== null && now >= from && now <= to;
    return {
        from,
        to,
        parts,
        now: inDay ? ((now - from) / span) * 100 : null,
        current: parts.find((p) => p.lessons.length > 0 && p.state === 'now'),
    };
}

/** The next day after `date` with lessons, within two weeks — or null. */
export function nextStudyDay(
    schedule: StudySchedule,
    date: string,
    opts: StudyOptions
): { date: string; lessons: DayLesson[] } | null {
    for (let i = 1; i <= 14; i++) {
        const day = addDays(date, i);
        const lessons = lessonsOn(schedule, day, opts);
        if (lessons.length) return { date: day, lessons };
    }
    return null;
}

/** The next date a subject is taught, after `date` — for "homework for next class". */
export function nextOccurrence(
    schedule: StudySchedule,
    subject: string,
    date: string,
    opts: StudyOptions
): string | null {
    for (let i = 1; i <= 28; i++) {
        const day = addDays(date, i);
        if (lessonsOn(schedule, day, opts).some((l) => l.lesson.subject === subject)) return day;
    }
    return null;
}

/** Lessons in a week, by weekday — what the view's grid and the week strip draw. */
export function weekLessons(
    schedule: StudySchedule,
    week: 1 | 2,
    opts: Pick<StudyOptions, 'twoWeeks' | 'subgroup'>
): Map<number, DayLesson[]> {
    const out = new Map<number, DayLesson[]>();
    for (let day = 1; day <= 7; day++) out.set(day, lessonsForDay(schedule, day, week, opts));
    return out;
}

/** Weekdays to show: Monday to Friday always, Saturday and Sunday when anything is on them. */
export function shownDays(schedule: StudySchedule): number[] {
    const days = [1, 2, 3, 4, 5];
    for (const day of [6, 7]) if (schedule.lessons.some((l) => l.day === day)) days.push(day);
    return days;
}

// ── Reminders ────────────────────────────────────────

export interface StudyEvent {
    key: string;
    at: number;
    date: string;
    lessonId: string;
    start: number;
}

const localMs = (date: string, minutes: number) => {
    const d = isoToDate(date);
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return d.getTime();
};

/** A reminder `before` minutes ahead of each lesson in `[from, to)`. */
export function studyEvents(
    schedule: StudySchedule,
    opts: StudyOptions,
    from: number,
    to: number,
    before: number
): StudyEvent[] {
    const out: StudyEvent[] = [];
    const first = new Date(from);
    let date = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(first.getDate()).padStart(2, '0')}`;
    // Covers a reminder due before midnight for a lesson just after it.
    date = addDays(date, -1);
    for (let guard = 0; guard < 60; guard++) {
        if (localMs(date, 0) - before * 60_000 >= to) break;
        const lessons = lessonsOn(schedule, date, opts);
        // Two subgroups at the same time are one moment to be told about.
        const seen = new Set<number>();
        for (const l of lessons) {
            if (seen.has(l.start)) continue;
            seen.add(l.start);
            const at = localMs(date, l.start) - before * 60_000;
            if (at >= from && at < to) {
                out.push({
                    key: `study:${date}:${l.start}`,
                    at,
                    date,
                    lessonId: l.lesson.id,
                    start: l.start,
                });
            }
        }
        date = addDays(date, 1);
    }
    return out;
}
