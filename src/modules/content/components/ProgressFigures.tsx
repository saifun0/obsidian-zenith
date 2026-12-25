import React, { useState, type FC } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from '../../../core/i18n';
import { ICON } from '../../../components/shared/iconSize';
import { Meter } from '../../../components/shared/Meter';
import { progressPercent, type ProgressValue } from '../services/progress';

interface ProgressFiguresProps {
    value: ProgressValue;
    onChange: (next: ProgressValue) => void;
    /** "pages", "episodes", "chapters" … */
    unit: string;
    /** One of them, on the button that adds one. */
    one: string;
}

/**
 * How far in: "4 of 12 episodes", with a step either way. The figures are
 * fields — a page number is typed, not stepped to.
 */
export const ProgressFigures: FC<ProgressFiguresProps> = ({ value, onChange, unit, one }) => {
    const t = useTranslation();
    const { current, total } = value;
    const percent = progressPercent(value);
    const left = total ? total - current : 0;

    // Both figures are drafts while they are typed. Applied per keystroke,
    // "320" over 88 passed through "3": the progress was clamped to 3, and 3 of
    // 3 marked the item finished, dated.
    const [draft, setDraft] = useState<{ field: 'current' | 'total'; text: string } | null>(null);
    const commit = () => {
        if (!draft) return;
        setDraft(null);
        const n = Number(draft.text);
        const next = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
        if (draft.field === 'current') {
            const clamped = total ? Math.min(total, next) : next;
            if (clamped !== current) onChange({ ...value, current: clamped });
        } else if ((next || undefined) !== total) {
            onChange({
                current: next ? Math.min(current, next) : current,
                total: next || undefined,
            });
        }
    };

    const field = (name: 'current' | 'total', shown: string, label: string) => {
        const text = draft?.field === name ? draft.text : shown;
        return (
            <input
                type="text"
                inputMode="numeric"
                className={`zenith-entry__figure is-${name}`}
                style={{ width: `${Math.max(1, text.length) + 0.6}ch` }}
                aria-label={label}
                placeholder="?"
                value={text}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                    setDraft({ field: name, text: e.target.value.replace(/\D/g, '').slice(0, 6) })
                }
                onBlur={commit}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        commit();
                    }
                }}
            />
        );
    };

    return (
        <div className="zenith-entry__progress">
            <div className="zenith-entry__count">
                <span className="zenith-entry__figures">
                    {field('current', String(current), t('content.progress.done', { unit }))}
                    <span>{t('content.progress.word')}</span>
                    {field(
                        'total',
                        total ? String(total) : '',
                        t('content.progress.total', { unit })
                    )}
                    <span>{unit}</span>
                </span>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                    aria-label={t('content.progress.less', { unit })}
                    title={t('content.progress.less', { unit })}
                    disabled={current <= 0}
                    onClick={() => onChange({ ...value, current: current - 1 })}
                >
                    <Minus size={ICON.md} />
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline"
                    aria-label={t('content.progress.more', { unit })}
                    disabled={!!total && current >= total}
                    onClick={() => onChange({ ...value, current: current + 1 })}
                >
                    <Plus size={ICON.sm} /> {one}
                </button>
            </div>
            {percent != null && <Meter percent={percent} size="xs" />}
            {left > 0 && (
                <span className="zenith-entry__left">
                    {t('content.detail.left', { count: left })}
                </span>
            )}
        </div>
    );
};
