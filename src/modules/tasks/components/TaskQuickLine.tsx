import React, { forwardRef, useMemo, useState } from 'react';
import { Notice, Platform } from 'obsidian';
import {
    CalendarDays,
    Clock,
    Flag,
    Hash,
    Repeat,
    SlidersHorizontal,
    Timer,
    X,
    type LucideIcon,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { getTodayString } from '../../../core/dateUtils';
import type { Task } from '../../../store/taskSlice';
import { TaskWriter } from '../services/taskWriter';
import { resolveTaskTarget } from '../services/taskTarget';
import { quickParse, type QuickParse, type QuickPieceKind } from '../services/quickParse';
import { StatusBox } from './taskStatusUi';
import { chipText, stillTyped } from './QuickAddWindow';

import { ICON } from '../../../components/shared/iconSize';
/** What the line hands the full editor when asked for more than a line. */
export interface TaskDraft {
    title: string;
    dueDate?: string;
    dueTime?: string;
    dueEndTime?: string;
    priority?: Task['priority'];
    recurrence?: string;
    /** An estimate with no hour to end: written as `⏲`. */
    timerMinutes?: number;
    notes?: string;
    projectPath?: string;
}

export function draftOf(text: string, parsed: QuickParse | null): TaskDraft {
    if (!parsed) return { title: text.trim() };
    return {
        title: parsed.title.trim(),
        dueDate: parsed.dueDate,
        dueTime: parsed.dueTime,
        dueEndTime: parsed.dueEndTime,
        priority: parsed.priority,
        recurrence: parsed.recurrence,
        timerMinutes: parsed.dueEndTime ? undefined : parsed.durationMinutes,
    };
}

const PIECE_ICON: Record<QuickPieceKind, LucideIcon> = {
    date: CalendarDays,
    time: Clock,
    priority: Flag,
    recurrence: Repeat,
    duration: Timer,
};

/** The tags written in the phrase. They stay in it: they are the task's own syntax. */
const tagsIn = (text: string) => [
    ...new Set(Array.from(text.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu), (m) => m[1])),
];

interface TaskQuickLineProps {
    /** Shift+Enter: the line so far, in the full editor. */
    onExpand: (draft: TaskDraft) => void;
}

/**
 * A task is written the way it is in a paper planner: on the next empty line.
 *
 * The line sits at the top of the list in the list's own grid and reads the
 * phrase as it is typed: what it understood — the day, the hour, a repeat —
 * stands under it as chips, before the task exists. Tapping a chip takes that
 * one reading back, for the day the words meant something else. Enter writes
 * it and leaves the line ready for the next; Shift+Enter opens the full editor
 * with what has been typed.
 *
 * A phone has no Shift+Enter, and there the only way to a task's finer points
 * was to write the task first and open it afterwards. So the line ends in a
 * button that does what the chord does — drawn where the chord's hint is not,
 * on a touch screen and on a narrow page (see tasks.css). It is there on an
 * empty line too: the editor is as good a place to start a task as the line.
 */
export const TaskQuickLine = forwardRef<HTMLInputElement, TaskQuickLineProps>(
    ({ onExpand }, ref) => {
        const { app, plugin } = useApp();
        const t = useTranslation();
        const settings = useZenithStore((s) => s.settings);
        const natural = useFeature('tasks.naturalInput');
        const [text, setText] = useState('');
        const [ignored, setIgnored] = useState<ReadonlySet<string>>(() => new Set());
        const [busy, setBusy] = useState(false);

        const today = getTodayString();
        const parsed = useMemo(
            () =>
                natural && text.trim()
                    ? quickParse(text, today, ignored, settings.journalWeekStart)
                    : null,
            [natural, ignored, text, today, settings.journalWeekStart]
        );
        const draft = draftOf(text, parsed);
        const tags = tagsIn(text);
        const clear = () => {
            setText('');
            setIgnored(new Set());
        };
        const urgent = draft.priority === 'urgent';

        const submit = async () => {
            if (busy || !draft.title) return;
            setBusy(true);
            try {
                const target = await resolveTaskTarget(app, settings);
                await new TaskWriter(app).addTask(
                    settings.tasksFolderPath,
                    {
                        title: draft.title,
                        priority: draft.priority ?? 'none',
                        dueDate: draft.dueDate,
                        dueTime: draft.dueDate ? draft.dueTime : undefined,
                        dueEndTime: draft.dueDate ? draft.dueEndTime : undefined,
                        recurrence: draft.recurrence,
                        timerMinutes: draft.timerMinutes,
                        tags: [],
                    },
                    target
                );
                clear();
                void plugin.dataService.reloadTasks();
            } catch (err) {
                console.error('Zenith: failed to add task:', err);
                new Notice(t('notice.taskAddFailed'));
            } finally {
                setBusy(false);
            }
        };

        /** The line so far, in the full editor — and the line left clean. */
        const expand = () => {
            onExpand(draft);
            clear();
        };

        return (
            <div className={`zenith-trow zenith-tquick ${text ? 'is-typing' : ''}`}>
                <div className="zenith-trow__sheet">
                    <div className="zenith-trow__line">
                        <span className="zenith-trow__margin" />
                        <span className="zenith-trow__mark">{urgent && '!'}</span>
                        <span className="zenith-tquick__circle" aria-hidden="true">
                            <StatusBox status="todo" />
                        </span>
                        <input
                            ref={ref}
                            className={`zenith-tquick__input is-p-${draft.priority ?? 'none'}`}
                            value={text}
                            placeholder={t(
                                natural && !Platform.isPhone
                                    ? 'tasks.quick.example'
                                    : 'tasks.quick.placeholder'
                            )}
                            aria-label={t('tasks.quick.label')}
                            autoComplete="off"
                            spellCheck={false}
                            enterKeyHint="done"
                            disabled={busy}
                            onChange={(e) => {
                                setText(e.target.value);
                                setIgnored((prev) => stillTyped(prev, e.target.value));
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    if (e.shiftKey || e.metaKey || e.ctrlKey) {
                                        expand();
                                    } else {
                                        void submit();
                                    }
                                } else if (e.key === 'Escape' && text) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    clear();
                                }
                            }}
                        />
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-trow__action zenith-tquick__more"
                            aria-label={t('tasks.quick.more')}
                            title={t('tasks.quick.more')}
                            disabled={busy}
                            onClick={expand}
                        >
                            <SlidersHorizontal size={ICON.md} />
                        </button>
                    </div>
                    {text.trim() && (
                        <div className="zenith-tquick__read">
                            {parsed?.pieces.map((piece) => {
                                const Icon = PIECE_ICON[piece.kind];
                                const back = t('tasks.quickAdd.keepWords', { text: piece.text });
                                return (
                                    <button
                                        key={piece.key}
                                        type="button"
                                        className="zenith-chip is-sm is-accent"
                                        aria-label={back}
                                        title={back}
                                        // The line keeps the cursor, and a phone its keyboard.
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() =>
                                            setIgnored((prev) => new Set(prev).add(piece.key))
                                        }
                                    >
                                        <Icon size={ICON.xs} aria-hidden="true" />
                                        {chipText(piece, parsed, parsed.dueDate ?? today, t)}
                                        <X size={ICON.xs} aria-hidden="true" />
                                    </button>
                                );
                            })}
                            {tags.map((tag) => (
                                <span key={tag} className="zenith-chip is-sm is-quiet">
                                    <Hash size={ICON.xs} aria-hidden="true" />
                                    {tag}
                                </span>
                            ))}
                            <span className="zenith-tquick__hint" aria-hidden="true">
                                {t('tasks.quick.hint')}
                            </span>
                        </div>
                    )}
                </div>
            </div>
        );
    }
);

TaskQuickLine.displayName = 'TaskQuickLine';
