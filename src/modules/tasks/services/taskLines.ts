import type { Task } from '../../../store/taskSlice';

/** A task with a name that outlasts its line in the note. */
export interface Lined {
    task: Task;
    name: string;
}

const closed = (task: Task) => task.status === 'done' || task.status === 'cancelled';

/**
 * A day's tasks as they are read: those with an hour by the clock, the rest
 * as they came, and what is closed apart. One still in its moment of closing
 * (`held`) stands where it stood. `asGiven` keeps the order they came in.
 */
export function lineUp(
    tasks: readonly Task[],
    held: (task: Task) => boolean = () => false,
    asGiven = false
): { open: Lined[]; done: Lined[] } {
    const taken = new Map<string, number>();
    const lined = tasks.map((task) => {
        const base = `${task.filePath}|${task.title}|${task.dueDate ?? ''}`;
        const n = taken.get(base) ?? 0;
        taken.set(base, n + 1);
        return { task, name: n ? `${base}|${n}` : base };
    });
    const sinks = (task: Task) => closed(task) && !held(task);
    const open = lined.filter(({ task }) => !sinks(task));
    const done = lined.filter(({ task }) => sinks(task));
    if (asGiven) return { open, done };
    const timed = open
        .filter(({ task }) => task.dueTime)
        .sort((a, b) => (a.task.dueTime ?? '').localeCompare(b.task.dueTime ?? ''));
    return {
        open: [...timed, ...open.filter(({ task }) => !task.dueTime)],
        done,
    };
}
