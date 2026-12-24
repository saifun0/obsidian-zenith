import { useCallback, useEffect, useRef, useState } from 'react';
import type { Task } from '../../../store/taskSlice';

/** How long a closed task stands where it was: time to see it, and to take it back. */
export const CLOSING_MS = 900;

/**
 * Tasks in the moment after they are closed.
 *
 * The note and the store are changed at once; the calendar goes on placing the
 * task as it was, struck through, and only then lets it go to what is done.
 * Several closed in a row wait for the last, and leave together.
 */
export function useClosing(): {
    held: ReadonlyMap<string, Task>;
    hold: (task: Task) => void;
    /** Taken back, or never written. Answers with the task as it was. */
    release: (id: string) => Task | undefined;
    /** The list with what is held as it was. */
    asPlaced: (tasks: Task[]) => Task[];
} {
    const [held, setHeld] = useState<ReadonlyMap<string, Task>>(new Map());
    const latest = useRef(held);
    latest.current = held;
    const timer = useRef(0);
    useEffect(() => () => window.clearTimeout(timer.current), []);

    const hold = useCallback((task: Task) => {
        setHeld((cur) => new Map(cur).set(task.id, task));
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setHeld(new Map()), CLOSING_MS);
    }, []);

    const release = useCallback((id: string) => {
        const was = latest.current.get(id);
        if (was) {
            setHeld((cur) => {
                const next = new Map(cur);
                next.delete(id);
                return next;
            });
        }
        return was;
    }, []);

    const asPlaced = useCallback(
        (tasks: Task[]) => {
            if (held.size === 0) return tasks;
            return tasks.map((task) => {
                const was = held.get(task.id);
                // An id is a line: only if the line is still that task's.
                return was && was.title === task.title ? was : task;
            });
        },
        [held]
    );

    return { held, hold, release, asPlaced };
}
