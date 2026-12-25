import React, { type FC } from 'react';
import { useTranslation } from '../../../core/i18n';
import { type PrayerId, type PrayerStatus } from '../prayerConfig';
import { formatClock, type PrayerTimeId } from '../prayerTimes';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { isActionable, markState } from './PrayerMark';

import { ICON } from '../../../components/shared/iconSize';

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

/** A prayer of the day: its name, the three answers once its time has come, the time. */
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

    // On time, late, missed; the one a tap would record anyway (`tapStatus`)
    // stands out until one is chosen.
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
            <span className="zenith-prayer__row-name">{t(`prayer.${prayer}`)}</span>
            {editable && (
                <span className="zenith-prayer__row-actions" role="group">
                    {options.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            className={`zenith-btn zenith-btn--ghost zenith-btn--icon zenith-prayer__answer ${
                                status === option.value ? `is-on is-${option.value}` : ''
                            } ${!status && tapStatus === option.value ? 'is-likely' : ''}`}
                            onClick={() =>
                                onSet(prayer, status === option.value ? null : option.value)
                            }
                            title={t(`prayer.status.${option.value}`)}
                            aria-label={`${t(`prayer.${prayer}`)}, ${t(`prayer.status.${option.value}`)}`}
                            aria-pressed={status === option.value}
                        >
                            <DynamicIcon name={option.icon} size={ICON.md} />
                        </button>
                    ))}
                </span>
            )}
            {/* "No time at all" is news — a polar day where fajr never
                arrives. "Not yet" isn't: the row has nothing to press. */}
            <span className="zenith-prayer__row-time">
                {state === 'absent' ? t('prayer.absent') : formatClock(at, t.locale)}
            </span>
        </div>
    );
};

/**
 * Sunrise, midnight, the last third: times that mark a boundary but are not
 * prayers. A quieter line with nothing to press, and the explanation in the
 * tooltip.
 */
export const PrayerMarkerRow: FC<{ id: PrayerTimeId; at: number; noteKey: string }> = ({
    id,
    at,
    noteKey,
}) => {
    const t = useTranslation();
    return (
        <div className="zenith-prayer__row is-marker" data-prayer={id} title={t(noteKey)}>
            <span className="zenith-prayer__row-name">{t(`prayer.${id}`)}</span>
            <span className="zenith-prayer__row-time">{formatClock(at, t.locale)}</span>
        </div>
    );
};
