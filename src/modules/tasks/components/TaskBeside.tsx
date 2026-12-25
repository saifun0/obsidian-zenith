import React, { useLayoutEffect, useRef, type FC, type Ref } from 'react';
import { DialogInlineContext } from '../../../components/shared/Modal';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { TaskEditorModal, type TaskEditorHandle } from './TaskEditorModal';

/**
 * Where the task is now. Ticking another one can put a line in above it, so
 * its place is looked for by its words; once it has been renamed here, by its
 * place.
 */
export function findOpen(tasks: readonly Task[], task: Task, renamed = false): Task | undefined {
    const here = tasks.filter((x) => x.filePath === task.filePath);
    const at = here.find((x) => x.lineNumber === task.lineNumber);
    if (at && (renamed || at.title === task.title)) return at;
    return here
        .filter((x) => x.title === task.title)
        .sort(
            (a, b) =>
                Math.abs(a.lineNumber - task.lineNumber) - Math.abs(b.lineNumber - task.lineNumber)
        )[0];
}

/**
 * The open task beside the list, on a tablet: its window's own content, in the
 * page. Saving leaves it open, as it now stands in the note.
 */
export const TaskBeside: FC<{
    /** As it was when it was opened: a save writes only what was changed since. */
    task: Task;
    step?: number;
    handle: Ref<TaskEditorHandle>;
    onClose: () => void;
    /** It was saved, and is this now. */
    onFresh: (task: Task) => void;
    reload: () => Promise<void> | void;
}> = ({ task, step, handle, onClose, onFresh, reload }) => {
    const now = useZenithStore((s) => findOpen(s.tasks, task));
    const saved = useRef(false);
    // Its words and dates as opened, on the line where it stands now.
    const shown = now
        ? { ...task, id: now.id, lineNumber: now.lineNumber, subtasks: now.subtasks }
        : task;

    // As tall as the pane it stands in, and over the pane's own padding.
    const ref = useRef<HTMLElement>(null);
    useLayoutEffect(() => {
        const el = ref.current;
        const pane = el?.closest<HTMLElement>('.view-content');
        if (!el || !pane) return;
        const fit = () => {
            const style = getComputedStyle(pane);
            el.setCssProps({
                '--pane-height': `${pane.clientHeight}px`,
                '--pane-top': style.paddingTop,
                '--pane-bottom': style.paddingBottom,
                '--pane-end': style.paddingInlineEnd,
            });
        };
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(pane);
        return () => observer.disconnect();
    }, []);

    const done = () => {
        const fresh = saved.current && findOpen(useZenithStore.getState().tasks, shown, true);
        if (fresh) onFresh(fresh);
        else onClose();
    };

    return (
        <aside ref={ref} className="zenith-tbeside">
            <DialogInlineContext.Provider value={true}>
                <TaskEditorModal
                    handle={handle}
                    beside
                    editTask={shown}
                    openLine={step}
                    onClose={done}
                    onSaved={async () => {
                        await reload();
                        saved.current = true;
                    }}
                />
            </DialogInlineContext.Provider>
        </aside>
    );
};
