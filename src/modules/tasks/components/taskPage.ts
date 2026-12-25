import { createContext } from 'react';
import type { Task } from '../../../store/taskSlice';

/**
 * What the page a row stands on has it do with a tap, when that is not to
 * open the task's window. Empty everywhere else a row is drawn.
 */
export interface TaskPage {
    /** Several are being picked: a tap picks this one, or lets it go. */
    picking?: { has: (task: Task) => boolean; toggle: (task: Task) => void };
    /** A wide touch screen: the task opens beside the list. */
    beside?: { key: string | null; open: (task: Task, step?: number) => void };
}

export const TaskPageContext = createContext<TaskPage>({});
