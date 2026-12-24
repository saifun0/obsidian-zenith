import React, { useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { getTodayString } from '../../../core/dateUtils';
import type { SubTask } from '../../../store/taskSlice';
import {
    diffTaskFields,
    formatDuration,
    normalizeTimeOfDay,
    parseDuration,
    type TaskPatch,
} from '../services/taskFormat';
import type { TaskAttachment, TaskDetails } from '../services/taskDetails';
import { formatHours, quotaInputText, readQuotaInput } from '../services/taskHours';
import { subtaskWhen } from '../services/taskMargin';
import { isCoarsePointer } from '../../../components/ui/fields/pointer';
import { AttachmentField } from './AttachmentField';
import { DuePanel, QuotaPanel } from './propertyPanels';

interface StepEditorProps {
    sub: SubTask;
    /** The line it is on, so it is not offered to itself as an attachment. */
    lineKey: string;
    /** Drawn before the name: the checkbox. */
    lead: ReactNode;
    /** Writes the change to the note. `null` details are left as they are. */
    onSave: (patch: TaskPatch, details: (now: SubTask) => TaskDetails | undefined) => void;
    onClose: () => void;
    onAddChild: () => void;
    onDelete: () => void;
}

type Panel = 'due' | 'timer' | 'hours';

const draftOf = (sub: SubTask, locale: string, timerOn: boolean) => ({
    title: sub.title,
    dueDate: sub.dueDate ?? '',
    dueTime: sub.dueTime ?? '',
    dueEndTime: sub.dueEndTime ?? '',
    timer: sub.timerMinutes ? formatDuration(sub.timerMinutes) : '',
    text: quotaInputText(sub.target, locale),
    count: sub.target ? !!sub.target.count : !timerOn,
    weekly: sub.target?.weekly ?? true,
    note: sub.description ?? '',
    attachments: sub.attachments ?? ([] as TaskAttachment[]),
});
type Draft = ReturnType<typeof draftOf>;

/**
 * A subtask opened where it stands: its name is a field, and under it its note
 * and one line of what else it can have — a day, a timer, a file.
 *
 * It was a second window over the first, with a "Save" of its own under the
 * first one's "Save". Here there is nothing to press: what was changed is
 * written when the field is left, and when the row is closed.
 */
export const StepEditor: FC<StepEditorProps> = ({
    sub,
    lineKey,
    lead,
    onSave,
    onClose,
    onAddChild,
    onDelete,
}) => {
    const t = useTranslation();
    const attachmentsOn = useFeature('tasks.attachments');
    const timerOn = useFeature('tasks.timer');

    const [draft, setDraft] = useState<Draft>(() => draftOf(sub, t.locale, timerOn));
    const [panel, setPanel] = useState<Panel | null>(null);
    const [noteOpen, setNoteOpen] = useState(!!sub.description);
    const [filesOpen, setFilesOpen] = useState((sub.attachments?.length ?? 0) > 0);

    // What is in the fields, and what of it the note already has. Both are read
    // at the moment of writing, which can be the row being taken away.
    const latest = useRef(draft);
    const saved = useRef(draft);
    const save = useRef(onSave);
    save.current = onSave;

    const commit = () => {
        const now = latest.current;
        const was = saved.current;
        const title = now.title.trim() || was.title;
        const fields = (d: Draft) => ({
            title: d === now ? title : d.title,
            dueDate: d.dueDate || undefined,
            dueTime: normalizeTimeOfDay(d.dueTime),
            dueEndTime: d.dueTime ? normalizeTimeOfDay(d.dueEndTime) : undefined,
            timerMinutes: parseDuration(d.timer),
            target: readQuotaInput(d.text, d.count, d.weekly),
        });
        const patch = diffTaskFields(fields(was), fields(now));
        const noted = now.note.trim() !== was.note.trim();
        const filed = now.attachments !== was.attachments;
        if (Object.keys(patch).length === 0 && !noted && !filed) return;
        saved.current = { ...now, title };
        // Only what was touched here: a file linked from the row's menu
        // meanwhile is not written over with the list as it was opened.
        save.current(patch, (line) =>
            noted || filed
                ? {
                      description: noted ? now.note.trim() : (line.description ?? ''),
                      attachments: filed ? now.attachments : (line.attachments ?? []),
                  }
                : undefined
        );
    };
    // Opened to be changed, so the name is ready to be written over — but not on
    // a phone, where that raises the keyboard over what was opened. There the
    // editor itself takes the focus, for its Escape.
    const box = useRef<HTMLDivElement>(null);
    const nameRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        (isCoarsePointer() ? box : nameRef).current?.focus({ preventScroll: true });
    }, []);

    const commitRef = useRef(commit);
    commitRef.current = commit;
    useEffect(() => () => commitRef.current(), []);

    const edit = (patch: Partial<Draft>) => {
        latest.current = { ...latest.current, ...patch };
        setDraft(latest.current);
    };
    /** For what is picked rather than typed: there is no field to leave. */
    const pick = (patch: Partial<Draft>) => {
        edit(patch);
        commit();
    };

    const quota = readQuotaInput(draft.text, draft.count, draft.weekly);
    const due = subtaskWhen(
        {
            status: 'todo',
            dueDate: draft.dueDate || undefined,
            dueTime: draft.dueTime || undefined,
        },
        getTodayString(),
        t
    );
    const quotaText = quota
        ? quota.count
            ? t.plural(
                  draft.weekly ? 'tasks.editor.countChip.weekly' : 'tasks.editor.countChip.total',
                  quota.amount
              )
            : t(draft.weekly ? 'tasks.editor.hoursChip.weekly' : 'tasks.editor.hoursChip.total', {
                  hours: formatHours(quota.amount, t.locale),
              })
        : '';

    const word = (
        id: string,
        text: string,
        opts: { set?: boolean; open?: boolean; danger?: boolean; onClick: () => void }
    ) => (
        <button
            key={id}
            type="button"
            className={[
                'zenith-tsheet__prop',
                opts.set ? 'is-set' : 'is-unset',
                opts.open ? 'is-open' : '',
                opts.danger ? 'is-danger' : '',
            ]
                .filter(Boolean)
                .join(' ')}
            aria-expanded={opts.open}
            onClick={opts.onClick}
        >
            {opts.set ? text : `+ ${text}`}
        </button>
    );
    const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));

    return (
        <div
            ref={box}
            className="zenith-step__open"
            tabIndex={-1}
            onBlur={commit}
            onKeyDown={(e) => {
                if (e.key !== 'Escape' || e.defaultPrevented) return;
                // The row's own Escape: it closes, and the window stays.
                e.preventDefault();
                e.stopPropagation();
                onClose();
            }}
        >
            <div className="zenith-step__line">
                {lead}
                <input
                    ref={nameRef}
                    className="zenith-step__rename"
                    value={draft.title}
                    aria-label={t('tasks.subtasks.rename', { name: sub.title })}
                    enterKeyHint="done"
                    onChange={(e) => edit({ title: e.target.value })}
                    onKeyDown={(e) => {
                        if (
                            e.key === 'Enter' &&
                            !e.nativeEvent.isComposing &&
                            !e.ctrlKey &&
                            !e.metaKey
                        ) {
                            e.preventDefault();
                            onClose();
                        } else if (e.key === 'Escape') {
                            // A name half changed is put back, not kept.
                            edit({ title: saved.current.title });
                        }
                    }}
                />
            </div>

            <div className="zenith-step__more">
                {noteOpen && (
                    <textarea
                        className="zenith-step__notefield"
                        placeholder={t('tasks.editor.notesPlaceholder')}
                        aria-label={t('tasks.editor.notes')}
                        rows={1}
                        autoFocus={!sub.description}
                        value={draft.note}
                        onChange={(e) => edit({ note: e.target.value })}
                    />
                )}

                <div
                    className="zenith-tsheet__props zenith-step__props"
                    role="group"
                    aria-label={t('tasks.editor.properties')}
                >
                    {word('due', due.text || t('tasks.editor.add.due'), {
                        set: !!due.text,
                        open: panel === 'due',
                        danger: due.tone === 'overdue',
                        onClick: () => toggle('due'),
                    })}
                    {timerOn &&
                        word(
                            'timer',
                            draft.timer.trim()
                                ? `⏲ ${draft.timer.trim()}`
                                : t('tasks.editor.add.timer'),
                            {
                                set: !!draft.timer.trim(),
                                open: panel === 'timer',
                                onClick: () => toggle('timer'),
                            }
                        )}
                    {word('hours', quotaText || t('tasks.editor.add.hours'), {
                        set: !!quota,
                        open: panel === 'hours',
                        onClick: () => toggle('hours'),
                    })}
                    {!noteOpen &&
                        word('note', t('tasks.editor.add.note'), {
                            onClick: () => setNoteOpen(true),
                        })}
                    {attachmentsOn &&
                        !filesOpen &&
                        word('file', t('tasks.editor.add.file'), {
                            onClick: () => setFilesOpen(true),
                        })}
                    {word('sub', t('tasks.editor.add.subtask'), { onClick: onAddChild })}
                    <button
                        type="button"
                        className="zenith-tsheet__prop is-unset zenith-step__delete"
                        onClick={onDelete}
                    >
                        {t('common.delete')}
                    </button>
                </div>

                {panel && (
                    <div className="zenith-tsheet__panel" key={panel}>
                        {panel === 'due' && <DuePanel value={draft} onChange={pick} />}
                        {panel === 'timer' && (
                            <input
                                className="zenith-input zenith-tsheet__field"
                                placeholder={t('tasks.editor.timerPlaceholder')}
                                aria-label={t('tasks.editor.timer')}
                                value={draft.timer}
                                autoFocus
                                onChange={(e) => edit({ timer: e.target.value })}
                            />
                        )}
                        {panel === 'hours' && (
                            <QuotaPanel value={draft} onChange={edit} timerOn={timerOn} />
                        )}
                    </div>
                )}

                {attachmentsOn && filesOpen && (
                    <AttachmentField
                        value={draft.attachments}
                        onChange={(attachments) => pick({ attachments })}
                        excludeKey={lineKey}
                    />
                )}
            </div>
        </div>
    );
};
