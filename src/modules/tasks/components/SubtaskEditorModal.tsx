import React, { useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import type { SubTask } from '../../../store/taskSlice';
import { TaskWriter } from '../services/taskWriter';
import { useFeature } from '../../../core/useFeature';
import {
    diffTaskFields,
    formatDuration,
    normalizeTimeOfDay,
    parseDuration,
} from '../services/taskFormat';
import type { TaskAttachment, TaskDetails } from '../services/taskDetails';
import { AttachmentField } from './AttachmentField';
import { Modal } from '../../../components/shared/Modal';
import { DateField, Dropdown, TimeField } from '../../../components/ui/fields';
import { quotaInputText, readQuotaInput } from '../services/taskHours';

/**
 * The same four extras a task has, on a subtask.
 *
 * A separate modal from the task editor rather than a shared one, because a
 * subtask genuinely has less: no status dropdown (its checkbox is right there),
 * no priority, no tags, no recurrence, and no subtasks of its own to seed. What
 * it does have is a title, an hour, a countdown, notes and attachments — and
 * those are written by exactly the same writer, into exactly the same shapes.
 *
 * A day of its own, too: a step of a goal has one more often than not, and
 * the list brings such a step out on its day. Without one, its hour is a time
 * within the day the task already carries. And the hours it asks for, as a
 * task's can — twenty a week for a goal's "learn the language".
 */

interface SubtaskEditorModalProps {
    filePath: string;
    subtask: SubTask;
    onClose: () => void;
    onSaved?: () => void | Promise<void>;
}

export const SubtaskEditorModal: FC<SubtaskEditorModalProps> = ({
    filePath,
    subtask,
    onClose,
    onSaved,
}) => {
    const t = useTranslation();
    const { app } = useApp();

    const [title, setTitle] = useState(subtask.title);
    const [dueDate, setDueDate] = useState(subtask.dueDate ?? '');
    const [dueTime, setDueTime] = useState(subtask.dueTime ?? '');
    const [dueEndTime, setDueEndTime] = useState(subtask.dueEndTime ?? '');
    const [timerText, setTimerText] = useState(
        subtask.timerMinutes ? formatDuration(subtask.timerMinutes) : ''
    );
    const [hoursText, setHoursText] = useState(quotaInputText(subtask.target, t.locale));
    const [hoursWeekly, setHoursWeekly] = useState(subtask.target?.weekly ?? true);
    const [notes, setNotes] = useState(subtask.description ?? '');
    const [attachments, setAttachments] = useState<TaskAttachment[]>(subtask.attachments ?? []);
    const [submitting, setSubmitting] = useState(false);
    const attachmentsOn = useFeature('tasks.attachments');
    const timerOn = useFeature('tasks.timer');
    // Times are all there is while the timer is off: hours are the timer's.
    // A target already set keeps its kind — see `TaskEditorModal`.
    const [quotaCount, setQuotaCount] = useState(
        subtask.target ? !!subtask.target.count : !timerOn
    );

    const submit = async () => {
        const trimmed = title.trim();
        if (!trimmed || submitting) {
            if (!trimmed) new Notice(t('tasks.error.titleRequired'));
            return;
        }

        setSubmitting(true);
        try {
            const writer = new TaskWriter(app);
            const details: TaskDetails = { description: notes.trim(), attachments };
            // Only the fields this form owns, and of those only the ones that
            // changed — so anything else on the line, a tag or a marker this
            // plugin doesn't know, survives being edited here.
            const patch = diffTaskFields(subtask, {
                title: trimmed,
                dueDate: dueDate || undefined,
                target: readQuotaInput(hoursText, quotaCount, hoursWeekly),
                dueTime: normalizeTimeOfDay(dueTime),
                dueEndTime: dueTime ? normalizeTimeOfDay(dueEndTime) : undefined,
                timerMinutes: parseDuration(timerText),
            });
            const ok = await writer.updateLineExtras(filePath, subtask.lineNumber, patch, details);
            if (!ok) {
                new Notice(t('tasks.error.update'));
                return;
            }
            await onSaved?.();
            onClose();
        } catch (err) {
            console.error('Zenith: failed to save subtask:', err);
            new Notice(t('tasks.error.save'));
        } finally {
            setSubmitting(false);
        }
    };

    const footer = (
        <>
            <button className="zenith-btn zenith-btn--ghost" onClick={onClose}>
                {t('common.cancel')}
            </button>
            <button
                className="zenith-btn zenith-btn--primary"
                onClick={() => void submit()}
                disabled={!title.trim() || submitting}
            >
                {submitting ? t('tasks.editor.saving') : t('common.save')}
            </button>
        </>
    );

    return (
        <Modal title={t('tasks.editor.editSubtask')} onClose={onClose} size="md" footer={footer}>
            <div className="zenith-form">
                <div className="zenith-field">
                    <label className="zenith-field__label">{t('tasks.editor.description')}</label>
                    <input
                        className="zenith-input zenith-field__input"
                        placeholder={t('tasks.subtask.placeholder')}
                        value={title}
                        autoFocus
                        onChange={(e) => setTitle(e.target.value)}
                    />
                </div>

                <div className="zenith-field">
                    <label className="zenith-field__label">{t('tasks.editor.notes')}</label>
                    <textarea
                        className="zenith-input zenith-field__input zenith-field__textarea"
                        placeholder={t('tasks.editor.notesPlaceholder')}
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </div>

                {attachmentsOn && (
                    <AttachmentField
                        value={attachments}
                        onChange={setAttachments}
                        excludeKey={`${filePath}:${subtask.lineNumber}`}
                    />
                )}

                <div className="zenith-form__grid">
                    <div className="zenith-field">
                        <label className="zenith-field__label">{t('tasks.editor.due')}</label>
                        <DateField
                            className="zenith-input zenith-field__input"
                            aria-label={t('tasks.editor.due')}
                            value={dueDate}
                            onChange={setDueDate}
                        />
                    </div>
                    <div className="zenith-field">
                        <label className="zenith-field__label">{t('tasks.editor.dueTime')}</label>
                        <TimeField
                            className="zenith-input zenith-field__input"
                            aria-label={t('tasks.editor.dueTime')}
                            value={dueTime}
                            onChange={setDueTime}
                        />
                    </div>
                    <div className="zenith-field">
                        <label className="zenith-field__label">
                            {t('tasks.editor.dueEndTime')}
                        </label>
                        <TimeField
                            className="zenith-input zenith-field__input"
                            aria-label={t('tasks.editor.dueEndTime')}
                            value={dueEndTime}
                            disabled={!dueTime}
                            title={!dueTime ? t('tasks.editor.dueEndTimeHint') : undefined}
                            onChange={setDueEndTime}
                        />
                    </div>
                    {timerOn && (
                        <div className="zenith-field">
                            <label className="zenith-field__label">{t('tasks.editor.timer')}</label>
                            <input
                                className="zenith-input zenith-field__input"
                                placeholder={t('tasks.editor.timerPlaceholder')}
                                value={timerText}
                                onChange={(e) => setTimerText(e.target.value)}
                            />
                        </div>
                    )}
                    {/* A row of its own: the amount and its two choices do not fit a third of one. */}
                    <div className="zenith-field zenith-field--row">
                        <label className="zenith-field__label">
                            {t(quotaCount ? 'tasks.editor.count' : 'tasks.editor.hours')}
                        </label>
                        <div className="zenith-subhours">
                            <input
                                className="zenith-input zenith-field__input"
                                placeholder={t(
                                    quotaCount
                                        ? 'tasks.editor.countPlaceholder'
                                        : 'tasks.editor.hoursPlaceholder'
                                )}
                                aria-label={t(
                                    quotaCount ? 'tasks.editor.count' : 'tasks.editor.hours'
                                )}
                                inputMode={quotaCount ? 'numeric' : 'decimal'}
                                value={hoursText}
                                onChange={(e) => setHoursText(e.target.value)}
                            />
                            {timerOn && (
                                <Dropdown
                                    className="zenith-subhours__pick"
                                    aria-label={t('tasks.editor.add.hours')}
                                    value={quotaCount ? 'count' : 'hours'}
                                    options={[
                                        { value: 'hours', label: t('tasks.editor.unitHours') },
                                        { value: 'count', label: t('tasks.editor.unitCount') },
                                    ]}
                                    onChange={(value) => setQuotaCount(value === 'count')}
                                />
                            )}
                            <Dropdown
                                className="zenith-subhours__pick"
                                aria-label={t('tasks.editor.hours')}
                                value={hoursWeekly ? 'weekly' : 'total'}
                                options={[
                                    { value: 'weekly', label: t('tasks.editor.hoursWeekly') },
                                    { value: 'total', label: t('tasks.editor.hoursTotal') },
                                ]}
                                onChange={(value) => setHoursWeekly(value === 'weekly')}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </Modal>
    );
};
