import { useCallback, useEffect, useRef, useState } from 'react';
import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import type { SubTask } from '../../../store/taskSlice';
import type { TaskStatus } from '../../../core/constants';
import { TaskWriter } from '../services/taskWriter';
import { closesTask } from '../services/closingTasks';
import { flatSteps, identifySteps, isClosed, type KnownStep } from '../services/stepOrder';

/** How long a closed subtask stays where it was before it goes down, in ms. */
export const STEP_HOLD_MS = 900;
/** How long the note is given to say what was just written to it, in ms. */
const CATCH_UP_MS = 2000;

/** A subtask between the click and the note. */
interface Moment {
    /** What it was set to: shown at once, before the note has been read again. */
    status: TaskStatus;
    /** What it was, for "undo". */
    prev: TaskStatus;
    /** Closed a moment ago, and still in its place. */
    held: boolean;
    /** The write has finished, one way or the other. */
    written: boolean;
}

export interface Steps {
    /** The name a subtask goes by for as long as the list is on the screen. */
    idOf: (sub: SubTask) => string;
    /** The subtask as it should be drawn: it and what is under it with the statuses just given. */
    shown: (sub: SubTask) => SubTask;
    held: (sub: SubTask) => boolean;
    /** Closed, and gone down. */
    sunk: (sub: SubTask) => boolean;
    /** When it was closed here, as a number that grows; 0 if it was not. */
    turn: (sub: SubTask) => number;
    setStatus: (sub: SubTask, status: TaskStatus) => void;
    /** Put back a subtask closed a moment ago, as it was. */
    undo: (sub: SubTask) => void;
    /** The subtask a name belongs to now, after whatever has been written. */
    find: (id: string) => SubTask | undefined;
    /**
     * Write to the note after everything asked for earlier. The writes go one
     * by one, because each moves the lines the next one is aimed at.
     */
    write: (work: (writer: TaskWriter) => Promise<boolean>, failed?: string) => Promise<boolean>;
    /** Settles when nothing is waiting to be written. */
    idle: () => Promise<void>;
}

/**
 * The subtasks of one list, between the click and the note.
 *
 * A closed subtask is struck through at once and stays where it was for a
 * moment, with a way back beside it; then it goes down to what is done. Several
 * closed in a row wait for the last of them and go together, so a list does
 * not move under a pointer that is still going down it.
 */
export function useSteps(filePath: string, subtasks: SubTask[]): Steps {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const [moments, setMoments] = useState<Record<string, Moment>>({});

    // Names, carried over each time the note is read again.
    const minted = useRef(0);
    const names = useRef<{ from: SubTask[] | null; known: KnownStep[]; steps: SubTask[] }>({
        from: null,
        known: [],
        steps: [],
    });
    if (names.current.from !== subtasks) {
        const steps = flatSteps(subtasks);
        const before = names.current.known.map((k) => ({ ...k, expected: moments[k.id]?.status }));
        names.current = {
            from: subtasks,
            steps,
            known: identifySteps(before, steps, () => `s${++minted.current}`),
        };
    }

    const ids = new Map(
        names.current.steps.map((s, i) => [s.lineNumber, names.current.known[i].id])
    );
    const idOf = (sub: SubTask) => ids.get(sub.lineNumber) ?? `l${sub.lineNumber}`;
    const find = useCallback((id: string) => {
        const at = names.current.known.findIndex((k) => k.id === id);
        return at < 0 ? undefined : names.current.steps[at];
    }, []);

    const turns = useRef({ last: 0, of: new Map<string, number>() });
    const holdTimer = useRef(0);
    const queue = useRef<Promise<unknown>>(Promise.resolve());

    useEffect(() => () => window.clearTimeout(holdTimer.current), []);

    // A moment is over once the note says the same; one the note never came to
    // agree with is dropped, and the row goes back to what the note says.
    useEffect(() => {
        const over = (id: string, m: Moment) =>
            m.written && !m.held && find(id)?.status === m.status;
        const done = Object.entries(moments).filter(([id, m]) => over(id, m) || !find(id));
        if (done.length > 0) {
            setMoments((all) => {
                const next = { ...all };
                for (const [id, m] of done) if (next[id] === m) delete next[id];
                return next;
            });
            return;
        }
        const waiting = Object.entries(moments).filter(([, m]) => m.written && !m.held);
        if (waiting.length === 0) return;
        const timer = window.setTimeout(() => {
            setMoments((all) => {
                const next = { ...all };
                for (const [id, m] of waiting) if (next[id] === m) delete next[id];
                return next;
            });
        }, CATCH_UP_MS);
        return () => window.clearTimeout(timer);
    }, [moments, subtasks, find]);

    const write = useCallback<Steps['write']>(
        (work, failed = 'tasks.error.update') => {
            const run = queue.current.then(async () => {
                try {
                    const ok = await work(new TaskWriter(app));
                    if (!ok) new Notice(t(failed));
                    // Read again after a refusal too: it means the note has moved on.
                    await plugin.dataService.reloadTasks();
                    // One turn of the loop, for the list to be drawn from it.
                    await new Promise((resolve) => window.setTimeout(resolve, 0));
                    return ok;
                } catch (err) {
                    console.error('Zenith: failed to write subtasks:', err);
                    new Notice(t('tasks.error.save'));
                    return false;
                }
            });
            queue.current = run;
            return run;
        },
        [app, plugin, t]
    );

    const setStatus = (sub: SubTask, status: TaskStatus) => {
        const id = idOf(sub);
        const prev = moments[id]?.status ?? sub.status;
        if (prev === status) return;
        const held = closesTask(prev, status);
        const moment: Moment = { status, prev, held, written: false };
        setMoments((all) => ({ ...all, [id]: moment }));
        if (held) {
            turns.current.of.set(id, ++turns.current.last);
            window.clearTimeout(holdTimer.current);
            holdTimer.current = window.setTimeout(() => {
                setMoments((all) =>
                    Object.fromEntries(
                        Object.entries(all).map(([key, m]) => [
                            key,
                            m.held ? { ...m, held: false } : m,
                        ])
                    )
                );
            }, STEP_HOLD_MS);
        }
        void write(async (writer) => {
            const now = find(id);
            return (
                !!now && (await writer.setStatusInFile(filePath, now.lineNumber, status, now.title))
            );
        }).then((ok) => {
            setMoments((all) => {
                const now = all[id];
                // Changed again since: the later click has its own write.
                if (!now || now.status !== status) return all;
                const next = { ...all };
                if (ok) next[id] = { ...now, written: true };
                else delete next[id];
                return next;
            });
        });
    };

    const statusOf = (sub: SubTask) => moments[idOf(sub)]?.status ?? sub.status;
    const shown = (sub: SubTask): SubTask => {
        const status = statusOf(sub);
        const under = sub.subtasks.map(shown);
        if (status === sub.status && under.every((s, i) => s === sub.subtasks[i])) return sub;
        return { ...sub, status, completed: status === 'done', subtasks: under };
    };
    const held = (sub: SubTask) => !!moments[idOf(sub)]?.held;

    return {
        idOf,
        shown,
        held,
        sunk: (sub) => isClosed(statusOf(sub)) && !held(sub),
        turn: (sub) => turns.current.of.get(idOf(sub)) ?? 0,
        setStatus,
        undo: (sub) => setStatus(sub, moments[idOf(sub)]?.prev ?? 'todo'),
        find,
        write,
        idle: () => queue.current.then(() => undefined),
    };
}
