import { describe, expect, it, vi } from 'vitest';
import { TFile, type App } from 'obsidian';
import { writeBulk } from '../src/modules/tasks/services/bulkTasks';
import { findOpen } from '../src/modules/tasks/components/TaskBeside';
import {
    projectCounts,
    projectOfTasks,
    rowsShown,
} from '../src/modules/tasks/services/taskProjects';
import type { Project } from '../src/modules/projects/projectsTypes';
import type { Task } from '../src/store/taskSlice';

/** Several tasks written at once, and what a long list does with its length. */

function vault(notes: Record<string, string>) {
    const files = Object.keys(notes).map((path) => Object.assign(new TFile(), { path }));
    const app = {
        vault: {
            getAbstractFileByPath: (p: string) => files.find((f) => f.path === p) ?? null,
            read: (f: TFile) => Promise.resolve(notes[f.path]),
            process: (f: TFile, fn: (data: string) => string) =>
                Promise.resolve((notes[f.path] = fn(notes[f.path]))),
        },
    } as unknown as App;
    return { app, notes };
}

/** The tasks of a note, as the list would hold them. */
const tasksOf = (filePath: string, text: string) =>
    text.split('\n').flatMap((line, i) => {
        const title = /^- \[.\] ([^📅🔁]+)/u.exec(line)?.[1].trim();
        return title
            ? [{ filePath, lineNumber: i + 1, title, id: `${filePath}:${i + 1}` } as Task]
            : [];
    });

const A =
    '- [ ] One 🔁 every day 📅 2026-12-20\n- [ ] Two\n\t- [ ] Under two\n- [ ] Three 📅 2026-12-21\n';
const B = '# Day\n- [ ] Four\n';

describe('several tasks at once', () => {
    it('closes them all, though the first puts a line in above the others', async () => {
        const { app, notes } = vault({ 'a.md': A, 'b.md': B });
        const picked = [...tasksOf('a.md', A), ...tasksOf('b.md', B)];
        const { done, failed } = await writeBulk(app, picked, { kind: 'done' });
        expect({ done, failed }).toEqual({ done: 4, failed: 0 });
        for (const name of ['One', 'Two', 'Three'])
            expect(notes['a.md']).toContain(`- [x] ${name}`);
        // The next round of the one that repeats, still to be done.
        expect(notes['a.md']).toContain('- [ ] One');
        expect(notes['b.md']).toContain('- [x] Four');
    });

    it('takes tasks out with what is under them, and puts the notes back', async () => {
        const { app, notes } = vault({ 'a.md': A, 'b.md': B });
        const { undo } = await writeBulk(app, tasksOf('a.md', A), { kind: 'delete' });
        expect(notes['a.md']).not.toMatch(/\[ \]/);
        expect(await undo()).toBe(true);
        expect(notes).toEqual({ 'a.md': A, 'b.md': B });
    });

    it('leaves a note alone that has been written to since', async () => {
        const { app, notes } = vault({ 'a.md': A, 'b.md': B });
        const picked = [...tasksOf('a.md', A), ...tasksOf('b.md', B)];
        const { undo } = await writeBulk(app, picked, { kind: 'move', to: '2026-12-26' });
        expect(notes['b.md']).toContain('2026-12-26');
        notes['a.md'] += 'A word of mine.\n';
        const mine = notes['a.md'];
        expect(await undo()).toBe(false);
        expect(notes).toEqual({ 'a.md': mine, 'b.md': B });
    });

    it('counts what was not where it was read, and one that cannot be written', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { app } = vault({ 'a.md': A });
        const moved = tasksOf('a.md', A).map((x) => ({ ...x, title: `${x.title} renamed` }));
        const gone = { ...moved[0], filePath: 'gone.md' };
        expect(await writeBulk(app, [...moved, gone], { kind: 'done' })).toMatchObject({
            done: 0,
            failed: 4,
        });
        vi.restoreAllMocks();
    });
});

describe('a long list', () => {
    it('cuts a long group, and not one with a row or two to spare', () => {
        expect(rowsShown(30, true, false)).toBe(9);
        expect(rowsShown(11, true, false)).toBe(11);
        expect(rowsShown(30, true, true)).toBe(30);
        expect(rowsShown(30, false, false)).toBe(30);
    });

    it('counts the open tasks of each project, the fullest first', () => {
        const project = (title: string) => ({ title, filePath: `P/${title}.md` }) as Project;
        const [move, site] = [project('Move'), project('Site')];
        const task = (id: string, target: string, status = 'todo') =>
            ({ id, status, attachments: [{ kind: 'note', target }] }) as Task;
        const tasks = [
            task('1', 'Move'),
            task('2', 'P/Site.md'),
            task('3', 'Site'),
            task('4', 'Move', 'done'),
            task('5', 'A note'),
        ];
        const of = projectOfTasks(tasks, [move, site]);
        expect(of.get('4')).toBe(move);
        expect(projectCounts(tasks, of)).toEqual([
            { project: site, tasks: 2 },
            { project: move, tasks: 1 },
        ]);
    });
});

describe('the task open beside the list', () => {
    const at = (lineNumber: number, title: string) =>
        ({ filePath: 'a.md', lineNumber, title }) as Task;

    it('is found when a line has gone in above it', () => {
        const list = [at(3, 'Other'), at(4, 'Mine'), at(9, 'Mine')];
        expect(findOpen(list, at(3, 'Mine'))).toBe(list[1]);
    });

    it('is found by its place once it has been renamed, and not found when it is gone', () => {
        const list = [at(3, 'Mine, renamed')];
        expect(findOpen(list, at(3, 'Mine'))).toBeUndefined();
        expect(findOpen(list, at(3, 'Mine'), true)).toBe(list[0]);
    });
});
