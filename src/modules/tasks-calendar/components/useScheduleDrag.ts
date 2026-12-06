import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SuggestModal, type App } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import type { Translator } from '../../../core/i18n';
import { addDays } from '../../../core/calendarDates';
import type { Task } from '../../../store/taskSlice';
import type { TaskPatch } from '../../tasks/services/taskFormat';
import { plainTitle } from '../../tasks/services/titleLinks';
import type { CalendarEntry } from '../services/calendarTasks';
import { formatMinutes, type TimedBlock } from '../services/calendarTime';
import {
    SNAP_MINUTES,
    canPlace,
    canPlaceOrUndated,
    snap,
    movedSlot,
    resizedSlot,
    slotChange,
    type DragMode,
    type GridSlot,
} from '../services/calendarDrag';

/** A task moved on the grid: the change, its undo, and where it went. */
export type ScheduleShift = (task: Task, patch: TaskPatch, undo: TaskPatch, to: GridSlot) => void;

/** Where a point on the grid is: which day's column, and how far down it. */
export type SlotAt = (clientX: number, clientY: number) => { date: string; minutes: number } | null;

/** Pixels a pointer has to travel before a press becomes a drag rather than a click. */
const DRAG_THRESHOLD = 4;

/** How long the arrow keys wait for the next press before writing. */
const KEY_SETTLE_MS = 900;

/** A click this soon after a drop is the end of the drag, not a request to open. */
const SWALLOW_MS = 300;

export interface ScheduleDrag {
    /** Where the task being moved would land, drawn as a ghost. */
    ghost: { taskId: string; slot: GridSlot } | null;
    // Properties rather than methods: they are handed around as callbacks.
    startBlock: (
        e: React.PointerEvent,
        block: TimedBlock<CalendarEntry>,
        mode: 'move' | 'resize'
    ) => void;
    startChip: (e: React.PointerEvent, entry: CalendarEntry, date: string) => void;
    keyBlock: (e: React.KeyboardEvent, block: TimedBlock<CalendarEntry>, date: string) => void;
    tapSlot: (date: string, minutes: number) => void;
    /** Pressed on an empty stretch with a mouse: drawn down, a new block. */
    startCreate: (e: React.PointerEvent, date: string, minutes: number) => void;
    /** True when a click is the tail of a drag and should do nothing. */
    swallowClick: () => boolean;
}

interface Session {
    task: Task;
    mode: DragMode;
    from: GridSlot;
    /** Minutes between the pointer and the block's top when it was grabbed. */
    grab: number;
    x0: number;
    y0: number;
    moved: boolean;
    slot: GridSlot | null;
}

type SlotItem = { kind: 'new'; text: string } | { kind: 'task'; task: Task };

/**
 * An empty stretch of the grid, asked what goes in it: words typed are a new
 * task at that hour; or one of the day's tasks with no hour, or a task with no
 * day at all, is put there.
 */
export class SlotModal extends SuggestModal<SlotItem> {
    constructor(
        app: App,
        private readonly t: Translator,
        placeholder: string,
        private readonly tasks: Task[],
        private readonly onNew: (text: string) => void,
        private readonly onPick: (task: Task) => void
    ) {
        super(app);
        this.setPlaceholder(placeholder);
    }
    getSuggestions(query: string): SlotItem[] {
        const q = query.trim().toLowerCase();
        const found: SlotItem[] = this.tasks
            .filter((task) => !q || plainTitle(task.title).toLowerCase().includes(q))
            .slice(0, 30)
            .map((task) => ({ kind: 'task', task }));
        return q ? [{ kind: 'new', text: query.trim() }, ...found] : found;
    }
    renderSuggestion(item: SlotItem, el: HTMLElement): void {
        // Obsidian's own two lines, as its other pickers draw them.
        const box = el.createDiv({ cls: 'suggestion-content' });
        if (item.kind === 'new') {
            box.createDiv({ cls: 'suggestion-title', text: `+ ${item.text}` });
            box.createDiv({ cls: 'suggestion-note', text: this.t('calendar.slot.new') });
            return;
        }
        box.createDiv({ cls: 'suggestion-title', text: plainTitle(item.task.title) });
        box.createDiv({
            cls: 'suggestion-note',
            text: item.task.dueDate ?? this.t('calendar.undated'),
        });
    }
    onChooseSuggestion(item: SlotItem): void {
        if (item.kind === 'new') this.onNew(item.text);
        else this.onPick(item.task);
    }
}

/**
 * Moving tasks on the hour grid: drag a block, stretch it by its foot, drop an
 * hour-less task from the all-day band, tap an empty slot, or nudge a focused
 * block with the arrow keys. Every gesture ends in the same place — a change to
 * the task's line through the writer, with the title checked so a note that
 * moved underneath is refused rather than rewritten.
 *
 * A touch on a block is not a drag — on a phone that would steal every scroll
 * of the grid — so touch gets the tap on an empty slot instead, and the
 * keyboard gets the arrows.
 */
export function useScheduleDrag(opts: {
    enabled: boolean;
    t: Translator;
    defaultSlot: number;
    slotAt: React.MutableRefObject<SlotAt | null>;
    allDayByDate: Map<string, CalendarEntry[]>;
    /** Writes the move, with its way back. */
    onShift: ScheduleShift;
    /** The tasks with no day, offered for an empty slot too. */
    undated: Task[];
    /** A new task at `slot`; `ranged` when its end was drawn rather than assumed. */
    onCreate: (slot: GridSlot, text: string, ranged: boolean) => void;
}): ScheduleDrag | null {
    const { enabled, t, defaultSlot, slotAt, allDayByDate, onShift, undated, onCreate } = opts;
    const { app } = useApp();
    const [ghost, setGhost] = useState<ScheduleDrag['ghost']>(null);
    const session = useRef<Session | null>(null);
    /** Ends the drag under way, taking its window listeners with it. */
    const endDrag = useRef<(() => void) | null>(null);
    const swallowUntil = useRef(0);
    const keys = useRef<{
        task: Task;
        mode: 'move' | 'resize';
        slot: GridSlot;
        timer: number;
    } | null>(null);

    /**
     * The drop, handed to the calendar's one way of moving a task: drawn at
     * once, written after, and offered back in a notice. A deadline moved is
     * no longer asked about first — it is a click away from where it was.
     */
    const commit = useCallback(
        (task: Task, mode: DragMode, to: GridSlot) => {
            const { patch } = slotChange(task, mode, to);
            const undo: TaskPatch = {};
            for (const key of Object.keys(patch) as Array<keyof TaskPatch>) {
                (undo as Record<string, unknown>)[key] =
                    (task as unknown as Record<string, unknown>)[key] ?? null;
            }
            setGhost(null);
            onShift(task, patch, undo, to);
        },
        [onShift]
    );

    const begin = useCallback(
        (e: React.PointerEvent, s: Omit<Session, 'x0' | 'y0' | 'moved' | 'slot'>) => {
            // Mouse and pen drag; a finger scrolls. Only the primary button.
            if (!enabled || e.pointerType === 'touch' || e.button !== 0) return;
            // A drag whose release was never seen (let go outside the window)
            // is ended before another begins, rather than left listening.
            endDrag.current?.();
            session.current = { ...s, x0: e.clientX, y0: e.clientY, moved: false, slot: null };
            const win = (e.currentTarget as HTMLElement).ownerDocument.defaultView ?? window;

            const move = (ev: PointerEvent) => {
                const cur = session.current;
                if (!cur) return;
                if (
                    !cur.moved &&
                    Math.hypot(ev.clientX - cur.x0, ev.clientY - cur.y0) < DRAG_THRESHOLD
                ) {
                    return;
                }
                cur.moved = true;
                const at = slotAt.current?.(ev.clientX, ev.clientY);
                if (!at) return;
                const length = cur.from.end - cur.from.start;
                cur.slot =
                    cur.mode === 'resize'
                        ? resizedSlot(cur.from.date, cur.from.start, at.minutes)
                        : movedSlot(at.date, at.minutes - cur.grab, length);
                setGhost({ taskId: cur.task.id, slot: cur.slot });
            };
            const stop = (commitIt: boolean) => {
                endDrag.current = null;
                win.removeEventListener('pointermove', move);
                win.removeEventListener('pointerup', up);
                win.removeEventListener('pointercancel', cancel);
                win.removeEventListener('keydown', escape, true);
                const cur = session.current;
                session.current = null;
                if (!cur?.moved) return;
                swallowUntil.current = Date.now() + SWALLOW_MS;
                if (commitIt && cur.slot) commit(cur.task, cur.mode, cur.slot);
                else setGhost(null);
            };
            const up = () => stop(true);
            const cancel = () => stop(false);
            const escape = (ev: KeyboardEvent) => {
                if (ev.key !== 'Escape') return;
                ev.stopPropagation();
                stop(false);
            };
            win.addEventListener('pointermove', move);
            win.addEventListener('pointerup', up);
            win.addEventListener('pointercancel', cancel);
            win.addEventListener('keydown', escape, true);
            endDrag.current = () => stop(false);
        },
        [enabled, slotAt, commit]
    );

    const startBlock = useCallback<ScheduleDrag['startBlock']>(
        (e, block, mode) => {
            const at = slotAt.current?.(e.clientX, e.clientY);
            const date = at?.date;
            if (!date) return;
            e.stopPropagation();
            begin(e, {
                task: block.item.task,
                mode,
                from: { date, start: block.start, end: block.end },
                grab: mode === 'move' && at ? at.minutes - block.start : 0,
            });
        },
        [begin, slotAt]
    );

    const startChip = useCallback<ScheduleDrag['startChip']>(
        (e, entry, date) => {
            if (!canPlace(entry.task, date)) return;
            begin(e, {
                task: entry.task,
                mode: 'place',
                from: { date, start: 9 * 60, end: 9 * 60 + defaultSlot },
                // Held by its top: the ghost hangs from the pointer.
                grab: 0,
            });
        },
        [begin, defaultSlot]
    );

    const keyBlock = useCallback<ScheduleDrag['keyBlock']>(
        (e, block, date) => {
            if (!enabled) return;
            const task = block.item.task;
            let cur = keys.current?.task.id === task.id ? keys.current : null;
            if (e.key === 'Escape' && cur) {
                window.clearTimeout(cur.timer);
                keys.current = null;
                setGhost(null);
                e.preventDefault();
                return;
            }
            if (e.key === 'Enter' && cur) {
                window.clearTimeout(cur.timer);
                keys.current = null;
                commit(cur.task, cur.mode, cur.slot);
                e.preventDefault();
                return;
            }
            if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
            e.preventDefault();

            const slot = cur?.slot ?? { date, start: block.start, end: block.end };
            const resize = e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown');
            const step =
                e.key === 'ArrowUp' ? -SNAP_MINUTES : e.key === 'ArrowDown' ? SNAP_MINUTES : 0;
            const days = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
            const next = resize
                ? resizedSlot(slot.date, slot.start, slot.end + step)
                : movedSlot(addDays(slot.date, days), slot.start + step, slot.end - slot.start);

            if (cur) window.clearTimeout(cur.timer);
            const mode: 'move' | 'resize' = resize || cur?.mode === 'resize' ? 'resize' : 'move';
            cur = {
                task,
                mode,
                slot: next,
                timer: window.setTimeout(() => {
                    const pending = keys.current;
                    keys.current = null;
                    if (pending) commit(pending.task, pending.mode, pending.slot);
                }, KEY_SETTLE_MS),
            };
            keys.current = cur;
            setGhost({ taskId: task.id, slot: next });
        },
        [enabled, commit]
    );

    /** What goes in `slot`, asked: new words, or a task waiting for an hour. */
    const askSlot = useCallback(
        (slot: GridSlot, ranged: boolean) => {
            const seen = new Set<string>();
            const waiting = [
                ...(allDayByDate.get(slot.date) ?? []).map((entry) => entry.task),
                ...undated,
            ].filter(
                (task) =>
                    canPlaceOrUndated(task, slot.date) && !seen.has(task.id) && seen.add(task.id)
            );
            new SlotModal(
                app,
                t,
                t('calendar.slot.placeholder', {
                    time: `${formatMinutes(slot.start)}–${formatMinutes(slot.end)}`,
                }),
                waiting,
                (text) => onCreate(slot, text, ranged),
                (task) => commit(task, ranged ? 'resize' : 'place', slot)
            ).open();
        },
        [allDayByDate, undated, app, t, onCreate, commit]
    );

    const tapSlot = useCallback<ScheduleDrag['tapSlot']>(
        (date, minutes) => {
            if (!enabled) return;
            askSlot(movedSlot(date, minutes, defaultSlot), false);
        },
        [enabled, askSlot, defaultSlot]
    );

    /** A press on an empty stretch, drawn down: the block it marks, then asked. */
    const startCreate = useCallback<ScheduleDrag['startCreate']>(
        (e, date, minutes) => {
            if (!enabled || e.pointerType !== 'mouse' || e.button !== 0) return;
            endDrag.current?.();
            const win = (e.currentTarget as HTMLElement).ownerDocument.defaultView ?? window;
            const x0 = e.clientX;
            const y0 = e.clientY;
            const from = snap(minutes);
            let moved = false;
            let slot: GridSlot | null = null;
            const move = (ev: PointerEvent) => {
                if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_THRESHOLD) return;
                moved = true;
                const at = slotAt.current?.(ev.clientX, ev.clientY);
                if (!at) return;
                const to = snap(at.minutes);
                slot =
                    to >= from
                        ? resizedSlot(date, from, to)
                        : resizedSlot(date, Math.max(0, to), from);
                setGhost({ taskId: '', slot });
            };
            const stop = (open: boolean) => {
                endDrag.current = null;
                win.removeEventListener('pointermove', move);
                win.removeEventListener('pointerup', up);
                win.removeEventListener('pointercancel', cancel);
                if (!moved) return;
                swallowUntil.current = Date.now() + SWALLOW_MS;
                setGhost(null);
                if (open && slot) askSlot(slot, true);
            };
            const up = () => stop(true);
            const cancel = () => stop(false);
            win.addEventListener('pointermove', move);
            win.addEventListener('pointerup', up);
            win.addEventListener('pointercancel', cancel);
            endDrag.current = () => stop(false);
        },
        [enabled, slotAt, askSlot]
    );

    // A drag under way when the view goes (a tab closed mid-drag) is dropped,
    // and its four window listeners with it — they outlived the view.
    useEffect(() => () => endDrag.current?.(), []);

    // A pending keyboard move is written, not lost, when the view goes away.
    useEffect(
        () => () => {
            const pending = keys.current;
            if (!pending) return;
            window.clearTimeout(pending.timer);
            keys.current = null;
            commit(pending.task, pending.mode, pending.slot);
        },
        [commit]
    );

    if (!enabled) return null;
    return {
        ghost,
        startBlock,
        startChip,
        keyBlock,
        tapSlot,
        startCreate,
        swallowClick: () => Date.now() < swallowUntil.current,
    };
}
