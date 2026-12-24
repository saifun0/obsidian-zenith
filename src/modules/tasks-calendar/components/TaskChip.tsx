import React, { type FC } from 'react';
import type { CalendarEntry } from '../services/calendarTasks';
import type { Translator } from '../../../core/i18n';
import { formatMinutes } from '../services/calendarTime';
import { KindIcon, kindKey } from './kindUi';
import { plainTitle } from '../../tasks/services/titleLinks';
import { entryMarks } from '../services/calendarGhosts';

/** The Tasks-plugin marker each kind comes from, for the tooltip. */
const KIND_MARKER: Record<string, string> = {
    overdue: '📅',
    due: '📅',
    recurrence: '🔁',
    start: '🛫',
    scheduled: '⏳',
    process: '🛫→📅',
    dailyNote: '📄',
    done: '✅',
    cancelled: '🚫',
};

/**
 * Closed: done or cancelled. A finished task's priority is no longer a reason
 * to hurry, and a past week of them drawn red reads as a week of alarms.
 */
export function finished(task: { status: string }): boolean {
    return task.status === 'done' || task.status === 'cancelled';
}

/** Note filename without the folder or the extension. */
export function noteName(path: string): string {
    return path.split('/').pop()?.replace(/\.md$/i, '') ?? path;
}

interface TaskChipProps {
    entry: CalendarEntry;
    t: Translator;
    /** Dimmed because the statistics popover is focusing another kind. */
    dim: boolean;
    /** Just closed: struck where it stands. */
    closing?: boolean;
    /** The click itself is passed on: with Ctrl or Cmd held it means the note. */
    onOpen: (entry: CalendarEntry, event?: React.MouseEvent) => void;
    /** Pressed to be dragged onto the hour grid — set only where that is possible. */
    onPointerDown?: (e: React.PointerEvent) => void;
    /** A click that ends a drag is not a request to open. */
    swallowClick?: () => boolean;
    /** The right-click: the task's menu. */
    onMenu?: (entry: CalendarEntry, at: MouseEvent) => void;
}

/** Kinds the chip draws a mark for: why it is here is not plain from the day. */
const MARKED = new Set(['start', 'scheduled', 'dailyNote']);

/**
 * One task on one day, as words: its hour in italics and its name. A band of
 * colour per task made a week of errands as loud as a week of deadlines; now
 * only what is late is red. Clicking opens the task's line in its note; that's the
 * whole interaction, because a chip in a month cell is too small a target to
 * hang a status control off without making mis-clicks the norm. The agenda has
 * the room and does offer one.
 */
export const TaskChip: FC<TaskChipProps> = ({
    entry,
    t,
    dim,
    closing,
    onOpen,
    onPointerDown,
    swallowClick,
    onMenu,
}) => {
    const { task, kind } = entry;
    const kindLabel = t(kindKey(kind));
    const marker = KIND_MARKER[kind] ?? '';

    return (
        <button
            className={[
                'zenith-tcal__chip',
                `is-${kind}`,
                entryMarks(entry),
                dim ? 'is-dim' : '',
                closing ? 'is-closing' : '',
                task.priority !== 'none' && !finished(task) ? `is-priority-${task.priority}` : '',
                onPointerDown ? 'is-placeable' : '',
            ]
                .filter(Boolean)
                .join(' ')}
            data-task={task.id}
            onPointerDown={onPointerDown}
            onContextMenu={
                onMenu
                    ? (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onMenu(entry, e.nativeEvent);
                      }
                    : undefined
            }
            onClick={(e) => {
                e.stopPropagation();
                if (swallowClick?.()) return;
                onOpen(entry, e);
            }}
            title={`${marker} ${kindLabel} · ${noteName(task.filePath)}\n${plainTitle(task.title)}`}
        >
            {entry.startMinutes !== undefined && (
                <span className="zenith-tcal__chip-time">
                    {formatMinutes(entry.startMinutes).replace(/^0/, '')}
                </span>
            )}
            {MARKED.has(kind) && (
                <span className="zenith-tcal__chip-icon">
                    <KindIcon kind={kind} />
                </span>
            )}
            <span className="zenith-tcal__chip-title">{plainTitle(task.title)}</span>
        </button>
    );
};
