// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TFile } from 'obsidian';
import { AppContext } from '../src/context/AppContext';
import { useZenithStore } from '../src/store';
import { TaskParser } from '../src/modules/tasks/services/taskParser';
import { StepList } from '../src/modules/tasks/components/StepList';
import { STEP_HOLD_MS } from '../src/modules/tasks/components/useSteps';

/**
 * Closing subtasks, from the click to the note: the real writer and the real
 * parser over a note in memory. A closed one waits in its place, goes down
 * with the others, and comes back to where it was — and the note's lines never
 * change places for any of it.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { activeDocument?: Document }).activeDocument = document;
(
    HTMLElement.prototype as { setCssStyles?: (styles: Record<string, string>) => void }
).setCssStyles = function (this: HTMLElement, styles: Record<string, string>) {
    Object.assign(this.style, styles);
};

const NOTE = [
    '- [ ] Report',
    '\t- [ ] Numbers',
    '\t- [ ] Draft',
    '\t\t- [ ] Outline',
    '\t\t- [ ] Intro',
    '\t- [ ] Review',
].join('\n');

let text = NOTE;
let host: HTMLElement;
let root: Root;
const onCloseTask = vi.fn();

const file = new TFile();
file.path = 'Inbox.md';
const read = () => Promise.resolve(text);
const app = {
    keymap: undefined,
    metadataCache: { getFileCache: () => null },
    vault: {
        getAbstractFileByPath: (path: string) => (path === file.path ? file : null),
        getMarkdownFiles: () => [file],
        read,
        cachedRead: read,
        process: (_: TFile, fn: (data: string) => string) => {
            text = fn(text);
            return Promise.resolve(text);
        },
    },
};
const parser = new TaskParser(app as never);
const reloadTasks = async () => {
    useZenithStore.getState().setTasks(await parser.parseFile(file));
};

const tick = (ms: number) =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
const rows = () => [
    ...document.querySelectorAll<HTMLElement>('.zenith-step:not(.zenith-step--add)'),
];
const nameOf = (row: HTMLElement) => row.querySelector('.zenith-step__ink')?.textContent ?? '';
const names = () => rows().map(nameOf);
const row = (name: string) => rows().find((r) => nameOf(r) === name)!;
const click = (el: HTMLElement | null) => act(() => el!.click());
const box = (name: string) => click(row(name).querySelector<HTMLElement>('.zenith-status__btn'));
/** The words of the note's lines, whatever is in their boxes. */
const order = () =>
    text.split('\n').map((l) => l.replace(/ ✅.*$/, '').replace(/^\t*- \[.\] /, ''));

/** The list as the task's window holds it: over the task as the store has it. */
const Window = ({ taskId }: { taskId: string }) => {
    const task = useZenithStore((state) => state.tasks.find((x) => x.id === taskId));
    return task
        ? React.createElement(StepList, {
              filePath: task.filePath,
              parentLine: task.lineNumber,
              subtasks: task.subtasks,
              onCloseTask,
          })
        : null;
};

describe('closing subtasks', () => {
    beforeEach(async () => {
        vi.useFakeTimers();
        text = NOTE;
        onCloseTask.mockClear();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        await act(reloadTasks);
        const value = { app, plugin: { dataService: { reloadTasks } } };
        const taskId = useZenithStore.getState().tasks[0].id;
        act(() =>
            root.render(
                React.createElement(
                    AppContext.Provider,
                    { value: value as never },
                    React.createElement(Window, { taskId })
                )
            )
        );
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        act(() => useZenithStore.setState({ tasks: [] }));
        vi.useRealTimers();
    });

    it('keeps a closed one in its place for a moment, then takes it down', async () => {
        box('Numbers');
        await tick(STEP_HOLD_MS - 100);
        expect(names()).toEqual(['Numbers', 'Draft', 'Outline', 'Intro', 'Review']);
        expect(row('Numbers').classList.contains('is-closed')).toBe(true);
        expect(row('Numbers').querySelector('.zenith-step__undo')).not.toBeNull();
        // Written already: closing the window now would lose nothing.
        expect(text).toContain('- [x] Numbers');

        await tick(200);
        expect(names()).toEqual(['Draft', 'Outline', 'Intro', 'Review', 'Numbers']);
        expect(row('Numbers').querySelector('.zenith-step__undo')).toBeNull();
        expect(order()).toEqual(['Report', 'Numbers', 'Draft', 'Outline', 'Intro', 'Review']);
    });

    it('takes several closed in a row down together', async () => {
        box('Numbers');
        await tick(STEP_HOLD_MS - 200);
        box('Review');
        await tick(STEP_HOLD_MS - 200);
        // The first one's moment is over; it waits for the second.
        expect(names()[0]).toBe('Numbers');
        await tick(400);
        expect(names()).toEqual(['Draft', 'Outline', 'Intro', 'Review', 'Numbers']);
    });

    it('puts one back at “undo”, before it has gone anywhere', async () => {
        box('Numbers');
        await tick(300);
        click(row('Numbers').querySelector<HTMLElement>('.zenith-step__undo'));
        await tick(STEP_HOLD_MS * 2);
        expect(names()).toEqual(['Numbers', 'Draft', 'Outline', 'Intro', 'Review']);
        expect(text).toBe(NOTE);
    });

    it('returns one to its place when its box is cleared', async () => {
        box('Numbers');
        await tick(STEP_HOLD_MS * 2);
        expect(names().at(-1)).toBe('Numbers');
        box('Numbers');
        await tick(300);
        expect(names()[0]).toBe('Numbers');
        expect(text).toBe(NOTE);
    });

    it('takes a nested one down within its own, and a closed parent as one row', async () => {
        box('Outline');
        await tick(STEP_HOLD_MS * 2);
        expect(names()).toEqual(['Numbers', 'Draft', 'Intro', 'Outline', 'Review']);
        box('Intro');
        await tick(STEP_HOLD_MS * 2);
        expect(row('Draft').querySelector('.is-ready')).not.toBeNull();
        box('Draft');
        await tick(STEP_HOLD_MS * 2);
        expect(names()).toEqual(['Numbers', 'Review', 'Draft']);
    });

    it('offers to close the task once everything is done, and not before', async () => {
        const offer = () => document.querySelector<HTMLElement>('.zenith-steps__all button');
        // Closed over two that are open: not everything is done yet.
        for (const name of ['Numbers', 'Draft', 'Review']) box(name);
        await tick(STEP_HOLD_MS * 2);
        expect(offer()).toBeNull();

        box('Draft');
        await tick(300);
        for (const name of ['Outline', 'Intro', 'Draft']) box(name);
        await tick(STEP_HOLD_MS * 2);
        expect(text).toContain('- [ ] Report');
        expect(offer()).not.toBeNull();
        click(offer());
        expect(onCloseTask).toHaveBeenCalledTimes(1);
    });

    it('folds what is done under its heading', async () => {
        box('Numbers');
        await tick(STEP_HOLD_MS * 2);
        const fold = document.querySelector<HTMLElement>('.zenith-steps__foldbtn');
        expect(fold?.getAttribute('aria-expanded')).toBe('true');
        click(fold);
        expect(fold?.getAttribute('aria-expanded')).toBe('false');
        expect(names()).not.toContain('Numbers');
    });

    it('opens one where it stands, and Escape there is the row’s own', () => {
        click(row('Draft').querySelector<HTMLElement>('.zenith-step__name'));
        const field = document.querySelector<HTMLInputElement>('input.zenith-step__rename');
        expect(field?.value).toBe('Draft');
        expect(rows().filter((r) => r.classList.contains('is-selected'))).toHaveLength(1);
        const escape = new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        });
        act(() => {
            field?.dispatchEvent(escape);
        });
        expect(document.querySelector('input.zenith-step__rename')).toBeNull();
        expect(names()).toContain('Draft');
        // Taken, so the window around it stays.
        expect(escape.defaultPrevented).toBe(true);
    });

    it('goes back to what the note says when the note refuses', async () => {
        const vault = app.vault as { getAbstractFileByPath: unknown };
        const real = vault.getAbstractFileByPath;
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vault.getAbstractFileByPath = () => null;
        box('Numbers');
        await tick(STEP_HOLD_MS * 2);
        vault.getAbstractFileByPath = real;
        log.mockRestore();
        expect(row('Numbers').classList.contains('is-closed')).toBe(false);
        expect(names()[0]).toBe('Numbers');
    });
});
