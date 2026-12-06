import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CalendarEntry, CalendarSpan } from '../services/calendarTasks';
import { dayDelta } from '../services/calendarMove';

/** Pixels a pointer travels before a press becomes a drag rather than a click. */
const THRESHOLD = 5;
/** A click this soon after a drop is the end of the drag, not a request to open. */
const SWALLOW_MS = 300;

type Grab =
    | { kind: 'entry'; entry: CalendarEntry; from: string; label: string }
    | { kind: 'span'; span: CalendarSpan; from: string; label: string };

export interface MonthDrag {
    /** The day under the pointer while something is being carried. */
    over: string | null;
    /** What is being carried, and where the pointer is — drawn as a ghost. */
    ghost: { label: string; x: number; y: number } | null;
    startEntry: (e: React.PointerEvent, entry: CalendarEntry, date: string) => void;
    startSpan: (e: React.PointerEvent, span: CalendarSpan) => void;
    /** True when a click is the tail of a drag and should do nothing. */
    swallowClick: () => boolean;
}

/** The day cell under a point: the cells carry `data-date`, and lie under everything else. */
export function dateAt(x: number, y: number): string | null {
    for (const el of document.elementsFromPoint(x, y)) {
        const date = (el as HTMLElement).dataset?.date;
        if (date) return date;
    }
    return null;
}

/**
 * Carrying a task from one day of the month to another.
 *
 * A mouse or a pen only. On a touch screen the same press is the start of a
 * scroll, and a month that grabbed it would be a month that could not be
 * scrolled past; there, a task is moved from its sheet.
 */
export function useMonthDrag(opts: {
    enabled: boolean;
    onMoveEntry: (entry: CalendarEntry, to: string) => void;
    onMoveSpan: (span: CalendarSpan, days: number) => void;
}): MonthDrag | null {
    const { enabled } = opts;
    const latest = useRef(opts);
    latest.current = opts;

    const [over, setOver] = useState<string | null>(null);
    const [ghost, setGhost] = useState<MonthDrag['ghost']>(null);
    const session = useRef<{ grab: Grab; x0: number; y0: number; moved: boolean } | null>(null);
    const swallowUntil = useRef(0);
    const detach = useRef<(() => void) | null>(null);

    useEffect(() => () => detach.current?.(), []);

    const begin = useCallback((e: React.PointerEvent, grab: Grab) => {
        if (e.button !== 0 || e.pointerType === 'touch') return;
        detach.current?.();
        session.current = { grab, x0: e.clientX, y0: e.clientY, moved: false };

        const move = (ev: PointerEvent) => {
            const s = session.current;
            if (!s) return;
            if (!s.moved) {
                if (Math.hypot(ev.clientX - s.x0, ev.clientY - s.y0) < THRESHOLD) return;
                s.moved = true;
                document.body.classList.add('zenith-tcal-carrying');
            }
            ev.preventDefault();
            setGhost({ label: s.grab.label, x: ev.clientX, y: ev.clientY });
            setOver(dateAt(ev.clientX, ev.clientY));
        };

        const end = (ev: PointerEvent, drop: boolean) => {
            const s = session.current;
            stop();
            if (!s?.moved) return;
            swallowUntil.current = Date.now() + SWALLOW_MS;
            if (!drop) return;
            const to = dateAt(ev.clientX, ev.clientY);
            if (!to || to === s.grab.from) return;
            if (s.grab.kind === 'entry') latest.current.onMoveEntry(s.grab.entry, to);
            else latest.current.onMoveSpan(s.grab.span, dayDelta(s.grab.from, to));
        };

        const up = (ev: PointerEvent) => end(ev, true);
        const cancel = (ev: PointerEvent) => end(ev, false);
        const key = (ev: KeyboardEvent) => {
            if (ev.key !== 'Escape' || !session.current?.moved) return;
            ev.preventDefault();
            ev.stopPropagation();
            swallowUntil.current = Date.now() + SWALLOW_MS;
            stop();
        };

        function stop() {
            session.current = null;
            setGhost(null);
            setOver(null);
            document.body.classList.remove('zenith-tcal-carrying');
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', cancel);
            window.removeEventListener('keydown', key, true);
            detach.current = null;
        }

        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', cancel);
        window.addEventListener('keydown', key, true);
        detach.current = stop;
    }, []);

    const startEntry = useCallback(
        (e: React.PointerEvent, entry: CalendarEntry, date: string) =>
            begin(e, { kind: 'entry', entry, from: date, label: entry.task.title }),
        [begin]
    );

    const startSpan = useCallback(
        (e: React.PointerEvent, span: CalendarSpan) => {
            // A bar is grabbed at some day along it, and moves by however far
            // that day is carried.
            const from = dateAt(e.clientX, e.clientY);
            if (from) begin(e, { kind: 'span', span, from, label: span.task.title });
        },
        [begin]
    );

    const swallowClick = useCallback(() => Date.now() < swallowUntil.current, []);

    if (!enabled) return null;
    return { over, ghost, startEntry, startSpan, swallowClick };
}
