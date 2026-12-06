import React, { useMemo, type CSSProperties } from 'react';
import { intlLocale } from '../../../core/i18n';
import { isoToDate } from '../../journal/services/journalDates';
import { PrayerMark, type MarkState } from './PrayerMark';
import { useTranslation } from '../../../core/i18n';
import { PRAYERS, isPerformed } from '../prayerConfig';
import { recentDays, type PrayerDay, type PrayerStatsResult } from '../prayerStats';

interface PrayerStatsPanelProps {
    stats: PrayerStatsResult;
    days: Map<string, PrayerDay>;
    today: string;
    /** The day loaded into the list above, so the strip can show where you are. */
    selected: string;
    onSelect: (iso: string) => void;
}

/**
 * A mark in the prayer-by-day grid, in px. Not an icon: a status shape, as the
 * calendar cell it was drawn for — thirty of them across a column of 400px
 * leave 13px a day.
 */
const GRID_MARK = 9;

const percent = (value: number): string => `${Math.round(value * 100)}%`;

/**
 * The month, as one figure and a shape you can reach into.
 *
 * A grid of six equal boxes gave every number the same weight and read as a
 * form to fill in. One figure carries the answer; the prayer-by-day grid under
 * it carries the shape of the month, which no percentage can; the rest are a
 * quiet line underneath.
 *
 * The grid's columns are buttons: this is where a day two weeks back is reached
 * in one go, and the better place for it, because a gap in the grid is exactly
 * the day you came looking for. Beyond the window the arrows in the head are
 * the way back. (A bar per day stood here while the tracker was a narrow
 * modal; the page's second column has the room to say which prayers.)
 *
 * Counts sit next to rates deliberately. "82%" is a score, and a score invites
 * gaming; "126 of 150, 9 missed" is a description of a month.
 */
export const PrayerStatsPanel: React.FC<PrayerStatsPanelProps> = ({
    stats,
    days,
    today,
    selected,
    onSelect,
}) => {
    const t = useTranslation();

    const series = useMemo(
        () =>
            recentDays(days, today, stats.windowDays).map((day) => ({
                date: day.date,
                statuses: day.statuses,
                performed: PRAYERS.filter((id) => isPerformed(day.statuses[id])).length,
            })),
        [days, today, stats.windowDays]
    );

    const slots = stats.windowDays * PRAYERS.length;
    const shortDate = (iso: string | undefined) =>
        iso
            ? isoToDate(iso).toLocaleDateString(intlLocale(t.locale), {
                  day: 'numeric',
                  month: 'short',
              })
            : '';

    const line = [
        { key: 'punctuality', value: percent(stats.punctuality) },
        { key: 'late', value: String(stats.counts.late) },
        { key: 'missed', value: String(stats.counts.missed) },
        { key: 'complete', value: String(stats.completeDays) },
        { key: 'best', value: String(stats.longestStreak) },
    ];

    return (
        <section className="zenith-prayer__stats">
            <h2 className="zenith-prayer__section-title">
                {t('prayer.stats.window', { count: stats.windowDays })}
            </h2>
            <div className="zenith-prayer__stats-head">
                <span className="zenith-prayer__stats-value">{stats.counts.performed}</span>
                <span className="zenith-prayer__stats-caption">
                    {t('prayer.performedOf', { total: slots })}
                </span>
            </div>

            {/* Prayer by day: the five rows of the list, thirty days across,
                each answer in the mark the list draws it with. The bars that
                stood here said how many of a day's five were prayed; the marks
                say which, and how. A column is a day — pressed, it is loaded
                into the list, and the day in the list is the lit column. */}
            <div
                className="zenith-prayer__grid"
                style={{ '--zp-days': series.length } as CSSProperties}
                title={t('prayer.pickDay')}
            >
                {series.map((point, i) => (
                    <button
                        key={point.date}
                        type="button"
                        className={`zenith-prayer__grid-day ${
                            point.date === selected ? 'is-selected' : ''
                        } ${point.date === today ? 'is-today' : ''}`}
                        style={{ gridColumn: i + 2 }}
                        onClick={() => onSelect(point.date)}
                        aria-label={`${point.date} — ${t('prayer.done', {
                            done: point.performed,
                            total: PRAYERS.length,
                        })}`}
                        aria-current={point.date === selected ? 'date' : undefined}
                        title={`${point.date} — ${point.performed}/${PRAYERS.length}`}
                    />
                ))}
                {PRAYERS.map((id, row) => (
                    <React.Fragment key={id}>
                        <span className="zenith-prayer__grid-label" style={{ gridRow: row + 1 }}>
                            {t(`prayer.${id}`)}
                        </span>
                        {series.map((point, i) => {
                            const status = point.statuses[id];
                            const state: MarkState = status
                                ? status
                                : point.date === today
                                  ? 'future'
                                  : 'none';
                            return (
                                <span
                                    key={point.date}
                                    className="zenith-prayer__grid-cell"
                                    style={{ gridRow: row + 1, gridColumn: i + 2 }}
                                >
                                    <PrayerMark state={state} size={GRID_MARK} />
                                </span>
                            );
                        })}
                    </React.Fragment>
                ))}
                <span className="zenith-prayer__grid-axis" style={{ gridRow: PRAYERS.length + 1 }}>
                    <span>{shortDate(series[0]?.date)}</span>
                    <span>{t('prayer.today')}</span>
                </span>
            </div>

            <div className="zenith-prayer__stats-line">
                {line.map((item) => (
                    <span key={item.key} className="zenith-prayer__stat">
                        <b>{item.value}</b> {t(`prayer.stats.${item.key}`)}
                    </span>
                ))}
            </div>
        </section>
    );
};
