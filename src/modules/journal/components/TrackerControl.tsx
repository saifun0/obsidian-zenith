import React, { type FC } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { useTranslation } from '../../../core/i18n';
import {
    SCALE_MAX,
    coerceTrackerValue,
    trackerColor,
    type JournalTracker,
} from '../../../core/journalConfig';
import type { TrackerValue } from '../../../store/journalSlice';
import { AmountInput, useLiveAmount } from './AmountInput';

import { ICON } from '../../../components/shared/iconSize';
export interface TrackerControlProps {
    tracker: JournalTracker;
    /** What the day currently records, or undefined for "not recorded". */
    value?: TrackerValue;
    /** `null` clears the value; the caller decides how that reaches the note. */
    onChange: (next: TrackerValue | null) => void;
    /** Drop the text label and tighten the spacing, for crowded rails. */
    compact?: boolean;
    /**
     * `row` is the day panel's layout, where the tracker's name has a column of
     * its own: the control drops its own copy of the name. (A check is not
     * drawn here at all in that layout — the panel makes its whole row the
     * toggle, with a dot at the end.)
     */
    variant?: 'inline' | 'row';
}

/** Tint used by a ticked check / a filled step, legible on both themes. */
const tint = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

/**
 * One tracker's control, in the shape its kind calls for:
 *
 * * `check` — a chip that toggles.
 * * `scale` — five steps; clicking the active one clears it, which is the only
 *   route back to "not recorded" and has to stay reachable, because an average
 *   over days you didn't rate is a different number from one that counts them
 *   as neutral.
 * * `number` — a −/+ stepper around a field you can type the amount into;
 *   stepping below zero clears rather than going negative, and so does
 *   emptying the field, so the same "un-record" gesture exists here too.
 */
export const TrackerControl: FC<TrackerControlProps> = ({
    tracker,
    value,
    onChange,
    compact = false,
    variant = 'inline',
}) => {
    const t = useTranslation();
    const current = coerceTrackerValue(tracker.kind, value);
    const row = variant === 'row';
    const named = !compact && !row;
    const cls = `zenith-tracker zenith-tracker--${tracker.kind} ${compact ? 'is-compact' : ''} ${
        row ? 'is-row' : ''
    }`;

    if (tracker.kind === 'check') {
        const on = current === true;
        return (
            <button
                type="button"
                className={`${cls} zenith-tracker__chip ${on ? 'is-on' : ''}`}
                // Its colour is handed down either way, for a card that tints
                // the icon of a check not yet ticked ("Today").
                style={
                    on
                        ? {
                              background: tint(tracker.color, 18),
                              borderColor: tint(tracker.color, 45),
                              color: tracker.color,
                          }
                        : { ['--zenith-tracker-color' as string]: tracker.color }
                }
                aria-pressed={on}
                title={tracker.label}
                onClick={() => onChange(on ? null : true)}
            >
                {on ? <Check size={ICON.sm} /> : <DynamicIcon name={tracker.icon} size={ICON.sm} />}
                {named && <span className="zenith-tracker__label">{tracker.label}</span>}
            </button>
        );
    }

    if (tracker.kind === 'scale') {
        const score = typeof current === 'number' ? current : undefined;
        return (
            <div className={cls}>
                {!row && (
                    <span className="zenith-tracker__head" title={tracker.label}>
                        <DynamicIcon name={tracker.icon} size={ICON.sm} style={{ color: tracker.color }} />
                        {named && <span className="zenith-tracker__label">{tracker.label}</span>}
                    </span>
                )}
                <div className="zenith-tracker__steps" role="group" aria-label={tracker.label}>
                    {Array.from({ length: SCALE_MAX }, (_, i) => i + 1).map((step) => {
                        const filled = score !== undefined && step <= score;
                        return (
                            <button
                                key={step}
                                type="button"
                                className={`zenith-tracker__step ${filled ? 'is-active' : ''}`}
                                style={
                                    filled
                                        ? { background: row
                                                  ? tracker.color
                                                  : trackerColor(tracker, score), }
                                        : undefined
                                }
                                aria-label={
                                    score === step
                                        ? t('journal.clearValue', { name: tracker.label })
                                        : `${tracker.label}: ${step}`
                                }
                                aria-pressed={score === step}
                                onClick={() => onChange(score === step ? null : step)}
                            />
                        );
                    })}
                </div>
            </div>
        );
    }

    return (
        <NumberStepper
            tracker={tracker}
            amount={typeof current === 'number' ? current : undefined}
            onChange={onChange}
            className={cls}
            compact={compact}
            row={row}
            named={named}
        />
    );
};

interface NumberStepperProps {
    tracker: JournalTracker;
    amount: number | undefined;
    onChange: (next: TrackerValue | null) => void;
    className: string;
    compact: boolean;
    row: boolean;
    named: boolean;
}

/** A number tracker's control: − and + by its step, around the amount itself. */
const NumberStepper: FC<NumberStepperProps> = ({
    tracker,
    amount,
    onChange,
    className,
    compact,
    row,
    named,
}) => {
    const t = useTranslation();
    const live = useLiveAmount(amount);
    const step = tracker.step && tracker.step > 0 ? tracker.step : 1;
    const decimals = Number.isInteger(step) ? 0 : 1;
    // Steps can be fractional, so round to the step's own precision rather than
    // letting 0.1 + 0.2 surface as 0.30000000000000004 in the note.
    const round = (n: number) => Number(n.toFixed(decimals));

    const record = (next: number | null) => {
        live.current = next ?? undefined;
        onChange(next);
    };

    return (
        <div className={className}>
            {!row && (
                <span className="zenith-tracker__head" title={tracker.label}>
                    <DynamicIcon name={tracker.icon} size={ICON.sm} style={{ color: tracker.color }} />
                    {named && <span className="zenith-tracker__label">{tracker.label}</span>}
                </span>
            )}
            <div className="zenith-tracker__stepper">
                <button
                    type="button"
                    className="zenith-tracker__step-btn"
                    aria-label={
                        amount === undefined || amount - step < 0
                            ? t('journal.clearValue', { name: tracker.label })
                            : `${tracker.label} −${step}`
                    }
                    onClick={() => {
                        const from = live.current;
                        const next = round((from ?? 0) - step);
                        record(from === undefined || next < 0 ? null : next);
                    }}
                >
                    <Minus size={ICON.sm} />
                </button>
                <span
                    className={`zenith-tracker__amount ${amount === undefined ? 'is-empty' : ''}`}
                    style={amount !== undefined && !row ? { color: tracker.color } : undefined}
                >
                    <AmountInput
                        className="zenith-tracker__amount-input"
                        amount={amount}
                        placeholder={compact || row ? '—' : t('journal.tracker.unset')}
                        label={tracker.label}
                        onCommit={record}
                    />
                    {row && !!tracker.max && (
                        <span className="zenith-tracker__unit">
                            {t('journal.marks.of', { total: tracker.max })}
                        </span>
                    )}
                    {amount !== undefined && tracker.unit && !compact && !row && (
                        <span className="zenith-tracker__unit">{tracker.unit}</span>
                    )}
                </span>
                <button
                    type="button"
                    className="zenith-tracker__step-btn"
                    aria-label={`${tracker.label} +${step}`}
                    onClick={() => record(round((live.current ?? 0) + step))}
                >
                    <Plus size={ICON.sm} />
                </button>
            </div>
        </div>
    );
};
