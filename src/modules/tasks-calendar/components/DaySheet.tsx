import React, { forwardRef, useCallback, useMemo, useRef, useState, type FC } from 'react';
import { ArrowRight, Columns3, FileText, SlidersHorizontal } from 'lucide-react';
import type { Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import { daysBetweenIso } from '../../../core/dateUtils';
import type { TaskStatus } from '../../../core/constants';
import { TaskStatusControl } from '../../tasks/components/taskStatusUi';
import { plainTitle } from '../../tasks/services/titleLinks';
import type { CalendarEntry, CalendarSpan, EntryKind } from '../services/calendarTasks';
import { entryMarks } from '../services/calendarGhosts';
import { formatMinutes } from '../services/calendarTime';
import { spanColor } from '../services/spanColor';
import { KindIcon, kindKey } from './kindUi';
import { finished, noteName } from './TaskChip';

import { ICON } from '../../../components/shared/iconSize';
import { useSwipeActions } from '../../../core/useSwipeActions';
import { useLongPress } from '../../../core/useLongPress';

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

interface DaySheetProps {
    t: Translator;
    date: string;
    today: string;
    /** Every entry on the day, sorted as the cell sorts them. */
    entries: CalendarEntry[];
    /** The multi-day tasks running through it. */
    running: CalendarSpan[];
    /** Every overdue task — offered for bringing forward to this day. */
    overdue: CalendarEntry[];
    focus: EntryKind | null;
    onOpenEntry: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    onOpenSpan: (span: CalendarSpan, event?: React.MouseEvent) => void;
    onStatus: (entry: CalendarEntry, status: TaskStatus) => void;
    /** Write a task for this day; resolves true once it is written. */
    onAdd: (add: DayAdd) => Promise<boolean>;
    /** What the words would be read as — the day, the hour, how long — or ''. */
    readLine?: (text: string) => string;
    /** The open tasks with no day, to give this one to. */
    undated?: CalendarEntry[];
    /** How much of the day is spoken for, and how much the day has. */
    load?: { minutes: number; budget: number };
    /** Pressed with a mouse: carried to a day on the month. */
    onCarry?: (e: React.PointerEvent, entry: CalendarEntry) => void;
    /** Bring these overdue tasks to this day. */
    onBring: (entries: CalendarEntry[]) => void;
    onOpenNote?: () => void;
    onOpenWeek?: () => void;
    onMenu?: EntryMenuOpener;
    /** The stretches of the day nothing holds, to put a task into. */
    windows?: Array<{ start: number; end: number }>;
    onWindow?: (window: { start: number; end: number }) => void;
    /** The day's classes, as lines of their own. */
    classes?: Array<{ key: string; start: number; end: number; subject: string; room: string }>;
    /** Projects due on the day. */
    milestones?: Array<{ title: string; open: () => void }>;
    /** Today's morning or evening ritual, at the hour it belongs to. */
    ritual?: { kind: 'morning' | 'evening'; open: () => void };
}

/** The windows named before the rest are left unsaid. */
const WINDOWS_SHOWN = 4;

/** The undated listed before "all N" is asked for. */
const UNDATED_SHOWN = 4;

/** "4 h 30 min", "45 min", "2 h". */
function hoursWords(minutes: number, t: Translator): string {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    const parts: string[] = [];
    if (h > 0) parts.push(t('calendar.load.h', { count: h }));
    if (m > 0 || h === 0) parts.push(t('calendar.load.min', { count: m }));
    return parts.join(' ');
}

/** "Today", "Tomorrow", "In 5 days", "3 days ago". */
function relativeDay(date: string, today: string, t: Translator): string {
    const d = daysBetweenIso(today, date);
    if (d === 0) return t('date.today');
    if (d === 1) return t('date.tomorrow');
    if (d === -1) return t('date.yesterday');
    return d > 0 ? t('date.inDays', { count: d }) : t('date.daysAgo', { count: -d });
}

/**
 * The day the month has selected, as a sheet beside it.
 *
 * Everything on the day, whole — the cell shows what fits, this shows the rest
 * — with the circle to close each one; a line to write a task straight onto the
 * day; the multi-day tasks running through it; and, for a day that is not yet
 * behind us, the overdue ones, each a click away from landing here.
 */
export const DaySheet = forwardRef<HTMLInputElement, DaySheetProps>(
    (
        {
            t,
            date,
            today,
            entries,
            running,
            overdue,
            focus,
            onOpenEntry,
            onOpenSpan,
            onStatus,
            onAdd,
            onBring,
            onOpenNote,
            onOpenWeek,
            onMenu,
            readLine,
            undated = [],
            load,
            onCarry,
            windows = [],
            onWindow,
            classes = [],
            milestones = [],
            ritual,
        },
        ref
    ) => {
        const locale = intlLocale(t.locale);
        const dayMonth = useMemo(
            () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }),
            [locale]
        );
        const weekday = useMemo(
            () => new Intl.DateTimeFormat(locale, { weekday: 'long' }),
            [locale]
        );
        const short = useMemo(
            () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
            [locale]
        );
        const when = isoToDate(date);
        const dayShort = short.format(when);
        // The overdue are brought to a day still ahead, never into the past;
        // so are the undated given one.
        const ahead = date >= today;
        const bring = ahead ? overdue : [];
        const [allUndated, setAllUndated] = useState(false);
        const waiting = ahead ? undated : [];
        const shownUndated = allUndated ? waiting : waiting.slice(0, UNDATED_SHOWN);
        const over = !!load && load.budget > 0 && load.minutes > load.budget * 60;
        // Each one once: a task that starts and is due on the same day is one
        // row with two reasons, not two rows.
        const rows = useMemo(() => {
            const seen = new Set<string>();
            return entries.filter((e) => {
                if (seen.has(e.task.id)) return false;
                seen.add(e.task.id);
                return true;
            });
        }, [entries]);

        return (
            <aside className="zenith-tcal__sheet" aria-label={dayMonth.format(when)}>
                <header className="zenith-tcal__sheet-head">
                    <div className="zenith-tcal__sheet-titles">
                        <h2 className="zenith-tcal__sheet-title">{dayMonth.format(when)}</h2>
                        <p className={`zenith-tcal__sheet-sub ${date === today ? 'is-today' : ''}`}>
                            <span className="zenith-tcal__sheet-weekday">
                                {weekday.format(when)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{relativeDay(date, today, t)}</span>
                            {load && load.minutes > 0 && (
                                <>
                                    <span aria-hidden="true">·</span>
                                    <span
                                        className={`zenith-tcal__sheet-load ${over ? 'is-over' : ''}`}
                                        title={
                                            load.budget > 0
                                                ? t('calendar.load.of', {
                                                      hours: load.budget,
                                                  })
                                                : undefined
                                        }
                                    >
                                        {hoursWords(load.minutes, t)}
                                    </span>
                                </>
                            )}
                        </p>
                    </div>
                    <div className="zenith-tcal__sheet-marks">
                        {ritual && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word zenith-tcal__ritual"
                                onClick={ritual.open}
                            >
                                {t(
                                    ritual.kind === 'morning'
                                        ? 'calendar.ritual.morning'
                                        : 'calendar.ritual.evening'
                                )}
                            </button>
                        )}
                        {onOpenWeek && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--fine"
                                onClick={onOpenWeek}
                                aria-label={t('calendar.openWeek')}
                                title={t('calendar.openWeek')}
                            >
                                <Columns3 size={ICON.md} />
                            </button>
                        )}
                        {onOpenNote && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--fine"
                                onClick={onOpenNote}
                                aria-label={t('calendar.openDailyNote')}
                                title={t('calendar.openDailyNote')}
                            >
                                <FileText size={ICON.md} />
                            </button>
                        )}
                    </div>
                </header>

                <AddLine
                    ref={ref}
                    t={t}
                    placeholder={t('calendar.day.placeholder', { day: dayShort })}
                    onAdd={onAdd}
                    readLine={readLine}
                />

                {(milestones.length > 0 || classes.length > 0) && (
                    <ul className="zenith-tcal__sheet-list zenith-tcal__sheet-fixed">
                        {milestones.map((m) => (
                            <li key={m.title} className="zenith-tcal__srow is-milestone">
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tcal__srow-title"
                                    onClick={m.open}
                                >
                                    <span className="zenith-tcal__milestone" aria-hidden="true">
                                        ◆
                                    </span>
                                    <span className="zenith-tcal__srow-words">
                                        {t('calendar.milestone', { project: m.title })}
                                    </span>
                                </button>
                            </li>
                        ))}
                        {classes.map((c) => (
                            <li key={c.key} className="zenith-tcal__srow is-class">
                                <span className="zenith-tcal__srow-time">
                                    {formatMinutes(c.start)}–{formatMinutes(c.end)}
                                </span>
                                <span className="zenith-tcal__srow-words">
                                    {c.subject}
                                    {c.room && (
                                        <span className="zenith-tcal__srow-room"> · {c.room}</span>
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}

                {onWindow && windows.length > 0 && (
                    <p className="zenith-tcal__windows">
                        <span className="zenith-tcal__windows-label">{t('calendar.windows')}</span>
                        {windows.slice(0, WINDOWS_SHOWN).map((w) => (
                            <button
                                key={w.start}
                                type="button"
                                className="zenith-btn zenith-btn--word zenith-tcal__window"
                                title={t('calendar.windows.desc')}
                                onClick={() => onWindow(w)}
                            >
                                {formatMinutes(w.start)}–{formatMinutes(w.end)}
                            </button>
                        ))}
                    </p>
                )}

                <div className="zenith-tcal__sheet-body">
                    {running.length > 0 && (
                        <section className="zenith-tcal__sheet-part">
                            <h3 className="zenith-tcal__sheet-label">
                                {t('calendar.day.running')}
                            </h3>
                            <ul className="zenith-tcal__sheet-list">
                                {running.map((span) => (
                                    <li
                                        key={span.key}
                                        className="zenith-tcal__srow is-span"
                                        style={{ ['--tcal-kind' as string]: spanColor(span.task) }}
                                    >
                                        <span
                                            className="zenith-tcal__srow-bar"
                                            aria-hidden="true"
                                        />
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tcal__srow-title"
                                            onClick={(e) => onOpenSpan(span, e)}
                                            title={span.task.title}
                                        >
                                            <span className="zenith-tcal__srow-words">
                                                {plainTitle(span.task.title)}
                                            </span>
                                        </button>
                                        <span className="zenith-tcal__srow-meta">
                                            {span.to === date
                                                ? t('calendar.kind.due')
                                                : t('calendar.day.until', {
                                                      day: short.format(isoToDate(span.to)),
                                                  })}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <section className="zenith-tcal__sheet-part">
                        {rows.length === 0 ? (
                            <p className="zenith-tcal__sheet-empty">{t('calendar.day.empty')}</p>
                        ) : (
                            <ul className="zenith-tcal__sheet-list">
                                {rows.map((entry) => (
                                    <EntryRow
                                        key={entry.key}
                                        t={t}
                                        entry={entry}
                                        dim={focus !== null && entry.kind !== focus}
                                        onOpen={onOpenEntry}
                                        onStatus={onStatus}
                                        onMenu={onMenu}
                                        onCarry={onCarry}
                                    />
                                ))}
                            </ul>
                        )}
                    </section>

                    {bring.length > 0 && (
                        <section className="zenith-tcal__sheet-part is-overdue">
                            <div className="zenith-tcal__sheet-labelrow">
                                <h3 className="zenith-tcal__sheet-label">
                                    {t('calendar.kind.overdue')}
                                    <span className="zenith-tcal__sheet-count">{bring.length}</span>
                                </h3>
                                {bring.length > 1 && (
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--link"
                                        onClick={() => onBring(bring)}
                                    >
                                        {t('calendar.overdue.bringAll', { day: dayShort })}
                                    </button>
                                )}
                            </div>
                            <ul className="zenith-tcal__sheet-list">
                                {bring.map((entry) => (
                                    <EntryRow
                                        key={entry.key}
                                        t={t}
                                        entry={entry}
                                        dim={false}
                                        onOpen={onOpenEntry}
                                        onStatus={onStatus}
                                        onMenu={onMenu}
                                        onCarry={onCarry}
                                        bring={{
                                            label: t('calendar.overdue.bring', { day: dayShort }),
                                            run: () => onBring([entry]),
                                        }}
                                    />
                                ))}
                            </ul>
                        </section>
                    )}

                    {waiting.length > 0 && (
                        <section className="zenith-tcal__sheet-part is-undated">
                            <div className="zenith-tcal__sheet-labelrow">
                                <h3 className="zenith-tcal__sheet-label">
                                    {t('calendar.undated')}
                                    <span className="zenith-tcal__sheet-count">
                                        {waiting.length}
                                    </span>
                                </h3>
                                {waiting.length > UNDATED_SHOWN && (
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--link"
                                        onClick={() => setAllUndated((v) => !v)}
                                    >
                                        {allUndated
                                            ? t('calendar.undated.fewer')
                                            : t('calendar.undated.all', { count: waiting.length })}
                                    </button>
                                )}
                            </div>
                            <ul className="zenith-tcal__sheet-list">
                                {shownUndated.map((entry) => (
                                    <EntryRow
                                        key={entry.key}
                                        t={t}
                                        entry={entry}
                                        dim={false}
                                        onOpen={onOpenEntry}
                                        onStatus={onStatus}
                                        onMenu={onMenu}
                                        onCarry={onCarry}
                                        bring={{
                                            label: t('calendar.overdue.bring', { day: dayShort }),
                                            run: () => onBring([entry]),
                                        }}
                                    />
                                ))}
                            </ul>
                        </section>
                    )}
                </div>
            </aside>
        );
    }
);

DaySheet.displayName = 'DaySheet';

/** One task on the sheet: its circle, its hour, its words, why it is here. */
export const EntryRow: FC<{
    t: Translator;
    entry: CalendarEntry;
    dim: boolean;
    onOpen: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    onStatus: (entry: CalendarEntry, status: TaskStatus) => void;
    onMenu?: EntryMenuOpener;
    onCarry?: (e: React.PointerEvent, entry: CalendarEntry) => void;
    bring?: { label: string; run: () => void };
}> = ({ t, entry, dim, onOpen, onStatus, onMenu, onCarry, bring }) => {
    const { task, kind } = entry;
    const rowRef = useRef<HTMLLIElement | null>(null);
    const closed = task.status === 'done' || task.status === 'cancelled';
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
    // The reason is said only when it is not the plain one — "due" is what a
    // task on a day usually means.
    const reason = kind !== 'due' && kind !== 'done' && kind !== 'overdue';
    return (
        <li
            ref={setRow}
            className={[
                'zenith-tcal__srow',
                'is-entry',
                `is-${kind}`,
                entryMarks(entry),
                dim ? 'is-dim' : '',
                (task.priority === 'high' || task.priority === 'urgent') && !finished(task)
                    ? `is-priority-${task.priority}`
                    : '',
                swipe.pulling ? `is-pulling-${swipe.pulling}` : '',
                swipe.armed ? 'is-armed' : '',
            ]
                .filter(Boolean)
                .join(' ')}
            data-task={task.id}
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
                <TaskStatusControl
                    status={task.status}
                    onChange={(s) => onStatus(entry, s)}
                    size={ICON.md}
                />
                {entry.startMinutes !== undefined && (
                    <span className="zenith-tcal__srow-time">
                        {formatMinutes(entry.startMinutes)}
                        {entry.endMinutes !== undefined && `–${formatMinutes(entry.endMinutes)}`}
                    </span>
                )}
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--flush zenith-tcal__srow-title"
                    onClick={(e) => {
                        if (swipe.swallowClick() || press.swallowClick()) return;
                        onOpen(entry, e);
                    }}
                    title={`${plainTitle(task.title)}\n${noteName(task.filePath)}`}
                >
                    <span className="zenith-tcal__srow-words">{plainTitle(task.title)}</span>
                    {task.goal && <span className="zenith-tcal__srow-goal">{task.goal}</span>}
                </button>
                {reason && (
                    <span className="zenith-tcal__srow-kind" title={t(kindKey(kind))}>
                        <KindIcon kind={kind} size={ICON.xs} />
                        <span className="zenith-tcal__srow-kindword">{t(kindKey(kind))}</span>
                    </span>
                )}
                {entry.overdueBy != null && entry.overdueBy > 0 && (
                    <span className="zenith-tcal__chip-flag">
                        {t('calendar.overdueBy', { days: entry.overdueBy })}
                    </span>
                )}
                {bring && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--fine zenith-tcal__srow-bring"
                        onClick={bring.run}
                        aria-label={bring.label}
                        title={bring.label}
                    >
                        <ArrowRight size={ICON.sm} />
                    </button>
                )}
            </div>
        </li>
    );
};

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
        placeholder: string;
        onAdd: (add: DayAdd) => Promise<boolean>;
        readLine?: (text: string) => string;
    }
>(({ t, placeholder, onAdd, readLine }, ref) => {
    const [text, setText] = useState('');
    const [literal, setLiteral] = useState(false);
    const [busy, setBusy] = useState(false);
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
        }
    };

    return (
        <div className="zenith-tcal__addline">
            <input
                ref={ref}
                className="zenith-tcal__addline-input"
                value={text}
                placeholder={placeholder}
                aria-label={placeholder}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                disabled={busy}
                onChange={(e) => {
                    setText(e.target.value);
                    if (!e.target.value) setLiteral(false);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void send(e.shiftKey || e.metaKey || e.ctrlKey);
                    } else if (e.key === 'Escape' && text) {
                        e.preventDefault();
                        e.stopPropagation();
                        setText('');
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
                className="zenith-btn zenith-btn--ghost zenith-btn--fine"
                aria-label={t('tasks.quick.more')}
                title={t('tasks.quick.more')}
                disabled={busy}
                onClick={() => void send(true)}
            >
                <SlidersHorizontal size={ICON.sm} />
            </button>
        </div>
    );
});

AddLine.displayName = 'AddLine';
