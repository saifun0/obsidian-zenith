import React, { type FC } from 'react';
import { Flame } from 'lucide-react';
import { useTranslation } from '../../../core/i18n';
import { coerceTrackerValue, type JournalTracker } from '../../../core/journalConfig';
import type { TrackerValue } from '../../../store/journalSlice';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import type { HabitStreak } from '../services/habitMonth';
import { TrackerControl } from './TrackerControl';

/** One tracker on the day: its name, and the control its kind calls for at the end of the line. */
export const DayMark: FC<{
    tracker: JournalTracker;
    value: TrackerValue | undefined;
    streak?: HabitStreak;
    onChange: (next: TrackerValue | null) => void;
}> = ({ tracker, value, streak, onChange }) => {
    const t = useTranslation();
    const run = streak && streak.days >= 2 ? streak : undefined;
    // The run is drawn in the month; here it is said only while it can still
    // be lost today — the one thing on the page that asks for something.
    const name = (
        <span
            className="zenith-jmark__name"
            title={
                run &&
                t(run.atRisk ? 'habits.streakAtRisk' : 'habits.streakNow', { count: run.days })
            }
        >
            <DynamicIcon name={tracker.icon} size={ICON.md} />
            <span>
                {tracker.kind === 'number' && tracker.unit
                    ? `${tracker.label}, ${tracker.unit}`
                    : tracker.label}
            </span>
            {run?.atRisk && (
                <small>
                    <Flame size={ICON.xs} />
                    {run.days}
                </small>
            )}
        </span>
    );
    const style = { ['--jday-color' as string]: tracker.color };

    if (tracker.kind !== 'check') {
        return (
            <div className="zenith-jmark" style={style}>
                {name}
                <TrackerControl tracker={tracker} value={value} onChange={onChange} variant="row" />
            </div>
        );
    }
    // Done or not is a dot, as it is in the month, and the whole row is what
    // you press. A habit being quit records the slip, and a filled dot is
    // "kept" everywhere else, so a slip is a crossed ring.
    const on = coerceTrackerValue(tracker.kind, value) === true;
    return (
        <button
            type="button"
            className={`zenith-jmark is-toggle ${on ? 'is-on' : ''} ${
                tracker.mode === 'quit' ? 'is-quit' : ''
            }`}
            style={style}
            aria-pressed={on}
            onClick={() => onChange(on ? null : true)}
        >
            {name}
            <span className="zenith-jmark__tick" aria-hidden="true" />
        </button>
    );
};
