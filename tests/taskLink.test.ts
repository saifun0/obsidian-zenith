// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Modal } from '../src/components/shared/Modal';
import { TaskLinkPickerModal } from '../src/modules/tasks/components/TaskLinkPickerModal';
import { attachmentLine, parseDetails } from '../src/modules/tasks/services/taskDetails';
import { applyTaskPatch, parseTaskText } from '../src/modules/tasks/services/taskFormat';
import {
    buildTaskAttachment,
    collectLinkableItems,
    formatLinkLabel,
    groupTaskLinks,
    isClosedItem,
    newBlockId,
    resolveLinkedTask,
    searchLinkableItems,
} from '../src/modules/tasks/services/taskLink';
import type { SubTask, Task } from '../src/store/taskSlice';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { activeDocument?: Document }).activeDocument = document;
(
    HTMLElement.prototype as { setCssStyles?: (styles: Record<string, string>) => void }
).setCssStyles = function (this: HTMLElement, styles: Record<string, string>) {
    Object.assign(this.style, styles);
};

const NO_DEFAULTS = { priority: 'none' as const, tags: [] as string[] };

const makeSub = (lineNumber: number, title: string, over: Partial<SubTask> = {}): SubTask => ({
    title,
    status: 'todo',
    completed: false,
    lineNumber,
    subtasks: [],
    ...over,
});

const makeTask = (lineNumber: number, title: string, over: Partial<Task> = {}): Task =>
    ({
        id: `10 Inbox/Tasks/Inbox.md:${lineNumber}`,
        title,
        status: 'todo',
        completed: false,
        priority: 'none',
        tags: [],
        filePath: '10 Inbox/Tasks/Inbox.md',
        lineNumber,
        subtasks: [],
        createdAt: '2026-11-30T00:00:00.000Z',
        ...over,
    }) as Task;

const THESIS = makeTask(1, 'Подготовить диплом', {
    tags: ['study'],
    dueDate: '2026-12-15',
    subtasks: [
        makeSub(2, 'Написать введение', {
            subtasks: [makeSub(3, 'Найти источники', { blockId: 't11111' })],
        }),
        makeSub(4, 'Выбрать тему', { status: 'done', completed: true }),
    ],
});

const REPORT = makeTask(10, 'Сдать отчёт', {
    filePath: '20 Projects/Work.md',
    id: '20 Projects/Work.md:10',
    priority: 'urgent',
    blockId: 't22222',
});

const ARCHIVED = makeTask(20, 'Старый черновик', {
    status: 'done',
    completed: true,
});

describe('block IDs on task and subtask lines', () => {
    it('reads ^block-id without polluting the title or tags', () => {
        const parsed = parseTaskText('Найти источники ⏰ 10:00 #study ^t8k2m4', NO_DEFAULTS);
        expect(parsed.title).toBe('Найти источники');
        expect(parsed.dueTime).toBe('10:00');
        expect(parsed.tags).toEqual(['study']);
        expect(parsed.blockId).toBe('t8k2m4');
    });

    it('stamps a new ^block-id at the end of the line and preserves it across edits', () => {
        const stamped = applyTaskPatch('Найти источники ⏰ 10:00 #study', {
            blockLink: 't8k2m4',
        });
        expect(stamped).toBe('Найти источники ⏰ 10:00 #study ^t8k2m4');

        const renamed = applyTaskPatch(stamped, { title: 'Проверить источники' });
        expect(renamed).toBe('Проверить источники ⏰ 10:00 #study ^t8k2m4');

        const cleared = applyTaskPatch(renamed, { blockLink: null });
        expect(cleared).toBe('Проверить источники ⏰ 10:00 #study');
    });

    it('mints block IDs that never collide with existing ones', () => {
        const seq = [0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5];
        let i = 0;
        const id = newBlockId([THESIS, REPORT], () => seq[i++ % seq.length]);
        expect(id).toMatch(/^t[a-z0-9]{5}$/);
        expect(id).not.toBe('t11111');
        expect(id).not.toBe('t22222');
    });
});

describe('searching and resolving tasks and subtasks', () => {
    const items = collectLinkableItems([THESIS, REPORT, ARCHIVED]);

    it('collects tasks and nested subtasks with parent trails and inherited tags', () => {
        expect(items.map((x) => x.plain)).toEqual([
            'Подготовить диплом',
            'Написать введение',
            'Найти источники',
            'Выбрать тему',
            'Сдать отчёт',
            'Старый черновик',
        ]);
        const deep = items.find((x) => x.plain === 'Найти источники')!;
        expect(deep.kind).toBe('subtask');
        expect(deep.depth).toBe(2);
        expect(deep.parents).toEqual(['Подготовить диплом', 'Написать введение']);
        expect(deep.tags).toEqual(['study']);
    });

    it('indents subtasks under their parent in browse mode and hides closed items by default', () => {
        const res = searchLinkableItems(items, { query: '' });
        expect(res.map((m) => [m.item.plain, m.indentDepth])).toEqual([
            ['Подготовить диплом', 0],
            ['Написать введение', 1],
            ['Найти источники', 2],
            ['Сдать отчёт', 0],
        ]);
    });

    it('matches multi-word queries across parent task + nested subtask', () => {
        const res = searchLinkableItems(items, { query: 'диплом источники' });
        expect(res).toHaveLength(1);
        expect(res[0].item.plain).toBe('Найти источники');
        expect(res[0].showBreadcrumb).toBe(true);
    });

    it('filters by #tag including subtasks of tagged tasks, ranking direct title match first', () => {
        const res = searchLinkableItems(items, { query: '#study введение' });
        expect(res.map((m) => m.item.plain)).toEqual(['Написать введение', 'Найти источники']);
    });

    it('excludes self and already-linked tasks/subtasks', () => {
        const deep = items.find((x) => x.plain === 'Найти источники')!;
        const att = buildTaskAttachment(deep, deep.blockId);
        const res = searchLinkableItems(items, {
            query: '',
            excludeKey: THESIS.id,
            existingAttachments: [att],
        });
        expect(res.map((m) => m.item.plain)).toEqual(['Написать введение', 'Сдать отчёт']);
        // Parent was excluded, so the remaining subtask shows its breadcrumb instead of indenting under the wrong task.
        expect(res[0].indentDepth).toBe(0);
        expect(res[0].showBreadcrumb).toBe(true);
    });

    it('round-trips subtask attachments through Markdown details and resolves live state', () => {
        const deep = items.find((x) => x.plain === 'Найти источники')!;
        const att = buildTaskAttachment(deep, deep.blockId);
        expect(att).toEqual({
            kind: 'task',
            target: '10 Inbox/Tasks/Inbox#^t11111',
            label: 'Подготовить диплом › Написать введение › Найти источники',
        });

        const line = attachmentLine(att);
        expect(line).toBe(
            '→ [[10 Inbox/Tasks/Inbox#^t11111|Подготовить диплом › Написать введение › Найти источники]]'
        );

        const parsed = parseDetails([line]);
        expect(parsed.attachments).toEqual([att]);

        // Even if the subtask is later renamed or shifts lines, resolving by ^block-id finds the live subtask.
        const renamedThesis = makeTask(5, 'Подготовить диплом', {
            subtasks: [
                makeSub(8, 'Написать введение', {
                    subtasks: [
                        makeSub(9, 'Собрать литературу', {
                            status: 'in-progress',
                            blockId: 't11111',
                        }),
                    ],
                }),
            ],
        });
        const resolved = resolveLinkedTask([renamedThesis], parsed.attachments[0]);
        expect(resolved?.plain).toBe('Собрать литературу');
        expect(resolved?.status).toBe('in-progress');
        expect(formatLinkLabel(resolved!)).toBe(
            'Подготовить диплом › Написать введение › Собрать литературу'
        );
    });
});

describe('closed parents and grouped links', () => {
    // A done task whose steps were never ticked: they finish with it.
    const TOMORROW = makeTask(30, 'На завтра', {
        status: 'done',
        completed: true,
        subtasks: [makeSub(31, 'Сходить на пары'), makeSub(32, 'Постричься')],
    });
    const SEMESTER = makeTask(40, '3 семестр', {
        subtasks: [
            makeSub(41, 'Веб', {
                subtasks: [makeSub(42, 'Лаба 1'), makeSub(43, 'Лаба 2'), makeSub(44, 'Лаба 3')],
            }),
            makeSub(45, 'Практикум', {
                subtasks: [
                    makeSub(46, 'Спринт', {
                        subtasks: [makeSub(47, 'Тема 1'), makeSub(48, 'Тема 2')],
                    }),
                ],
            }),
            makeSub(49, 'Сессия', { subtasks: [makeSub(50, 'Экзамен')] }),
        ],
    });
    const all = collectLinkableItems([TOMORROW, SEMESTER, REPORT]);
    const pick = (title: string) => {
        const item = all.find((x) => x.plain === title)!;
        return { entry: title, item };
    };

    it('treats open subtasks under a closed task as closed and hides them from Active', () => {
        const pairs = all.find((x) => x.plain === 'Сходить на пары')!;
        expect(pairs.status).toBe('todo');
        expect(pairs.closedAncestor).toBe(true);
        expect(isClosedItem(pairs)).toBe(true);

        const active = searchLinkableItems(all, { query: '' }).map((m) => m.item.plain);
        expect(active).not.toContain('На завтра');
        expect(active).not.toContain('Сходить на пары');
        expect(active).not.toContain('Постричься');

        const searched = searchLinkableItems(all, { query: 'пары' });
        expect(searched).toHaveLength(0);
        const withClosed = searchLinkableItems(all, { query: '', includeClosed: true });
        expect(withClosed.map((m) => m.item.plain)).toContain('Сходить на пары');
    });

    it('gathers links under shared parents recursively, folding single-branch chains', () => {
        const tree = groupTaskLinks([
            pick('Лаба 1'),
            pick('Лаба 2'),
            pick('Тема 1'),
            pick('Лаба 3'),
            pick('Тема 2'),
            pick('Экзамен'),
            pick('Сдать отчёт'),
        ]);
        const show = (nodes: ReturnType<typeof groupTaskLinks<string>>): unknown[] =>
            nodes.map((n) =>
                n.type === 'link' ? n.label : { [n.label]: show(n.children) }
            );
        expect(show(tree)).toEqual([
            {
                '3 семестр': [
                    { Веб: ['Лаба 1', 'Лаба 2', 'Лаба 3'] },
                    { 'Практикум › Спринт': ['Тема 1', 'Тема 2'] },
                    'Сессия › Экзамен',
                ],
            },
            'Сдать отчёт',
        ]);
    });

    it('keeps a lone link as one chip with its trail, and a linked parent as its group header', () => {
        expect(groupTaskLinks([pick('Лаба 2')])).toMatchObject([
            { type: 'link', label: '3 семестр › Веб › Лаба 2' },
        ]);
        const tree = groupTaskLinks([pick('Веб'), pick('Лаба 1')]);
        expect(tree).toHaveLength(1);
        const group = tree[0];
        expect(group.type).toBe('group');
        if (group.type !== 'group') return;
        expect(group.label).toBe('3 семестр › Веб');
        expect(group.self.map((s) => s.entry)).toEqual(['Веб']);
        expect(group.children).toMatchObject([{ type: 'link', label: 'Лаба 1' }]);
    });
});

describe('TaskLinkPickerModal & stacked Modal behavior', () => {
    let host: HTMLElement;
    let root: Root;

    beforeEach(() => {
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it('navigates with ArrowDown/Enter and picks a nested subtask', () => {
        const onPick = vi.fn();
        act(() =>
            root.render(
                React.createElement(TaskLinkPickerModal, {
                    tasks: [THESIS, REPORT],
                    onClose: () => {},
                    onPick,
                })
            )
        );

        const input = document.querySelector<HTMLInputElement>('.zenith-taskpick__search input')!;
        expect(input).toBeTruthy();

        // Move down twice: 0 = Подготовить диплом, 1 = Написать введение, 2 = Найти источники
        act(() => {
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        });
        act(() => {
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        });

        expect(onPick).toHaveBeenCalledTimes(1);
        expect(onPick.mock.calls[0][0].plain).toBe('Найти источники');
        expect(onPick.mock.calls[0][0].kind).toBe('subtask');
    });

    it('closes only the stacked picker on Escape, keeping the parent editor modal open', () => {
        const closeParent = vi.fn();
        const closePicker = vi.fn();

        act(() =>
            root.render(
                React.createElement(
                    Modal,
                    { title: 'Parent Task Editor', onClose: closeParent },
                    React.createElement(TaskLinkPickerModal, {
                        tasks: [THESIS],
                        onClose: closePicker,
                        onPick: () => {},
                    })
                )
            )
        );

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });

        expect(closePicker).toHaveBeenCalledTimes(1);
        expect(closeParent).not.toHaveBeenCalled();
    });
});
