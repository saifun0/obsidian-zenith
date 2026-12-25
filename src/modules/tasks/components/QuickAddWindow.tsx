import React, { useMemo, useRef, useState, type FC } from 'react';
import { Notice, Platform } from 'obsidian';
import {
    AlignLeft,
    CalendarDays,
    Check,
    Clock,
    Flag,
    Folder,
    Hash,
    Repeat,
    Timer,
    X,
    type LucideIcon,
} from 'lucide-react';
import type { Priority } from '../../../core/constants';
import { intlLocale, translateNow, useTranslation, type Translator } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { openDialog } from '../../../core/openDialog';
import { useFeature } from '../../../core/useFeature';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { Modal } from '../../../components/shared/Modal';
import { KeyHint } from '../../../components/shared/KeyHint';
import type ZenithPlugin from '../../../main';
import { withProjectLink } from '../../projects/services/projectLink';
import { addDays } from '../services/taskBuckets';
import { PRIORITY_EMOJI, formatDuration, normalizeTimeOfDay } from '../services/taskFormat';
import {
    quickParse,
    type QuickParse,
    type QuickPiece,
    type QuickPieceKind,
} from '../services/quickParse';
import { resolveTaskTarget } from '../services/taskTarget';
import { TaskWriter } from '../services/taskWriter';
import { Choice, DuePanel, type DueValue } from './propertyPanels';
import { TaskEditorModal } from './TaskEditorModal';
import type { TaskDraft } from './TaskQuickLine';

import { ICON } from '../../../components/shared/iconSize';
const PRIORITY_KEY: Record<Priority, string> = {
    none: 'priority.none',
    low: 'priority.low',
    medium: 'priority.medium',
    high: 'priority.high',
    urgent: 'priority.urgent',
};

/** Tag suggestions shown at once — more would push the window off a phone screen. */
const MAX_TAG_SUGGESTIONS = 6;

/** Refusals whose words are still in the title; the rest are forgotten, so retyped words are read again. */
export function stillTyped(ignored: ReadonlySet<string>, title: string): ReadonlySet<string> {
    const text = title.toLowerCase().replace(/\s+/g, ' ');
    const kept = [...ignored].filter((key) => text.includes(key.slice(key.indexOf(':') + 1)));
    return kept.length === ignored.size ? ignored : new Set(kept);
}

/** What a chip says: the value understood, not the words typed — those are in the field. */
export function chipText(
    piece: QuickPiece,
    parsed: QuickParse,
    date: string,
    t: Translator
): string {
    switch (piece.kind) {
        case 'date':
            return new Date(`${date}T00:00:00`).toLocaleDateString(intlLocale(t.locale), {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
            });
        case 'time': {
            const range = parsed.dueEndTime
                ? `${parsed.dueTime}–${parsed.dueEndTime}`
                : (parsed.dueTime ?? '');
            return `${range}${parsed.impliedDate && date === getTodayString() ? ` · ${t('tasks.quickAdd.today')}` : ''}`;
        }
        case 'priority':
            return t(PRIORITY_KEY[parsed.priority ?? 'medium']);
        case 'recurrence':
            // In the user's own words: "каждые 3 дня" reads better than any
            // translation of `every 3 days` would.
            return piece.text;
        case 'duration':
            return formatDuration(parsed.durationMinutes ?? 0);
    }
}

/** The same with its mark, as the task's own line will have it. */
export function chipLabel(
    piece: QuickPiece,
    parsed: QuickParse,
    date: string,
    t: Translator
): string {
    const mark = {
        date: '📅',
        time: '⏰',
        priority: PRIORITY_EMOJI[parsed.priority ?? 'medium'],
        recurrence: '🔁',
        duration: '⏲',
    }[piece.kind];
    return `${mark} ${chipText(piece, parsed, date, t)}`;
}

const PIECE_ICON: Record<QuickPieceKind, LucideIcon> = {
    date: CalendarDays,
    time: Clock,
    priority: Flag,
    recurrence: Repeat,
    duration: Timer,
};

const NO_DUE: DueValue = { dueDate: '', dueTime: '', dueEndTime: '' };

/** The tags written in the phrase. They stay in it: they are the task's own syntax. */
const tagsIn = (text: string) => [
    ...new Set(Array.from(text.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu), (m) => m[1])),
];

type Panel = 'due' | 'project' | 'note';

/**
 * A task from anywhere, in one line.
 *
 * The line is the window: what it understood stands under it as chips, and a
 * chip taken away puts its words back. Beside them wait the three things a
 * phrase cannot say — a day picked by hand, a project, a note — each a chip
 * that opens its own question. Enter writes the task; Shift+Enter goes on with
 * it in the full window.
 */
export const QuickAddWindow: FC<{ onClose: () => void; onSubmitted?: () => void }> = ({
    onClose,
    onSubmitted,
}) => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const natural = useFeature('tasks.naturalInput');
    const projectsOn = useFeature('projects.taskLinks');
    const settings = useZenithStore((s) => s.settings);
    const allTasks = useZenithStore((s) => s.tasks);
    const projects = useZenithStore((s) => s.projects);
    const [text, setText] = useState('');
    const [ignored, setIgnored] = useState<ReadonlySet<string>>(() => new Set());
    const [due, setDue] = useState<DueValue>(NO_DUE);
    const [projectPath, setProjectPath] = useState('');
    const [note, setNote] = useState('');
    const [panel, setPanel] = useState<Panel | null>(null);
    const [busy, setBusy] = useState(false);
    const lineRef = useRef<HTMLInputElement>(null);

    const today = getTodayString();
    const parsed = useMemo(
        () =>
            natural && text.trim()
                ? quickParse(text, today, ignored, settings.journalWeekStart)
                : null,
        [natural, text, today, ignored, settings.journalWeekStart]
    );
    const tags = tagsIn(text);

    // A date the phrase said wins over the one picked; a date it only implied
    // (an hour with no day) gives way to it.
    const dueDate =
        (parsed?.impliedDate ? due.dueDate || parsed.dueDate : (parsed?.dueDate ?? due.dueDate)) ??
        '';
    const dueTime = parsed?.dueTime ?? due.dueTime;
    const dueEndTime = parsed?.dueTime ? (parsed.dueEndTime ?? '') : due.dueEndTime;
    const said = parsed?.pieces.some((p) => p.kind === 'date') ?? false;

    const draft: TaskDraft = {
        title: (parsed ? parsed.title : text).trim(),
        dueDate: dueDate || undefined,
        // An hour means nothing without its day.
        dueTime: dueDate ? normalizeTimeOfDay(dueTime) : undefined,
        dueEndTime: dueDate && dueTime ? normalizeTimeOfDay(dueEndTime) : undefined,
        priority: parsed?.priority,
        recurrence: parsed?.recurrence,
        timerMinutes: parsed?.dueEndTime ? undefined : parsed?.durationMinutes,
        notes: note.trim() || undefined,
        projectPath: projectPath || undefined,
    };

    const project = projects.find((p) => p.filePath === projectPath);
    const projectOptions = useMemo(
        () =>
            projects
                .filter((p) => p.status !== 'archived')
                .sort((a, b) => a.title.localeCompare(b.title)),
        [projects]
    );

    // `#par` being typed at the end of the line → the tags in use that start so.
    const tagPrefix = /(?:^|\s)#([\p{L}\p{N}_/-]*)$/u.exec(text)?.[1];
    const tagSuggestions = useMemo(() => {
        if (tagPrefix === undefined) return [];
        const counts = new Map<string, number>();
        for (const task of allTasks) {
            for (const tag of task.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
        }
        const prefix = tagPrefix.toLowerCase();
        return [...counts.entries()]
            .filter(([tag]) => tag.toLowerCase().startsWith(prefix) && tag.toLowerCase() !== prefix)
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, MAX_TAG_SUGGESTIONS)
            .map(([tag]) => tag);
    }, [allTasks, tagPrefix]);

    const completeTag = (tag: string) => {
        setText((prev) => `${prev.replace(/#[\p{L}\p{N}_/-]*$/u, `#${tag}`)} `);
        lineRef.current?.focus();
    };

    /** A day picked by hand: whatever day the phrase said is words again. */
    const pickDue = (next: Partial<DueValue>) => {
        const kinds: QuickPieceKind[] = [];
        if (next.dueDate !== undefined) kinds.push('date');
        if (next.dueTime !== undefined) kinds.push('time');
        const gone = parsed?.pieces.filter((p) => kinds.includes(p.kind)) ?? [];
        if (gone.length > 0) setIgnored((prev) => new Set([...prev, ...gone.map((p) => p.key)]));
        setDue((prev) => ({ ...prev, ...next }));
    };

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
                    dueTime: draft.dueTime,
                    dueEndTime: draft.dueEndTime,
                    recurrence: draft.recurrence,
                    timerMinutes: draft.timerMinutes,
                    tags: [],
                },
                target,
                { description: draft.notes ?? '', attachments: withProjectLink([], project) }
            );
            new Notice(translateNow('notice.taskAdded'));
            onSubmitted?.();
            onClose();
        } catch (err) {
            console.error('Zenith: Failed to quick-add task:', err);
            new Notice(translateNow('notice.taskAddFailed'));
            setBusy(false);
        }
    };

    /** The same task, in the full window. */
    const expand = () => {
        onClose();
        openDialog(plugin, (close) => (
            <TaskEditorModal initial={draft} onClose={close} onSaved={onSubmitted} />
        ));
    };

    const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
    const chip = (id: Panel, Icon: LucideIcon, words: string, set: boolean) => (
        <button
            type="button"
            className={`zenith-chip ${set ? (id === 'due' ? 'is-accent' : '') : 'is-unset'} ${panel === id ? 'is-open' : ''}`}
            aria-expanded={panel === id}
            onClick={() => toggle(id)}
        >
            <Icon size={ICON.sm} aria-hidden="true" />
            <span className="zenith-chip__text">{words}</span>
        </button>
    );

    const handText = due.dueDate
        ? [
              new Date(`${due.dueDate}T00:00:00`).toLocaleDateString(intlLocale(t.locale), {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
              }),
              dueTime,
          ]
              .filter(Boolean)
              .join(', ')
        : '';

    return (
        <Modal
            title={t('tasks.editor.newTask')}
            header={
                <div className="zenith-tsheet__bar">
                    <h2 className="zenith-tsheet__bartitle">{t('tasks.editor.newTask')}</h2>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--cta zenith-btn--icon zenith-tsheet__check"
                        onClick={() => void submit()}
                        disabled={!draft.title || busy}
                        aria-label={t('tasks.quickAdd.write')}
                    >
                        <Check size={ICON.lg} />
                    </button>
                </div>
            }
            onClose={onClose}
            size="md"
            className="zenith-ttask-dialog zenith-tsheet-dialog zenith-quickadd"
            footer={
                <>
                    <span className="zenith-keyhints">
                        <KeyHint keys="Enter">{t('tasks.quickAdd.key.write')}</KeyHint>
                        <KeyHint keys="Shift Enter">{t('tasks.quickAdd.key.more')}</KeyHint>
                    </span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--cta"
                        onClick={() => void submit()}
                        disabled={!draft.title || busy}
                    >
                        {t('tasks.quickAdd.write')}
                    </button>
                </>
            }
        >
            <input
                ref={lineRef}
                className="zenith-quickadd__line"
                value={text}
                placeholder={t(
                    natural
                        ? 'tasks.quickAdd.placeholderNatural'
                        : 'tasks.editor.descriptionPlaceholder'
                )}
                aria-label={t('tasks.quick.label')}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                autoFocus
                onChange={(e) => {
                    setText(e.target.value);
                    setIgnored((prev) => stillTyped(prev, e.target.value));
                }}
                onKeyDown={(e) => {
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    if (e.shiftKey) expand();
                    else void submit();
                }}
            />

            <div className="zenith-tsheet__chips">
                {parsed?.pieces.map((piece) => {
                    const Icon = PIECE_ICON[piece.kind];
                    const back = t('tasks.quickAdd.keepWords', { text: piece.text });
                    return (
                        <button
                            key={piece.key}
                            type="button"
                            className="zenith-chip is-accent"
                            aria-label={back}
                            title={back}
                            // The line keeps the cursor, and a phone its keyboard.
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setIgnored((prev) => new Set(prev).add(piece.key))}
                        >
                            <Icon size={ICON.sm} aria-hidden="true" />
                            <span className="zenith-chip__text">
                                {chipText(piece, parsed, dueDate || today, t)}
                            </span>
                            <X size={ICON.xs} aria-hidden="true" />
                        </button>
                    );
                })}
                {tags.map((tag) => (
                    <span key={tag} className="zenith-chip">
                        <Hash size={ICON.sm} aria-hidden="true" />
                        <span className="zenith-chip__text">{tag}</span>
                    </span>
                ))}
                {!said &&
                    chip('due', CalendarDays, handText || t('tasks.editor.add.due'), !!handText)}
                {projectsOn &&
                    projectOptions.length > 0 &&
                    chip(
                        'project',
                        Folder,
                        project?.title ?? t('tasks.editor.add.project'),
                        !!project
                    )}
                {chip('note', AlignLeft, t('tasks.quickAdd.note'), !!note.trim())}
                {tagSuggestions.map((tag) => (
                    <button
                        key={tag}
                        type="button"
                        className="zenith-tsheet__suggest-item"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => completeTag(tag)}
                    >
                        #{tag}
                    </button>
                ))}
            </div>

            {/* A phone types a day slowly and taps one quickly. */}
            {Platform.isPhone && !said && !due.dueDate && panel !== 'due' && (
                <div className="zenith-quickadd__days">
                    {[today, addDays(today, 1)].map((day, i) => (
                        <button
                            key={day}
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pickDue({ dueDate: day })}
                        >
                            {t(i === 0 ? 'date.today' : 'date.tomorrow')}
                        </button>
                    ))}
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline"
                        onClick={() => setPanel('due')}
                    >
                        {t('tasks.quickAdd.pickDay')}
                    </button>
                </div>
            )}

            {panel === 'due' && !said && (
                <div className="zenith-tsheet__panel">
                    <DuePanel
                        value={{ dueDate: due.dueDate, dueTime, dueEndTime }}
                        timeNeedsDay
                        onChange={pickDue}
                    />
                </div>
            )}
            {panel === 'project' && (
                <div className="zenith-tsheet__panel">
                    <div className="zenith-tsheet__choices">
                        <Choice active={!projectPath} onPick={() => setProjectPath('')}>
                            {t('tasks.editor.project.none')}
                        </Choice>
                        {projectOptions.map((p) => (
                            <Choice
                                key={p.filePath}
                                active={p.filePath === projectPath}
                                onPick={() => {
                                    setProjectPath(p.filePath);
                                    setPanel(null);
                                }}
                            >
                                {p.title}
                            </Choice>
                        ))}
                    </div>
                </div>
            )}
            {panel === 'note' && (
                <textarea
                    className="zenith-tsheet__note"
                    placeholder={t('tasks.editor.notesPlaceholder')}
                    aria-label={t('tasks.editor.notes')}
                    rows={2}
                    autoFocus
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                />
            )}
        </Modal>
    );
};

/** Quick capture, from a command, a button or the phone's "+". */
export function openQuickAdd(plugin: ZenithPlugin, onSubmitted?: () => void): void {
    openDialog(plugin, (close) => <QuickAddWindow onClose={close} onSubmitted={onSubmitted} />);
}
