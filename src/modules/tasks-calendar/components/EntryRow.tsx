import React, {
    forwardRef,
    useCallback,
    useImperativeHandle,
    useRef,
    useState,
    type FC,
    type ReactNode,
} from 'react';
import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import type { Translator } from '../../../core/i18n';
import type { TaskStatus } from '../../../core/constants';
import { useSwipeActions } from '../../../core/useSwipeActions';
import { useLongPress } from '../../../core/useLongPress';
import { ICON } from '../../../components/shared/iconSize';
import { TaskStatusControl } from '../../tasks/components/taskStatusUi';
import { marginText } from '../../tasks/services/taskMargin';
import { plainTitle } from '../../tasks/services/titleLinks';
import type { CalendarEntry } from '../services/calendarTasks';
import { entryMarks } from '../services/calendarGhosts';
import { formatMinutes } from '../services/calendarTime';
import { KindIcon, kindKey } from './kindUi';
import { finished, noteName } from './TaskChip';

/** Opens a task's menu at a point — a right-click, a long press, a swipe. */
export type EntryMenuOpener = (
    entry: CalendarEntry,
    at: { x: number; y: number } | MouseEvent
) => void;

/** What the add line hands back: the words, and whether the full sheet was asked for. */
export interface DayAdd {
    text: string;
    expand: boolean;
    /** The words as typed, with nothing in them read as a day or an hour. */
    literal: boolean;
}

/** What every list of entries does with one of them. */
export interface EntryActions {
    onOpen: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    onStatus: (entry: CalendarEntry, status: TaskStatus) => void;
    onMenu?: EntryMenuOpener;
    /** Pressed with a mouse: carried to another day. */
    onCarry?: (e: React.PointerEvent, entry: CalendarEntry) => void;
}

/**
 * Names for the rows of a list, which outlast the file being read again: an id
 * is a line number, and closing a repeating task puts a line in above it.
 */
export function rowNames(entries: readonly CalendarEntry[]): Map<CalendarEntry, string> {
    const taken = new Map<string, number>();
    const names = new Map<CalendarEntry, string>();
    for (const entry of entries) {
        const { filePath, title, dueDate } = entry.task;
        const base = `${filePath}|${title}|${dueDate ?? ''}`;
        const n = taken.get(base) ?? 0;
        taken.set(base, n + 1);
        names.set(entry, n ? `${base}|${n}` : base);
    }
    return names;
}

/** The kinds a row says nothing of: it is simply on its day, or its hour is red. */
const PLAIN_KINDS = new Set(['due', 'done', 'cancelled', 'overdue']);

/**
 * One task on a day: its hour in the margin, its circle, its words.
 *
 * The margin says only what the day does not: the hour, or — for one that is
 * overdue — the day it was due, in red. On a phone it stands at the end of the
 * line instead, and the words have the width.
 */
export const EntryRow: FC<
    EntryActions & {
        t: Translator;
        entry: CalendarEntry;
        today: string;
        dim?: boolean;
        /** Just closed: struck where it stands, for the moment it can be taken back. */
        closing?: boolean;
        /** The row's name and part, for the list that moves its rows. */
        name?: string;
        part?: 'open' | 'done';
        /** What stands at the end of the line. */
        meta?: ReactNode;
        /** Put on the day this list is of. */
        bring?: { label: string; run: () => void };
    }
> = ({
    t,
    entry,
    today,
    dim,
    closing,
    name,
    part,
    meta,
    bring,
    onOpen,
    onStatus,
    onMenu,
    onCarry,
}) => {
    const { task, kind } = entry;
    const rowRef = useRef<HTMLLIElement | null>(null);
    const closed = closing || finished(task);
    // A phone has no dragging a task to another day: a swipe right closes it,
    // a swipe left offers the days it could go to, and so does a long press.
    const menuAtRow = () => {
        const r = rowRef.current?.getBoundingClientRect();
        if (r && onMenu) onMenu(entry, { x: r.left + r.width / 2, y: r.bottom });
    };
    const swipe = useSwipeActions({
        enabled: true,
        onRight: () => onStatus(entry, closed ? 'todo' : 'done'),
        onLeft: onMenu ? menuAtRow : undefined,
    });
    const press = useLongPress(
        (x, y) => onMenu?.(entry, { x, y }),
        (e) => {
            if (!onMenu) return;
            e.preventDefault();
            onMenu(entry, e.nativeEvent);
        }
    );
    const swipeRowRef = swipe.rowRef;
    const setRow = useCallback(
        (el: HTMLLIElement | null) => {
            rowRef.current = el;
            swipeRowRef(el);
        },
        [swipeRowRef]
    );

    const late = kind === 'overdue';
    const when = late
        ? marginText(task, today, t, false).text
        : entry.startMinutes !== undefined
          ? formatMinutes(entry.startMinutes)
          : '';
    const hours =
        entry.startMinutes !== undefined && entry.endMinutes !== undefined
            ? `${formatMinutes(entry.startMinutes)}–${formatMinutes(entry.endMinutes)}\n`
            : '';

    return (
        <li
            ref={setRow}
            className={[
                'zenith-tcal__srow',
                'is-entry',
                `is-${kind}`,
                entryMarks(entry),
                closed ? 'is-closed' : '',
                dim ? 'is-dim' : '',
                (task.priority === 'high' || task.priority === 'urgent') && !closed
                    ? `is-priority-${task.priority}`
                    : '',
                swipe.pulling ? `is-pulling-${swipe.pulling}` : '',
                swipe.armed ? 'is-armed' : '',
            ]
                .filter(Boolean)
                .join(' ')}
            data-task={task.id}
            data-row={name}
            data-part={part}
            onContextMenu={press.onContextMenu}
        >
            <div className="zenith-tcal__srow-under" aria-hidden="true">
                <span className="zenith-tcal__srow-under-done">
                    {t(closed ? 'calendar.swipe.reopen' : 'tasks.swipe.done')}
                </span>
                <span className="zenith-tcal__srow-under-move">{t('calendar.swipe.move')}</span>
            </div>
            <div
                className="zenith-tcal__srow-line"
                ref={swipe.sheetRef}
                onPointerDown={(e) => {
                    swipe.handlers.onPointerDown(e);
                    press.onPointerDown(e);
                    if (onCarry && e.pointerType === 'mouse' && e.button === 0) onCarry(e, entry);
                }}
                onPointerMove={(e) => {
                    swipe.handlers.onPointerMove(e);
                    press.onPointerMove(e);
                }}
                onPointerUp={(e) => {
                    swipe.handlers.onPointerUp(e);
                    press.onPointerUp();
                }}
                onPointerCancel={() => {
                    swipe.handlers.onPointerCancel();
                    press.onPointerCancel();
                }}
            >
                <span className={`zenith-tcal__srow-when ${late && !closed ? 'is-late' : ''}`}>
                    {when}
                </span>
                <span className="zenith-tcal__srow-mark">
                    <TaskStatusControl
                        status={closing ? 'done' : task.status}
                        onChange={(s) => onStatus(entry, s)}
                    />
                </span>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tcal__srow-title"
                    onClick={(e) => {
                        if (swipe.swallowClick() || press.swallowClick()) return;
                        onOpen(entry, e);
                    }}
                    title={`${plainTitle(task.title)}\n${hours}${noteName(task.filePath)}`}
                >
                    <span className="zenith-tcal__srow-words">{plainTitle(task.title)}</span>
                </button>
                <span className="zenith-tcal__srow-meta">
                    {closing ? (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--link"
                            onClick={() => onStatus(entry, 'todo')}
                        >
                            {t('calendar.undo')}
                        </button>
                    ) : (
                        <>
                            {meta ??
                                (task.goal && (
                                    <span className="zenith-tcal__srow-goal">{task.goal}</span>
                                ))}
                            {!PLAIN_KINDS.has(kind) && (
                                <span
                                    className="zenith-tcal__srow-kind"
                                    title={t(kindKey(kind))}
                                    aria-label={t(kindKey(kind))}
                                >
                                    <KindIcon kind={kind} size={ICON.xs} />
                                </span>
                            )}
                            {bring && (
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--fine"
                                    onClick={bring.run}
                                    aria-label={bring.label}
                                    title={bring.label}
                                >
                                    <ArrowRight size={ICON.sm} />
                                </button>
                            )}
                        </>
                    )}
                </span>
            </div>
        </li>
    );
};

/** A line on a day that is not a task to close: a class, a project's deadline, a run of days. */
export const MarkRow: FC<{
    kind: 'class' | 'milestone' | 'span';
    when?: ReactNode;
    words: string;
    meta?: ReactNode;
    /** A run's own colour. */
    color?: string;
    onOpen?: (event: React.MouseEvent) => void;
}> = ({ kind, when, words, meta, color, onOpen }) => (
    <li
        className={`zenith-tcal__srow is-${kind}`}
        style={color ? { ['--tcal-kind' as string]: color } : undefined}
    >
        <div className="zenith-tcal__srow-line">
            <span className="zenith-tcal__srow-when">{when}</span>
            <span className="zenith-tcal__srow-mark" aria-hidden="true">
                <i />
            </span>
            {onOpen ? (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tcal__srow-title"
                    onClick={onOpen}
                >
                    <span className="zenith-tcal__srow-words">{words}</span>
                </button>
            ) : (
                <span className="zenith-tcal__srow-title">
                    <span className="zenith-tcal__srow-words">{words}</span>
                </span>
            )}
            <span className="zenith-tcal__srow-meta">{meta}</span>
        </div>
    </li>
);

/**
 * A task written straight onto the day. The phrase is read as the Tasks
 * page's line reads it — "15:00 call Anna" gets its hour — and the day is this
 * one unless the words name another. Shift+Enter, or the button at the end,
 * takes the words to the full sheet instead.
 */
export const AddLine = forwardRef<
    HTMLInputElement,
    {
        t: Translator;
        /** What the line writes, for a screen reader: "A task for 12 October". */
        label: string;
        onAdd: (add: DayAdd) => Promise<boolean>;
        readLine?: (text: string) => string;
        autoFocus?: boolean;
        /** Left empty: whoever opened the line can put it away. */
        onLeave?: () => void;
    }
>(({ t, label, onAdd, readLine, autoFocus, onLeave }, ref) => {
    const [text, setText] = useState('');
    const [literal, setLiteral] = useState(false);
    const [busy, setBusy] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => input.current!, []);
    // What the line will do, said before Enter: "в пятницу" used to carry a
    // task off the selected day without a word.
    const reading = !literal && readLine ? readLine(text) : '';

    const send = async (expand: boolean) => {
        if (busy || (!expand && !text.trim())) return;
        setBusy(true);
        try {
            if (await onAdd({ text, expand, literal })) {
                setText('');
                setLiteral(false);
            }
        } finally {
            setBusy(false);
            // A disabled field drops the focus, and a list is written in a row.
            if (!expand) window.setTimeout(() => input.current?.focus(), 0);
        }
    };

    return (
        <div className={`zenith-tcal__addline ${text ? 'has-text' : ''}`}>
            <input
                ref={input}
                className="zenith-tcal__addline-input"
                value={text}
                placeholder={t('calendar.write')}
                aria-label={label}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                autoFocus={autoFocus}
                disabled={busy}
                onChange={(e) => {
                    setText(e.target.value);
                    if (!e.target.value) setLiteral(false);
                }}
                onBlur={() => {
                    if (!text && !busy) onLeave?.();
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void send(e.shiftKey || e.metaKey || e.ctrlKey);
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        if (text) setText('');
                        else input.current?.blur();
                    }
                }}
            />
            {reading && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--link zenith-tcal__addline-read"
                    title={t('tasks.quick.literal')}
                    onClick={() => setLiteral(true)}
                >
                    {reading}
                </button>
            )}
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--fine zenith-tcal__addline-more"
                aria-label={t('tasks.quick.more')}
                title={t('tasks.quick.more')}
                disabled={busy}
                // The field keeps the focus, or the line would be put away first.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void send(true)}
            >
                <SlidersHorizontal size={ICON.sm} />
            </button>
        </div>
    );
});

AddLine.displayName = 'AddLine';
