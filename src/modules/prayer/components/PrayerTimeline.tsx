import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from '../../../core/i18n';
import { PRAYERS, isPerformed } from '../prayerConfig';
import type { PrayerDay } from '../prayerStats';
import { formatClock, type PrayerTimeId } from '../prayerTimes';

interface PrayerTimelineProps {
    times: Record<PrayerTimeId, number>;
    record: PrayerDay;
    /** Minutes into the day, for the needle. Omit on a day that isn't today. */
    nowMinutes?: number;
}

/** Pixels between two names under the line. */
const APART = 5;

/**
 * The line of the day with the five prayers on it, midnight to midnight: the
 * same line the calendar draws, as a thread, since a prayer is a moment and
 * not a stretch. A performed one is green. The names stand under their marks;
 * where three evening prayers are closer than their names are long, the names
 * step aside from each other.
 */
export const PrayerTimeline: React.FC<PrayerTimelineProps> = ({ times, record, nowMinutes }) => {
    const t = useTranslation();

    const marks = useMemo(() => {
        return PRAYERS.filter((id) => Number.isFinite(times[id])).map((id) => ({
            id,
            at: times[id],
            left: (times[id] / 1440) * 100,
            done: isPerformed(record.statuses[id]),
        }));
    }, [times, record]);

    const names = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const el = names.current;
        if (!el) return;
        const spread = () => {
            const spans = [...el.children] as HTMLElement[];
            const at = spans.map((s) => (el.clientWidth * parseFloat(s.dataset.left ?? '0')) / 100);
            const half = spans.map((s) => s.offsetWidth / 2);
            const from = [...at];
            for (let round = 0; round < 12; round++) {
                for (let i = 1; i < at.length; i++) {
                    const over = at[i - 1] + half[i - 1] + APART + half[i] - at[i];
                    if (over <= 0) continue;
                    at[i - 1] -= over / 2;
                    at[i] += over / 2;
                }
            }
            spans.forEach((s, i) =>
                s.setCssStyles({ marginInlineStart: `${Math.round(at[i] - from[i])}px` })
            );
        };
        spread();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(spread);
        ro.observe(el);
        return () => ro.disconnect();
    }, [marks, t]);

    if (marks.length === 0) return null;
    const now = nowMinutes === undefined ? null : `${(nowMinutes / 1440) * 100}%`;

    return (
        <div className="zenith-dayline is-thread" role="img" aria-label={t('prayer.band')}>
            <div className="zenith-dayline__line">
                {now !== null && <span className="zenith-dayline__past" style={{ width: now }} />}
                {marks.map((mark) => (
                    <span
                        key={mark.id}
                        className={`zenith-dayline__mark ${mark.done ? 'is-done' : ''}`}
                        style={{ insetInlineStart: `${mark.left}%` }}
                        title={`${t(`prayer.${mark.id}`)}, ${formatClock(mark.at, t.locale)}`}
                    />
                ))}
                {now !== null && (
                    <span className="zenith-dayline__needle" style={{ insetInlineStart: now }} />
                )}
            </div>
            {now !== null && (
                <span className="zenith-dayline__now" style={{ insetInlineStart: now }}>
                    {formatClock(nowMinutes ?? 0, t.locale)}
                </span>
            )}
            <div className="zenith-dayline__hours" aria-hidden="true" ref={names}>
                {marks.map((mark) => (
                    <span
                        key={mark.id}
                        data-left={mark.left}
                        style={{ insetInlineStart: `${mark.left}%` }}
                    >
                        {t(`prayer.${mark.id}`)}
                    </span>
                ))}
            </div>
        </div>
    );
};
