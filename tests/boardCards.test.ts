import { describe, expect, it } from 'vitest';
import type { DayLinePart } from '../src/components/shared/DayLine';
import type { Task } from '../src/store/taskSlice';
import { translatorFor } from '../src/core/i18n';
import { dayWords, greetingKey } from '../src/modules/dashboard/services/dayWords';
import { dayTasks } from '../src/modules/tasks/services/widgetTasks';
import { goalMeasure } from '../src/modules/tasks/services/goalMeasure';
import type { GoalNode } from '../src/modules/tasks/services/goalTree';
import { weekAhead } from '../src/modules/tasks-calendar/services/weekAhead';
import { buildCalendar } from '../src/modules/tasks-calendar/services/calendarTasks';

/** What the dashboard's cards say, decided away from the cards. */

const TODAY = '2026-09-24';
let line = 0;
const task = (title: string, over: Partial<Task> = {}): Task =>
    ({
        id: `Inbox.md:${++line}`,
        title,
        status: 'todo',
        completed: false,
        priority: 'none',
        tags: [],
        filePath: 'Inbox.md',
        lineNumber: line,
        subtasks: [],
        ...over,
    }) as unknown as Task;
const names = (tasks: Task[]) => tasks.map((t) => t.title);

describe('the day in words', () => {
    const part = (id: string, start: number, end: number) =>
        ({ id, title: id, start, end }) as unknown as DayLinePart;
    const day = [part('lunch', 780, 840), part('call', 600, 660), part('standup', 570, 600)];

    it('says what is on, what is next and the first free hour', () => {
        const words = dayWords(day, 581);
        expect(words.now?.id).toBe('standup');
        expect(words.next?.id).toBe('call');
        expect(words.free).toEqual({ start: 660, end: 780 });
    });

    it('takes the one that began last when two are on at once', () => {
        expect(dayWords([part('work', 540, 720), part('call', 600, 660)], 610).now?.id).toBe(
            'call'
        );
    });

    it('finds no free hour once the day is over', () => {
        expect(dayWords(day, 22 * 60)).toEqual({ now: null, next: null, free: null });
    });

    it('greets by the hour', () => {
        expect([3, 9, 14, 20].map(greetingKey)).toEqual([
            'dashboard.goodNight',
            'dashboard.goodMorning',
            'dashboard.goodAfternoon',
            'dashboard.goodEvening',
        ]);
    });
});

describe('the tasks card', () => {
    it('lists the late, then today by the clock, then what is under way', () => {
        const day = dayTasks(
            [
                task('doing', { status: 'in-progress' }),
                task('noon', { dueDate: TODAY, dueTime: '12:00' }),
                task('nine', { dueDate: TODAY, dueTime: '09:00' }),
                task('late', { dueDate: '2026-09-20' }),
                task('later', { dueDate: '2026-10-01' }),
                task('closed', { status: 'done', doneDate: TODAY }),
                task('closed before', { status: 'done', doneDate: '2026-09-01' }),
            ],
            TODAY
        );
        expect(names(day.open)).toEqual(['late', 'nine', 'noon', 'doing']);
        expect(names(day.done)).toEqual(['closed']);
        expect([day.late, day.today]).toEqual([1, 2]);
    });

    it('looks ahead only when the day asks nothing', () => {
        const day = dayTasks(
            [task('b', { dueDate: '2026-10-02' }), task('a', { dueDate: '2026-10-01' })],
            TODAY
        );
        expect(names(day.open)).toEqual(['a', 'b']);
        expect(day.ahead).toBe(2);
    });

    it('keeps one closed a moment ago where it stood', () => {
        const closed = task('just now', { status: 'done', doneDate: TODAY, dueDate: TODAY });
        const day = dayTasks([closed], TODAY, (t) => t === closed);
        expect(names(day.open)).toEqual(['just now']);
        expect(day.done).toEqual([]);
        expect(day.today).toBe(0);
    });
});

describe('the days ahead', () => {
    it('counts each day’s tasks once, and the late ones apart', () => {
        const calendar = buildCalendar(
            [
                task('a', { dueDate: TODAY }),
                task('b', { dueDate: '2026-09-26' }),
                task('c', { dueDate: '2026-09-26' }),
                task('late', { dueDate: '2026-09-20' }),
            ],
            { today: TODAY, spanDays: 7, showDailyNotes: false, hideDone: true }
        );
        const week = weekAhead(calendar, TODAY, 7);
        expect(week.days.map((d) => d.count)).toEqual([1, 0, 2, 0, 0, 0, 0]);
        expect(week.days[2].date).toBe('2026-09-26');
        expect([week.total, week.overdue]).toEqual([3, 1]);
    });
});

describe('a goal in what it is counted in', () => {
    const t = translatorFor('en');
    const goal = (over: Partial<GoalNode>) => ({ done: 1, total: 3, ...over }) as GoalNode;

    it('is its steps, or its own amount, or nothing', () => {
        expect(goalMeasure(goal({}), t)).toBe('1 of 3');
        expect(goalMeasure(goal({ total: 0 }), t)).toBe('');
        expect(
            goalMeasure(
                goal({
                    target: { amount: 60 * 60, count: false, weekly: false } as never,
                    hoursUnder: 35 * 60,
                }),
                t
            )
        ).toBe('35 of 60 h');
    });
});
