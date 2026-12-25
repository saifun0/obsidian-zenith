import React, { type FC } from 'react';
import { useTranslation } from '../../../core/i18n';
import type { HabitRow, HabitSummary as Summary } from '../services/habitMonth';
import { useCountUp } from '../../../components/shared/useCountUp';

interface HabitSummaryProps {
    summary: Summary;
    animate: boolean;
    /**
     * `ahead` — the month hasn't started; `blank` — it has, and nothing in it
     * was recorded. Either way there is no best or worst habit to name: three
     * figures of 0% crowned whichever habit sorts first by name.
     */
    state?: 'kept' | 'ahead' | 'blank';
}

/** One figure of the month and what it is the figure of, said as a phrase. */
const Phrase: FC<{ percent: number; words: string; foot: string; animate: boolean }> = ({
    percent,
    words,
    foot,
    animate,
}) => (
    <div className="zenith-hcard" title={foot}>
        <span className="zenith-hcard__value">{Math.round(useCountUp(percent, animate))}%</span>
        <span className="zenith-hcard__words">{words}</span>
    </div>
);

/**
 * The month in three numbers: the habit that went best, the one that went
 * worst, and the average across them.
 *
 * Worst is named on purpose. A page that only reports your best habit is one
 * you stop believing, and the one that slipped is the only one the next month
 * can do anything about.
 */
export const HabitSummary: FC<HabitSummaryProps> = ({ summary, animate, state = 'kept' }) => {
    const t = useTranslation();
    const { best, worst, average, totalDone } = summary;

    if (!best || !worst) return null;

    if (state !== 'kept') {
        return (
            <p className="zenith-hcards zenith-hcards--quiet">
                {t(state === 'ahead' ? 'habits.monthAhead' : 'habits.monthBlank')}
            </p>
        );
    }

    const run = (row: HabitRow) => t('habits.longestStreak', { count: row.streak });
    const total = t.plural('habits.totalDone', totalDone);
    // One tracker is its own best, worst and average: one figure, not the same
    // one three times under words that contradict each other.
    const phrases =
        best.tracker.id === worst.tracker.id
            ? [
                  {
                      key: 'only',
                      percent: best.rate,
                      words: t('habits.said.only', { name: best.tracker.label }),
                      foot: `${run(best)} · ${total}`,
                  },
              ]
            : [
                  {
                      key: 'best',
                      percent: best.rate,
                      words: t('habits.said.best', { name: best.tracker.label }),
                      foot: run(best),
                  },
                  {
                      key: 'worst',
                      percent: worst.rate,
                      words: t('habits.said.worst', { name: worst.tracker.label }),
                      foot: run(worst),
                  },
                  {
                      key: 'average',
                      percent: average,
                      words: t('habits.said.average'),
                      foot: total,
                  },
              ];
    return (
        <div className="zenith-hcards">
            {phrases.map(({ key, percent, ...rest }) => (
                <Phrase key={key} percent={Math.round(percent * 100)} animate={animate} {...rest} />
            ))}
        </div>
    );
};
