import React, { useMemo, type CSSProperties, type FC } from 'react';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import { useTranslation } from '../../../core/i18n';
import type { HabitRow } from '../services/habitMonth';
import type { TrackerStat } from '../services/journalStats';
import { GooeyDefs } from './GooeyDefs';
import { HabitTrack } from './HabitTrack';
import { summarizeTracker } from './trackerSummary';
import { trackerWindow } from './trackerWindow';

interface HabitGlanceProps {
    /** One row per tracker over the days shown, oldest day first. */
    rows: HabitRow[];
    /** The same trackers' statistics, over their own window, in the same order. */
    stats: TrackerStat[];
}

/**
 * Every tracker at once: a line each, its last days and one figure. The marks
 * and the runs behind them are the journal's own, so a dot here means what a
 * dot there means.
 */
export const HabitGlance: FC<HabitGlanceProps> = ({ rows, stats }) => {
    const t = useTranslation();
    // The month numbers its columns by the date; here they are counted off.
    const counted = useMemo(
        () =>
            rows.map((row) => ({
                ...row,
                cells: row.cells.map((cell, i) => ({ ...cell, day: i + 1 })),
            })),
        [rows]
    );
    return (
        <ul
            className="zenith-jhab"
            aria-label={t('journal.widget.habitsAria', { days: rows[0]?.cells.length ?? 0 })}
        >
            <GooeyDefs />
            {counted.map((row, i) => {
                const summary = summarizeTracker(stats[i], t);
                const reading = trackerWindow(stats[i], t);
                const figure = `${summary.value}${summary.suffix}`;
                return (
                    <li
                        key={row.tracker.id}
                        className="zenith-jhab__row"
                        style={{ '--hmon-color': row.tracker.color } as CSSProperties}
                        title={[
                            `${row.tracker.label} — ${figure}`,
                            summary.basis,
                            `${t('journal.stats.lastMark')}: ${reading.lastMark}`,
                        ].join('\n')}
                    >
                        <span className="zenith-jhab__icon" aria-hidden="true">
                            <DynamicIcon name={row.tracker.icon} size={ICON.md} />
                        </span>
                        <span className="zenith-jhab__name">{row.tracker.label}</span>
                        <HabitTrack row={row} index={i} t={t} pulse={null} />
                        <span className="zenith-jhab__figure">{figure}</span>
                    </li>
                );
            })}
        </ul>
    );
};
