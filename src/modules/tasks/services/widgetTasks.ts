import type { Task } from '../../../store/taskSlice';

/**
 * What the tasks card is about: the day. What is late, what is due today, what
 * is under way — in that order. Only when none of it is left does the card
 * look ahead, to what comes next.
 */
export interface DayTasks {
    /** Late first, then today by the clock, then what is under way — or what comes next. */
    open: Task[];
    /** Closed today: it goes under "Done". */
    done: Task[];
    late: number;
    today: number;
    /** Open tasks beyond the ones listed, said when nothing is asked of the day. */
    ahead: number;
}

/** How many of what comes next are offered on a clear day. */
const NEXT = 5;

const isOpen = (task: Task) => task.status === 'todo' || task.status === 'in-progress';
const byTime = (a: Task, b: Task) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99');
const byDate = (a: Task, b: Task) =>
    (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') || byTime(a, b);

export function dayTasks(
    tasks: readonly Task[],
    today: string,
    /** Closed a moment ago and still standing where it stood. */
    held: (task: Task) => boolean = () => false
): DayTasks {
    const active = tasks.filter((task) => isOpen(task) || held(task));
    const late = active
        .filter((task) => task.dueDate !== undefined && task.dueDate < today)
        .sort(byDate);
    const due = active.filter((task) => task.dueDate === today).sort(byTime);
    const doing = active
        .filter(
            (task) =>
                task.status === 'in-progress' &&
                (task.dueDate === undefined || task.dueDate > today)
        )
        .sort(byDate);
    const day = [...late, ...due, ...doing];
    const next = active.filter((task) => !day.includes(task)).sort(byDate);
    // Only what carries the day's stamp can be counted as closed today.
    const done = tasks.filter(
        (task) =>
            !held(task) &&
            ((task.status === 'done' && task.doneDate === today) ||
                (task.status === 'cancelled' && task.cancelledDate === today))
    );
    return {
        open: day.length ? day : next.slice(0, NEXT),
        done,
        late: late.filter(isOpen).length,
        today: due.filter(isOpen).length,
        ahead: next.length,
    };
}
