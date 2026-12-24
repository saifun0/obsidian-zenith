import React, { useRef, useState, type FC, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Translator } from '../../../core/i18n';
import { ICON } from '../../../components/shared/iconSize';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { plainTitle } from '../../tasks/services/titleLinks';
import type { CalendarEntry, CalendarSpan, EntryKind } from '../services/calendarTasks';
import { readingOrder } from '../services/calendarWords';
import { spanColor } from '../services/spanColor';
import { EntryRow, MarkRow, rowNames, type EntryActions } from './EntryRow';

interface DayLooseProps extends EntryActions {
    t: Translator;
    date: string;
    today: string;
    entries: CalendarEntry[];
    running: CalendarSpan[];
    milestones: string[];
    focus: EntryKind | null;
    /** Tasks closed a moment ago, still in their places. */
    closing: ReadonlySet<string>;
    /** The week over the day, on a phone. */
    strip?: ReactNode;
    /** Folded until asked for: a phone's screen is for the hours. */
    startShut: boolean;
    onOpenSpan: (span: CalendarSpan, event?: React.MouseEvent) => void;
}

/** The part of a day that has no hour, over the hours: one line that opens into a list. */
export const DayLoose: FC<DayLooseProps> = ({
    t,
    date,
    today,
    entries,
    running,
    milestones,
    focus,
    closing,
    strip,
    startShut,
    onOpen,
    onOpenSpan,
    onStatus,
    onMenu,
}) => {
    const [open, setOpen] = useState(!startShut);
    const listRef = useRef<HTMLUListElement>(null);
    const { open: todo, done } = readingOrder(entries.filter((e) => e.startMinutes === undefined));
    const all = [...todo, ...done];
    const names = rowNames(all);
    useRowMotion(listRef, open ? all.map((e) => names.get(e)).join('\n') : '', { scene: date });
    const count = todo.length + running.length + milestones.length;

    return (
        <div className="zenith-tcal__loose">
            {strip}
            {count + done.length > 0 && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-tcal__loose-head"
                    aria-expanded={open}
                    onClick={() => setOpen((v) => !v)}
                >
                    <span>
                        {count > 0
                            ? t.plural('calendar.loose', count)
                            : t.plural('calendar.year.done', done.length)}
                    </span>
                    <ChevronDown size={ICON.sm} />
                </button>
            )}
            {open && (
                <ul className="zenith-tcal__sheet-list" ref={listRef}>
                    {milestones.map((project) => (
                        <MarkRow
                            key={`m:${project}`}
                            kind="milestone"
                            words={t('calendar.milestone', { project })}
                        />
                    ))}
                    {running.map((span) => (
                        <MarkRow
                            key={span.key}
                            kind="span"
                            color={spanColor(span.task)}
                            words={plainTitle(span.task.title)}
                            onOpen={(e) => onOpenSpan(span, e)}
                        />
                    ))}
                    {all.map((entry) => (
                        <EntryRow
                            key={names.get(entry)}
                            name={names.get(entry)}
                            part={todo.includes(entry) ? 'open' : 'done'}
                            t={t}
                            entry={entry}
                            today={today}
                            closing={closing.has(entry.task.id)}
                            dim={focus !== null && entry.kind !== focus}
                            onOpen={onOpen}
                            onStatus={onStatus}
                            onMenu={onMenu}
                        />
                    ))}
                </ul>
            )}
        </div>
    );
};
