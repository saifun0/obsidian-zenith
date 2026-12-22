import type { App } from 'obsidian';
import { describe, expect, it, vi } from 'vitest';
import { noteLocalEdit, wasEditedHere } from '../src/core/localEdits';
import type { JournalTracker } from '../src/core/journalConfig';
import { addDays } from '../src/core/calendarDates';
import type { JournalEntry, TrackerValue } from '../src/store/journalSlice';
import type { Task } from '../src/store/taskSlice';
import { missingUsual } from '../src/modules/journal/services/usualDay';
import {
    autoValue,
    finishedBetween,
    trackersOfProgress,
    trackersOfTask,
} from '../src/modules/journal/services/autoHabits';
import { lateTasks, spreadOverdue } from '../src/modules/tasks/services/spreadOverdue';
import { repeatHint } from '../src/modules/tasks/services/repeatHint';
import { parseRecurrence } from '../src/modules/tasks/services/recurrence';
import { dayPlan, mainTaskOf } from '../src/modules/journal/services/dayPlan';
import { weekToReview } from '../src/modules/journal/services/autoReview';

/** A Tuesday. */
const TODAY = '2026-12-22';

const tracker = (
    id: string,
    kind: JournalTracker['kind'],
    over: Partial<JournalTracker> = {}
): JournalTracker => ({
    id,
    label: id,
    icon: 'x',
    color: '#000',
    kind,
    ...over,
});
const entry = (date: string, values: Record<string, TrackerValue>, texts = {}): JournalEntry => ({
    date,
    values,
    texts,
    filePath: `Journal/${date}.md`,
    tags: [],
    body: '',
    words: 0,
    mtime: 0,
});
const task = (title: string, over: Partial<Task> = {}): Task =>
    ({
        id: title,
        title,
        status: 'todo',
        completed: false,
        priority: 'none',
        tags: [],
        subtasks: [],
        filePath: 'Tasks.md',
        lineNumber: 1,
        createdAt: '',
        ...over,
    }) as Task;
const done = (title: string, doneDate: string, over: Partial<Task> = {}) =>
    task(title, { id: `${title}${doneDate}`, status: 'done', completed: true, doneDate, ...over });

/** The last `n` days, each given what `of` says of it. */
const history = (n: number, of: (date: string, i: number) => Record<string, TrackerValue>) =>
    new Map(
        Array.from({ length: n }, (_, k) => {
            const date = addDays(TODAY, -(k + 1));
            return [date, entry(date, of(date, k + 1))] as const;
        })
    );
const isWeekday = (date: string, day: number) => new Date(`${date}T12:00:00`).getDay() === day;

describe('a day as usual', () => {
    const mood = tracker('mood', 'scale');
    const sleep = tracker('sleep', 'check');
    const water = tracker('water', 'number');

    it('answers with what is most often answered', () => {
        const past = history(10, (_, i) => ({ mood: i <= 3 ? 3 : 4, sleep: true, water: i }));
        expect(missingUsual([mood, sleep, water], past, TODAY).map((m) => m.value)).toEqual([
            4,
            true,
            5,
        ]);
    });

    it('does not ask about what is seldom recorded', () => {
        const past = history(10, (_, i) => (i <= 4 ? { mood: 4, sleep: true } : { mood: 4 }));
        expect(missingUsual([mood, sleep], past, TODAY).map((m) => m.tracker.id)).toEqual(['mood']);
    });

    it('leaves alone what the day already says, a rest day included', () => {
        const past = history(10, () => ({ mood: 4, sleep: true, water: 2 }));
        past.set(TODAY, entry(TODAY, { mood: 1, water: 0 }, { sleep: 'rest' }));
        expect(missingUsual([mood, sleep, water], past, TODAY)).toEqual([]);
    });

    it('knows a habit of one weekday', () => {
        const sport = tracker('sport', 'check');
        const tuesdays = history(28, (d) => ({
            mood: 4,
            ...(isWeekday(d, 2) ? { sport: true } : {}),
        }));
        expect(missingUsual([sport], tuesdays, TODAY)).toHaveLength(1);
        const notTuesdays = history(28, (d) => ({
            mood: 4,
            ...(isWeekday(d, 2) ? {} : { sport: true }),
        }));
        expect(missingUsual([sport], notTuesdays, TODAY)).toEqual([]);
    });

    it('says nothing until there is something to go by, or of a habit being quit', () => {
        expect(
            missingUsual(
                [mood],
                history(4, () => ({ mood: 4 })),
                TODAY
            )
        ).toEqual([]);
        const quit = tracker('smoke', 'check', { mode: 'quit' });
        expect(
            missingUsual(
                [quit],
                history(10, () => ({ smoke: true })),
                TODAY
            )
        ).toEqual([]);
    });
});

describe('habits that tick themselves', () => {
    const sport = tracker('sport', 'check', { label: 'Спорт' });

    it('matches a tag to the key or the label, nested tags too', () => {
        for (const tag of ['sport', '#Sport', 'спорт', 'sport/legs'])
            expect(trackersOfTask({ tags: [tag] }, [sport])).toEqual([sport]);
        for (const tag of ['sports', 'transport', 'legs/sport'])
            expect(trackersOfTask({ tags: [tag] }, [sport])).toEqual([]);
    });

    it('writes only what finishing a task can say', () => {
        expect(autoValue(sport)).toBe(true);
        expect(autoValue(tracker('a', 'number'))).toBe(1);
        expect(autoValue(tracker('a', 'number', { unit: 'km' }))).toBeNull();
        expect(autoValue(tracker('a', 'scale'))).toBeNull();
        expect(autoValue({ ...sport, mode: 'quit' })).toBeNull();
    });

    it('reads a book as reading, and a film as nothing of the kind', () => {
        const reading = tracker('x', 'check', { label: 'Чтение' });
        expect(trackersOfProgress({ id: 'book', label: 'Книга' }, [reading])).toEqual([reading]);
        expect(trackersOfProgress({ id: 'movie', label: 'Фильм' }, [reading])).toEqual([]);
    });

    it('sees a task being finished, and being taken back', () => {
        const open = [task('Leg day')];
        const closed = [done('Leg day', TODAY)];
        expect(finishedBetween(open, closed, TODAY).finished).toHaveLength(1);
        expect(finishedBetween(closed, open, TODAY).reopened).toHaveLength(1);
        expect(finishedBetween(closed, closed, TODAY)).toEqual({ finished: [], reopened: [] });
    });

    it('takes no notice of a note read for the first time, or of another day', () => {
        expect(finishedBetween([], [done('Leg day', TODAY)], TODAY).finished).toEqual([]);
        expect(
            finishedBetween([task('Leg day')], [done('Leg day', '2026-12-01')], TODAY).finished
        ).toEqual([]);
    });

    it('sees each round of a repeating task', () => {
        const before = [task('Run'), done('Run', '2026-12-21')];
        const after = [task('Run'), done('Run', TODAY), done('Run', '2026-12-21')];
        expect(finishedBetween(before, after, TODAY).finished).toHaveLength(1);
    });
});

describe('whose edit it was', () => {
    const app = (path?: string) =>
        ({ workspace: { getActiveFile: () => (path ? { path } : null) } }) as unknown as App;

    it("is ours for a while after Zenith wrote the note, and never a stranger's", () => {
        vi.stubGlobal('activeDocument', { hasFocus: () => true });
        noteLocalEdit('a.md', 1000);
        expect(wasEditedHere(app(), 'a.md', 5000)).toBe(true);
        expect(wasEditedHere(app(), 'b.md', 5000)).toBe(false);
        expect(wasEditedHere(app(), 'a.md', 60_000)).toBe(false);
        expect(wasEditedHere(app('b.md'), 'b.md', 5000)).toBe(true);
        vi.stubGlobal('activeDocument', { hasFocus: () => false });
        expect(wasEditedHere(app('b.md'), 'b.md', 5000)).toBe(false);
        vi.unstubAllGlobals();
    });
});

describe('dealing out the overdue', () => {
    const late = (n: number, over: Partial<Task> = {}) =>
        Array.from({ length: n }, (_, i) =>
            task(`late ${i}`, { dueDate: addDays(TODAY, -n + i), ...over })
        );

    it('gives each a day, the most important nearest, three to a day', () => {
        const tasks = [...late(6), task('urgent', { dueDate: '2026-12-20', priority: 'urgent' })];
        const moves = spreadOverdue(tasks, TODAY);
        expect(moves).toHaveLength(7);
        expect(moves[0]).toMatchObject({
            to: TODAY,
            patch: { dueDate: TODAY },
            undo: { dueDate: '2026-12-20' },
        });
        expect(moves[0].task.title).toBe('urgent');
        expect(moves.map((m) => m.to)).toEqual([
            ...Array(3).fill(TODAY),
            ...Array(3).fill('2026-12-23'),
            '2026-12-24',
        ]);
    });

    it('steps over a day that is full, by count or by hours', () => {
        const own = Array.from({ length: 6 }, (_, i) => task(`own ${i}`, { dueDate: TODAY }));
        expect(spreadOverdue([...own, ...late(1)], TODAY)[0].to).toBe('2026-12-23');
        const minutesOn = (d: string) => (d === TODAY ? 480 : 0);
        expect(spreadOverdue(late(1), TODAY, { minutesOn, dayHours: 8 })[0].to).toBe('2026-12-23');
        expect(spreadOverdue(late(1), TODAY, { skipToday: true })[0].to).toBe('2026-12-23');
    });

    it('moves the date that is late, and leaves the rest alone', () => {
        const planned = task('planned', { scheduledDate: '2026-12-20' });
        const ahead = task('ahead', { scheduledDate: '2026-12-20', dueDate: '2026-12-30' });
        const habit = task('habit', { dueDate: '2026-12-20', habit: true });
        expect(
            lateTasks([planned, ahead, habit, done('x', TODAY, { dueDate: '2026-12-01' })], TODAY)
        ).toEqual([planned]);
        expect(spreadOverdue([planned], TODAY)[0].patch).toEqual({ scheduledDate: TODAY });
    });

    it('leaves nothing behind however long the pile', () => {
        expect(spreadOverdue(late(80), TODAY).every((m) => m.to >= TODAY)).toBe(true);
    });
});

describe('a task that keeps coming back', () => {
    const at = (title: string, ...days: string[]) => days.map((d) => done(title, d));

    it('offers the repeat its dates describe, in words the notes read', () => {
        const cases = [
            [['2026-12-19', '2026-12-20', '2026-12-21'], 'every day', '2026-12-22'],
            [['2026-12-01', '2026-12-08', '2026-12-16'], 'every week on Tuesday', '2026-12-22'],
            [
                ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21'],
                'every weekday',
                '2026-12-22',
            ],
            [['2026-10-20', '2026-11-20', '2026-12-20'], 'every month', '2027-01-19'],
        ] as const;
        for (const [days, rule, next] of cases) {
            expect(repeatHint(at('Water the plants', ...days), TODAY, [])).toMatchObject({
                rule,
                next,
            });
            expect(parseRecurrence(rule)).not.toBeNull();
        }
    });

    it('is quiet about no rhythm, too few times, long ago, a refusal, or a repeat already there', () => {
        const weekly = at('Call', '2026-12-01', '2026-12-08', '2026-12-15');
        expect(
            repeatHint(at('Call', '2026-12-01', '2026-12-03', '2026-12-18'), TODAY, [])
        ).toBeNull();
        expect(repeatHint(weekly.slice(1), TODAY, [])).toBeNull();
        expect(repeatHint(weekly, '2027-06-01', [])).toBeNull();
        expect(repeatHint(weekly, TODAY, ['call'])).toBeNull();
        expect(
            repeatHint([...weekly, task('call', { recurrence: 'every week' })], TODAY, [])
        ).toBeNull();
    });

    it('hands over the open one, to be given the rule instead of a twin', () => {
        const open = task('call  Mom', { dueDate: TODAY });
        const tasks = [...at('Call mom', '2026-12-01', '2026-12-08', '2026-12-15'), open];
        expect(repeatHint(tasks, TODAY, [])?.open).toBe(open);
    });
});

describe('the day put together', () => {
    it('runs by the clock, then by weight', () => {
        const plan = dayPlan(
            [
                task('some time'),
                task('important', { priority: 'high' }),
                task('noon', { dueTime: '12:00' }),
            ],
            [{ key: 'a', start: 570, end: 660, subject: 'Physics', room: '1' }]
        );
        expect(plan.map((i) => (i.kind === 'class' ? i.lesson.subject : i.task.title))).toEqual([
            'Physics',
            'noon',
            'important',
            'some time',
        ]);
    });

    it('offers the weightiest as the main thing, and nothing on a day of one', () => {
        const long = task('long', { priority: 'high', timerMinutes: 90 });
        expect(mainTaskOf([task('a'), task('b', { priority: 'high' }), long])).toBe(long);
        expect(mainTaskOf([long])).toBeNull();
    });
});

describe('the week that has ended', () => {
    const week = history(14, () => ({ mood: 4 }));

    it('is reviewed once', () => {
        const range = weekToReview(week, TODAY, 'mon', '');
        expect(range).toEqual({ period: 'week', start: '2026-12-14', end: '2026-12-20' });
        expect(weekToReview(week, TODAY, 'mon', '2026-12-14')).toBeNull();
        expect(weekToReview(week, TODAY, 'mon', '2026-12-07')).not.toBeNull();
    });

    it('is let go when hardly anything was written', () => {
        expect(
            weekToReview(
                history(3, () => ({ mood: 4 })),
                TODAY,
                'mon',
                ''
            )
        ).toBeNull();
    });
});
