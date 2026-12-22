import type { JournalTracker } from '../../../core/journalConfig';
import type { TrackerValue } from '../../../store/journalSlice';
import type { Task } from '../../../store/taskSlice';

/**
 * Habits that tick themselves, as decisions.
 *
 * Someone who finished "Leg day #sport" has said that they trained; asking
 * again in the evening is asking twice. The match is by name and nothing
 * else — a tag that is the tracker's key or its label — so what will be ticked
 * can be told by looking at the task.
 */

/** Names are compared without case, `#`, or the difference between " ", "-" and "_". */
function plain(name: string): string {
    return name
        .trim()
        .replace(/^#/, '')
        .toLocaleLowerCase()
        .replace(/[\s_-]+/g, '-');
}

const names = (tracker: JournalTracker) => [plain(tracker.id), plain(tracker.label)];

/** `sport/legs` is about `sport` too: a nested tag is a kind of the one above it. */
function tagNames(tag: string): string[] {
    const parts = tag.replace(/^#/, '').split('/');
    return parts.map((_, i) => plain(parts.slice(0, i + 1).join('/')));
}

/**
 * What a tick writes: `true`, or one step of a plain count.
 *
 * Null where doing the thing does not say the answer: how good the mood was, or
 * how many kilometres. And never for a habit being quit — a mark there is a
 * slip, and nobody's slip is written down for them.
 */
export function autoValue(tracker: JournalTracker): TrackerValue | null {
    if (tracker.mode === 'quit') return null;
    if (tracker.kind === 'check') return true;
    if (tracker.kind === 'number' && !tracker.unit?.trim()) return tracker.step ?? 1;
    return null;
}

/** The trackers a finished task speaks for. */
export function trackersOfTask(
    task: Pick<Task, 'tags'>,
    trackers: readonly JournalTracker[]
): JournalTracker[] {
    const tags = new Set(task.tags.flatMap(tagNames));
    return trackers.filter(
        (tracker) => autoValue(tracker) !== null && names(tracker).some((n) => tags.has(n))
    );
}

/** What a reading habit is called: the built-in key, and the word in each language. */
const READING = ['reading', 'read', 'books', 'чтение', 'читать', 'книги', '阅读', 'القراءة'].map(
    plain
);
/** The built-in types that are read. */
const READ_TYPES = ['book', 'manga'];

/** The trackers that going further in a library item speaks for. */
export function trackersOfProgress(
    type: { id: string; label: string },
    trackers: readonly JournalTracker[]
): JournalTracker[] {
    const wanted = new Set([
        plain(type.id),
        plain(type.label),
        ...(READ_TYPES.includes(type.id) ? READING : []),
    ]);
    return trackers.filter(
        (tracker) => autoValue(tracker) !== null && names(tracker).some((n) => wanted.has(n))
    );
}

/** A task by what it is: its id is a line number, and lines move. */
export const taskKey = (task: Pick<Task, 'filePath' | 'title'>) =>
    `${task.filePath}\n${task.title}`;

const doneCounts = (tasks: readonly Task[], today: string) => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
        if (task.status !== 'done' || task.doneDate !== today) continue;
        counts.set(taskKey(task), (counts.get(taskKey(task)) ?? 0) + 1);
    }
    return counts;
};

/**
 * What was finished today, and what was taken back, between two readings of
 * the vault.
 *
 * Only a task that was already there can have been finished: a note that has
 * just been read in for the first time brings its whole past with it, and none
 * of that happened now.
 */
export function finishedBetween(
    before: readonly Task[],
    after: readonly Task[],
    today: string
): { finished: Task[]; reopened: string[] } {
    const known = new Set(before.map(taskKey));
    const was = doneCounts(before, today);
    const is = doneCounts(after, today);
    const finished: Task[] = [];
    for (const [key, count] of is) {
        if (!known.has(key) || count <= (was.get(key) ?? 0)) continue;
        const task = after.find((t) => taskKey(t) === key && t.status === 'done');
        if (task) finished.push(task);
    }
    const reopened = [...was].filter(([key, n]) => (is.get(key) ?? 0) < n).map(([key]) => key);
    return { finished, reopened };
}
