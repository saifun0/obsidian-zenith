import React, { type FC, type ReactNode } from 'react';
import { DateField, TimeField } from '../../../components/ui/fields';
import { useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { addDays } from '../services/taskBuckets';

/**
 * The questions a property of a task opens, for the task's own line and for a
 * subtask's: when it is due, and how many hours or times it asks for.
 */

export const Choice: FC<{ active: boolean; onPick: () => void; children: ReactNode }> = ({
    active,
    onPick,
    children,
}) => (
    <button
        type="button"
        className={`zenith-btn zenith-btn--word zenith-tsheet__choice ${active ? 'is-on' : ''}`}
        aria-pressed={active}
        onClick={onPick}
    >
        {children}
    </button>
);

export interface DueValue {
    dueDate: string;
    dueTime: string;
    dueEndTime: string;
}

/** The day and the hours: the near days as words, then the fields. */
export const DuePanel: FC<{
    value: DueValue;
    onChange: (patch: Partial<DueValue>) => void;
    /** An hour means nothing without a day. Not so for a subtask: its task has one. */
    timeNeedsDay?: boolean;
}> = ({ value, onChange, timeNeedsDay = false }) => {
    const t = useTranslation();
    const today = getTodayString();
    const { dueDate, dueTime, dueEndTime } = value;
    const noTime = timeNeedsDay && !dueDate;
    const near: Array<[string, string]> = [
        [today, 'date.today'],
        [addDays(today, 1), 'date.tomorrow'],
        [addDays(today, 7), 'tasks.editor.inAWeek'],
    ];
    return (
        <>
            <div className="zenith-tsheet__choices">
                {near.map(([day, label]) => (
                    <Choice
                        key={label}
                        active={dueDate === day}
                        onPick={() => onChange({ dueDate: day })}
                    >
                        {t(label)}
                    </Choice>
                ))}
                {(dueDate || (!timeNeedsDay && dueTime)) && (
                    <Choice
                        active={false}
                        onPick={() => onChange({ dueDate: '', dueTime: '', dueEndTime: '' })}
                    >
                        {t('tasks.menu.nodate')}
                    </Choice>
                )}
            </div>
            <div className="zenith-tsheet__fields">
                <DateField
                    className="zenith-tsheet__field"
                    aria-label={t('tasks.editor.due')}
                    value={dueDate}
                    onChange={(next) => onChange({ dueDate: next })}
                />
                <div className="zenith-tsheet__times">
                    <TimeField
                        className="zenith-tsheet__field is-time"
                        aria-label={t('tasks.editor.dueTime')}
                        value={dueTime}
                        disabled={noTime}
                        title={noTime ? t('tasks.editor.dueTimeHint') : undefined}
                        onChange={(next) => onChange({ dueTime: next })}
                    />
                    <span className="zenith-tsheet__dash" aria-hidden="true">
                        –
                    </span>
                    <TimeField
                        className="zenith-tsheet__field is-time"
                        aria-label={t('tasks.editor.dueEndTime')}
                        value={dueEndTime}
                        disabled={noTime || !dueTime}
                        title={!dueTime ? t('tasks.editor.dueEndTimeHint') : undefined}
                        onChange={(next) => onChange({ dueEndTime: next })}
                    />
                </div>
            </div>
        </>
    );
};

export interface QuotaValue {
    /** The amount as typed. */
    text: string;
    /** Times rather than hours. */
    count: boolean;
    weekly: boolean;
}

/** Hours or times, a week or in all. */
export const QuotaPanel: FC<{
    value: QuotaValue;
    onChange: (patch: Partial<QuotaValue>) => void;
    /** Hours are the timer's: with it off there are only times. */
    timerOn: boolean;
}> = ({ value, onChange, timerOn }) => {
    const t = useTranslation();
    const { text, count, weekly } = value;
    return (
        <div className="zenith-tsheet__fields">
            <input
                className="zenith-input zenith-tsheet__field"
                placeholder={t(
                    count ? 'tasks.editor.countPlaceholder' : 'tasks.editor.hoursPlaceholder'
                )}
                aria-label={t(count ? 'tasks.editor.count' : 'tasks.editor.hours')}
                inputMode={count ? 'numeric' : 'decimal'}
                value={text}
                onChange={(e) => onChange({ text: e.target.value })}
            />
            {timerOn && (
                <div className="zenith-tsheet__choices">
                    <Choice active={!count} onPick={() => onChange({ count: false })}>
                        {t('tasks.editor.unitHours')}
                    </Choice>
                    <Choice active={count} onPick={() => onChange({ count: true })}>
                        {t('tasks.editor.unitCount')}
                    </Choice>
                </div>
            )}
            <div className="zenith-tsheet__choices">
                <Choice active={weekly} onPick={() => onChange({ weekly: true })}>
                    {t('tasks.editor.hoursWeekly')}
                </Choice>
                <Choice active={!weekly} onPick={() => onChange({ weekly: false })}>
                    {t('tasks.editor.hoursTotal')}
                </Choice>
            </div>
        </div>
    );
};
