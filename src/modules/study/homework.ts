import type { Task } from '../../store/taskSlice';

/** The tag a task for a class carries. */
export const HOMEWORK_TAG = 'study';

/** What is due for a class: an ordinary task, named after the subject. */
export interface Homework {
    task: Task;
    subject: string;
    /** What to do, without the subject in front. */
    text: string;
    date: string;
}

/** The title a task for `subject` is written with. */
export const homeworkTitle = (subject: string, text: string): string =>
    `${subject}: ${text.trim()}`;

/**
 * The open tasks that belong to classes, by the day they are due: the ones
 * tagged #study whose title starts with a subject of the timetable. A subject
 * that begins like another ("Statistics" and "Statistics: practice") takes the
 * longer name.
 */
export function homeworkOf(tasks: readonly Task[], subjects: readonly string[]): Homework[] {
    const known = [...new Set(subjects)].sort((a, b) => b.length - a.length);
    const out: Homework[] = [];
    for (const task of tasks) {
        if (task.completed || task.status === 'cancelled') continue;
        if (!task.dueDate || !task.tags.includes(HOMEWORK_TAG)) continue;
        const subject = known.find((s) =>
            task.title.toLowerCase().startsWith(`${s.toLowerCase()}:`)
        );
        if (!subject) continue;
        const text = task.title.slice(subject.length + 1).trim();
        if (text) out.push({ task, subject, text, date: task.dueDate.slice(0, 10) });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** What is due for `subject` on `date`. */
export const dueFor = (homework: readonly Homework[], subject: string, date: string): Homework[] =>
    homework.filter((h) => h.subject === subject && h.date === date);
