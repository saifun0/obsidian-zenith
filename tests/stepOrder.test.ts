import { describe, expect, it } from 'vitest';
import {
    identifySteps,
    isReady,
    readSteps,
    sinkOrder,
    subtasksAt,
    type KnownStep,
} from '../src/modules/tasks/services/stepOrder';
import type { SubTask, Task } from '../src/store/taskSlice';

const TODAY = '2026-12-24';

const sub = (lineNumber: number, title: string, over: Partial<SubTask> = {}): SubTask => ({
    title,
    status: 'todo',
    completed: false,
    lineNumber,
    subtasks: [],
    ...over,
});

describe('what is open first, what is closed under it', () => {
    it('keeps each part in the order of the note', () => {
        const out = sinkOrder(['a', 'B', 'c', 'D'], (x) => x === x.toUpperCase());
        expect(out).toEqual(['a', 'c', 'B', 'D']);
    });
});

describe('telling which subtask is which after the note is read again', () => {
    let n = 0;
    const mint = () => `new${++n}`;
    const known: KnownStep[] = [
        { id: 'a', title: 'Draft', line: 4 },
        { id: 'b', title: 'Review', line: 5 },
        { id: 'c', title: 'Send', line: 6 },
    ];
    const ids = (was: KnownStep[], now: SubTask[]) => {
        n = 0;
        return identifySteps(was, now, mint).map((k) => k.id);
    };

    it('follows them when a line is added above', () => {
        expect(ids(known, [sub(5, 'Draft'), sub(6, 'Review'), sub(7, 'Send')])).toEqual([
            'a',
            'b',
            'c',
        ]);
    });

    it('follows one that was renamed where it stands', () => {
        expect(ids(known, [sub(4, 'Draft'), sub(5, 'Proofread'), sub(6, 'Send')])).toEqual([
            'a',
            'b',
            'c',
        ]);
    });

    it('follows them when they change places, and names a new one anew', () => {
        expect(
            ids(known, [sub(4, 'Send'), sub(5, 'Draft'), sub(6, 'Review'), sub(7, 'Archive')])
        ).toEqual(['c', 'a', 'b', 'new1']);
    });

    it('tells apart two with the same words by their lines', () => {
        const twins = [
            { id: 'x', title: 'Call', line: 4 },
            { id: 'y', title: 'Call', line: 5 },
        ];
        expect(ids(twins, [sub(4, 'Call'), sub(5, 'Call')])).toEqual(['x', 'y']);
    });

    it('stays with the finished one when its next occurrence goes in above', () => {
        const water: KnownStep[] = [{ id: 'w', title: 'Water', line: 4, expected: 'done' }];
        expect(
            ids(water, [sub(4, 'Water'), sub(5, 'Water', { status: 'done', completed: true })])
        ).toEqual(['new1', 'w']);
    });
});

describe('a subtask whose own subtasks are all closed', () => {
    const done = { status: 'done', completed: true } as const;
    it('is ready to be closed, and says so only while it is open', () => {
        const under = [sub(5, 'One', done), sub(6, 'Two', { status: 'cancelled' })];
        expect(isReady(sub(4, 'Stage', { subtasks: under }))).toBe(true);
        expect(isReady(sub(4, 'Stage', { subtasks: under, ...done }))).toBe(false);
        expect(isReady(sub(4, 'Stage', { subtasks: [...under, sub(7, 'Three')] }))).toBe(false);
        expect(isReady(sub(4, 'Stage'))).toBe(false);
    });
});

describe('the subtasks under a line', () => {
    const tasks = [
        {
            filePath: 'A.md',
            lineNumber: 3,
            subtasks: [sub(4, 'Stage', { subtasks: [sub(5, 'Step')] })],
        },
        { filePath: 'B.md', lineNumber: 4, subtasks: [] },
    ] as unknown as Task[];

    it('are found for a task and for a goal’s step, in its own note', () => {
        expect(subtasksAt(tasks, 'A.md', 3)?.map((s) => s.title)).toEqual(['Stage']);
        expect(subtasksAt(tasks, 'A.md', 4)?.map((s) => s.title)).toEqual(['Step']);
        expect(subtasksAt(tasks, 'B.md', 4)).toEqual([]);
        expect(subtasksAt(tasks, 'B.md', 9)).toBeUndefined();
    });
});

describe('subtasks as they are typed or pasted', () => {
    it('takes a list line by line, without its marks', () => {
        const text = '- [ ] one\n\n2. two\n* three\r\n  - [x] four\n[ ] five';
        expect(readSteps(text).map((s) => s.title)).toEqual([
            'one',
            'two',
            'three',
            'four',
            'five',
        ]);
    });

    it('leaves a dash or a number that is part of the words', () => {
        expect(readSteps('-5 degrees\n2.5 km\n3D model').map((s) => s.title)).toEqual([
            '-5 degrees',
            '2.5 km',
            '3D model',
        ]);
    });

    it('reads a day and an hour out of the words', () => {
        expect(readSteps('Check the links tomorrow 15:00', TODAY)).toEqual([
            { title: 'Check the links', fields: { dueDate: '2026-12-25', dueTime: '15:00' } },
        ]);
    });

    it('gives an hour alone no day of its own: the task has one', () => {
        expect(readSteps('Позвонить в 18:00', TODAY)).toEqual([
            { title: 'Позвонить', fields: { dueTime: '18:00' } },
        ]);
    });

    it('reads nothing when it is not asked to', () => {
        expect(readSteps('Check the links tomorrow')).toEqual([
            { title: 'Check the links tomorrow' },
        ]);
    });
});
