import React, { type CSSProperties, type FC } from 'react';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { Popover, usePopover } from '../../../components/shared/Popover';
import { ICON } from '../../../components/shared/iconSize';
import { useTranslation } from '../../../core/i18n';
import { trackerFill, type JournalTracker } from '../../../core/journalConfig';
import type { TrackerValue } from '../../../store/journalSlice';
import { DayMark } from './DayMark';

type Change = (tracker: JournalTracker, next: TrackerValue | null) => void;

/**
 * The day's trackers as round marks. A tick is put with one press; a score or
 * a count opens its control over the mark, which then fills as far as it goes.
 */
export const TrackerMarks: FC<{
    trackers: JournalTracker[];
    values: Record<string, TrackerValue>;
    onChange: Change;
}> = ({ trackers, values, onChange }) => {
    const t = useTranslation();
    return (
        <div className="zenith-marks" role="group" aria-label={t('journal.trackers')}>
            {trackers.map((tracker) => (
                <Mark
                    key={tracker.id}
                    tracker={tracker}
                    value={values[tracker.id]}
                    onChange={onChange}
                />
            ))}
        </div>
    );
};

const Mark: FC<{
    tracker: JournalTracker;
    value: TrackerValue | undefined;
    onChange: Change;
}> = ({ tracker, value, onChange }) => {
    const pop = usePopover();
    const fill = trackerFill(tracker, value);
    const check = tracker.kind === 'check';
    const said =
        value === undefined || typeof value === 'boolean'
            ? tracker.label
            : `${tracker.label}: ${value}`;
    return (
        <>
            <button
                {...(check ? {} : pop.anchorProps)}
                type="button"
                className={`zenith-mark${fill > 0 ? ' is-on' : ''}${fill >= 1 ? ' is-full' : ''}`}
                style={{ '--mark': tracker.color, '--fill': `${fill * 100}%` } as CSSProperties}
                aria-pressed={check ? fill > 0 : undefined}
                aria-label={said}
                title={said}
                onClick={check ? () => onChange(tracker, fill > 0 ? null : true) : pop.toggle}
            >
                <DynamicIcon name={tracker.icon} size={ICON.lg} />
            </button>
            {!check && (
                <Popover
                    anchor={pop.anchor}
                    open={pop.open}
                    onClose={pop.close}
                    width={300}
                    height={60}
                    role="dialog"
                    label={tracker.label}
                    className="zenith-mark__pop"
                >
                    <DayMark
                        tracker={tracker}
                        value={value}
                        onChange={(next) => onChange(tracker, next)}
                    />
                </Popover>
            )}
        </>
    );
};
