import React, { type FC } from 'react';
import { useTranslation } from '../../../core/i18n';
import { TIME_ICONS, type PrayerId, type PrayerStatus } from '../prayerConfig';
import { formatClock, type PrayerTimeId } from '../prayerTimes';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { PrayerMark, isActionable, markState } from './PrayerMark';

import { ICON } from '../../../components/shared/iconSize';
/**
 * A row in the day's list.
 *
 * The three answers are three round marks at the end of the row; the one a
 * tap would most likely be (on time while the prayer's time is open, late
 * after) is ringed in its colour, so the usual answer is still found first.
 */

interface PrayerRowProps {
    prayer: PrayerId;
    at: number;
    status: PrayerStatus | undefined;
    entered: boolean;
    isNext: boolean;
    /** A day in the future can't be recorded at all. */
    locked: boolean;
    onSet: (prayer: PrayerId, status: PrayerStatus | null) => void;
    /** What a tap on the primary button records when nothing is set yet. */
    tapStatus: PrayerStatus;
}

export const PrayerRow: FC<PrayerRowProps> = ({
    prayer,
    at,
    status,
    entered,
    isNext,
    locked,
    onSet,
    tapStatus,
}) => {
    const t = useTranslation();
    const state = markState(status, entered, Number.isFinite(at));
    const editable = isActionable(state) && !locked;

    // The three answers as three round marks, in the order they are given —
    // on time, late, missed — the chosen one filled in its colour. There used
    // to be a wide labelled button for the likely answer and two icons for the
    // others, and once answered the label and its icon both lit up: one answer
    // said twice, in a row that was half buttons. The mark a tap would record
    // anyway (`tapStatus`) is the one that leads.
    const options: Array<{ value: PrayerStatus; icon: string }> = [
        { value: 'ontime', icon: 'check' },
        { value: 'late', icon: 'clock' },
        { value: 'missed', icon: 'x' },
    ];

    return (
        <div
            className={`zenith-prayer__row is-${state} ${isNext ? 'is-next' : ''}`}
            data-prayer={prayer}
            // A row you can't act on says so by being quiet. Spelling it out on
            // every one of them put the same sentence down the page three times
            // and made the rows that *do* want an answer harder to find.
            title={editable || state === 'absent' ? undefined : t('prayer.notEntered')}
        >
            <span className="zenith-prayer__row-mark">
                <PrayerMark state={state} size={ICON.sm} />
            </span>
            <span className="zenith-prayer__row-name">{t(`prayer.${prayer}`)}</span>
            <span className="zenith-prayer__row-time">
                {state === 'absent' ? '—' : formatClock(at, t.locale)}
            </span>

            {editable ? (
                <span className="zenith-prayer__row-actions" role="group">
                    {options.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            className={`zenith-prayer__answer is-${option.value} ${
                                status === option.value ? 'is-active' : ''
                            } ${!status && tapStatus === option.value ? 'is-likely' : ''}`}
                            onClick={() =>
                                onSet(prayer, status === option.value ? null : option.value)
                            }
                            title={t(`prayer.status.${option.value}`)}
                            aria-label={`${t(`prayer.${prayer}`)} — ${t(`prayer.status.${option.value}`)}`}
                            aria-pressed={status === option.value}
                        >
                            <DynamicIcon name={option.icon} size={ICON.sm} />
                        </button>
                    ))}
                </span>
            ) : (
                // "No time at all" is news — a polar day where fajr never
                // arrives. "Not yet" isn't, and the row's own weight says it.
                state === 'absent' && (
                    <span className="zenith-prayer__row-passive">{t('prayer.absent')}</span>
                )
            )}
        </div>
    );
};

/**
 * Sunrise, midnight, the last third: times that mark a boundary but are not
 * prayers. Same line, no controls, and half the height — the icon and the
 * lighter weight are what keep sunrise from reading as a sixth obligation, so
 * the explanation can live in the tooltip instead of a third column.
 */
export const PrayerMarkerRow: FC<{ id: PrayerTimeId; at: number; noteKey: string }> = ({
    id,
    at,
    noteKey,
}) => {
    const t = useTranslation();
    return (
        <div className="zenith-prayer__row is-marker" data-prayer={id} title={t(noteKey)}>
            <span className="zenith-prayer__row-mark">
                <DynamicIcon name={TIME_ICONS[id]} size={ICON.sm} />
            </span>
            <span className="zenith-prayer__row-name">{t(`prayer.${id}`)}</span>
            <span className="zenith-prayer__row-time">{formatClock(at, t.locale)}</span>
        </div>
    );
};
