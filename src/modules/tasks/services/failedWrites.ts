import { create } from 'zustand';
import type { TaskStatus } from '../../../core/constants';
import type { Task } from '../../../store/taskSlice';

/**
 * Ticks that did not reach the note, each told in its own row.
 *
 * `unsaved` could not be written and can be tried again; `changed` found
 * another line where the task was, so there is nothing to write to until the
 * notes are read again.
 */
export interface FailedWrite {
    kind: 'unsaved' | 'changed';
    status: TaskStatus;
    /** Ids are a place in a note; the title makes sure it is still the same task. */
    title: string;
}

interface FailedState {
    items: Readonly<Record<string, FailedWrite>>;
}

export const useFailedWrites = create<FailedState>()(() => ({ items: {} }));

export function markFailed(task: Task, kind: FailedWrite['kind'], status: TaskStatus): void {
    useFailedWrites.setState((s) => ({
        items: { ...s.items, [task.id]: { kind, status, title: task.title } },
    }));
}

export function clearFailed(id: string): void {
    if (!(id in useFailedWrites.getState().items)) return;
    useFailedWrites.setState((s) => {
        const items = { ...s.items };
        delete items[id];
        return { items };
    });
}

export function failureOf(items: FailedState['items'], task: Task): FailedWrite | undefined {
    const failed = items[task.id];
    return failed?.title === task.title ? failed : undefined;
}
