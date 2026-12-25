import { describe, expect, it } from 'vitest';
import { lineUp } from '../src/modules/tasks/services/taskLines';
import type { Task } from '../src/store/taskSlice';

const task = (title: string, over: Partial<Task> = {}): Task =>
    ({
        id: title,
        title,
        status: 'todo',
        completed: false,
        priority: 'normal',
        tags: [],
        subtasks: [],
        filePath: 'Inbox.md',
        lineNumber: 1,
        ...over,
    }) as unknown as Task;
const titles = (rows: { task: Task }[]) => rows.map((r) => r.task.title);

describe('a day’s tasks beside something else', () => {
    it('goes by the clock, then as they came, with what is closed apart', () => {
        const { open, done } = lineUp(
            [
                task('Parcel'),
                task('Late call', { dueTime: '16:00' }),
                task('Pages', { status: 'done' }),
                task('Standup', { dueTime: '09:30' }),
                task('Flowers'),
            ],
            () => false
        );
        expect(titles(open)).toEqual(['Standup', 'Late call', 'Parcel', 'Flowers']);
        expect(titles(done)).toEqual(['Pages']);
    });

    it('leaves one that was just closed where it was', () => {
        const { open, done } = lineUp(
            [task('Parcel', { status: 'done' }), task('Flowers')],
            (t) => t.title === 'Parcel'
        );
        expect(titles(open)).toEqual(['Parcel', 'Flowers']);
        expect(done).toEqual([]);
    });

    it('tells two tasks of one name apart', () => {
        const { open } = lineUp([task('Read'), task('Read')], () => false);
        expect(new Set(open.map((r) => r.name)).size).toBe(2);
    });
});
