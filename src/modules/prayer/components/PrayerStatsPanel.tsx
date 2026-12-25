import React, { useMemo, useState, type CSSProperties, type FC } from 'react';
import { X } from 'lucide-react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling } from '../../../components/shared/Rolling';
import { isoToDate } from '../../journal/services/journalDates';
import { yearMonths } from '../../journal/components/YearPixels';
import { PRAYERS, isPerformed } from '../prayerConfig';
import { recentDays, yearCount, type PrayerDay, type PrayerStatsResult } from '../prayerStats';
import { PrayerMark, type MarkState } from './PrayerMark';

interface PrayerStatsPanelProps {
    stats: PrayerStatsResult;
    days: Map<string, PrayerDay>;
    today: string;
    /** The day loaded into the list, so the strip can show where you are. */
    selected: string;
    onSelect: (iso: string) => void;
}

/**
 * A mark in the prayer-by-day grid, in px. Not an icon: a status shape, thirty
 * of them across a column.
 */
const GRID_MARK = 9;

const percent = (value: number): string => `${Math.round(value * 100)}%`;

/**
 * How it has been going: the last thirty days prayer by prayer, or the year a
 * dot a day. One figure carries the answer, the marks carry the shape. Every
 * day in either is a button that loads it into the list, because a gap is
 * exactly the day you came looking for.
 */
export const PrayerStatsPanel: FC<PrayerStatsPanelProps> = (props) => {
    const { stats, days, today } = props;
    const t = useTranslation();
    const [year, setYear] = useState(false);
    const inYear = useMemo(() => yearCount(days, today), [days, today]);

    const performed = year ? inYear.performed : stats.counts.performed;
    const total = (year ? inYear.days : stats.windowDays) * PRAYERS.length;

    return (
        <section className="zenith-prayer__stats">
            <header>
                <h2 className="zenith-prayer__section-title">
                    {year
                        ? today.slice(0, 4)
                        : t('prayer.stats.window', { count: stats.windowDays })}
                </h2>
                <div className="zenith-wordtabs" role="group" aria-label={t('prayer.stats.range')}>
                    {[false, true].map((on) => (
                        <button
                            key={String(on)}
                            type="button"
                            className={`zenith-btn zenith-btn--word ${on === year ? 'is-on' : ''}`}
                            aria-pressed={on === year}
                            onClick={() => setYear(on)}
                        >
                            {t(on ? 'prayer.stats.year' : 'prayer.stats.month')}
                        </button>
                    ))}
                </div>
            </header>
            <p className="zenith-prayer__stats-head">
                <Rolling value={performed} />
                <span>{t('prayer.performedOf', { total })}</span>
            </p>

            {year ? <YearDots {...props} /> : <MonthGrid {...props} />}

            <div className="zenith-prayer__legend">
                {year ? (
                    <span>{t.plural('prayer.stats.full', inYear.complete)}</span>
                ) : (
                    <>
                        <span>
                            <PrayerMark state="ontime" size={GRID_MARK} />
                            {t('prayer.legend.ontime', { value: percent(stats.punctuality) })}
                        </span>
                        <span>
                            <PrayerMark state="late" size={GRID_MARK} />
                            {t('prayer.legend.late', { value: stats.counts.late })}
                        </span>
                        <span>
                            <X size={ICON.xs} />
                            {t('prayer.legend.missed', { value: stats.counts.missed })}
                        </span>
                        <span className="is-faint">{t('prayer.legend.none')}</span>
                        <span className="is-faint">
                            {t.plural('prayer.stats.full', stats.completeDays)},{' '}
                            {t('prayer.stats.best', { count: stats.longestStreak })}
                        </span>
                    </>
                )}
            </div>
        </section>
    );
};

/** Prayer by day: a row per prayer, a column per day, the list's own marks. */
const MonthGrid: FC<PrayerStatsPanelProps> = ({ stats, days, today, selected, onSelect }) => {
    const t = useTranslation();
    const series = useMemo(
        () => recentDays(days, today, stats.windowDays),
        [days, today, stats.windowDays]
    );
    return (
        <div
            className="zenith-prayer__grid"
            style={{ '--zp-days': series.length } as CSSProperties}
        >
            {series.map((day, i) => (
                <button
                    key={day.date}
                    type="button"
                    className={`zenith-prayer__grid-day ${day.date === selected ? 'is-selected' : ''}`}
                    style={{ gridColumn: i + 2 }}
                    onClick={() => onSelect(day.date)}
                    aria-current={day.date === selected ? 'date' : undefined}
                    title={dayTitle(t, day)}
                    aria-label={dayTitle(t, day)}
                />
            ))}
            {PRAYERS.map((id, row) => (
                <React.Fragment key={id}>
                    <span className="zenith-prayer__grid-label" style={{ gridRow: row + 1 }}>
                        {t(`prayer.${id}`)}
                    </span>
                    {series.map((day, i) => {
                        // Not answered is a dot here: a grid of dashed rings
                        // would be louder than the answers.
                        const state: MarkState = day.statuses[id] ?? 'future';
                        return (
                            <span
                                key={day.date}
                                className="zenith-prayer__grid-cell"
                                style={{ gridRow: row + 1, gridColumn: i + 2 }}
                            >
                                <PrayerMark state={state} size={GRID_MARK} />
                            </span>
                        );
                    })}
                </React.Fragment>
            ))}
        </div>
    );
};

/** The year, a dot a day: the more of the five, the larger. */
const YearDots: FC<PrayerStatsPanelProps> = ({ days, today, selected, onSelect }) => {
    const t = useTranslation();
    const year = Number(today.slice(0, 4));
    const monthName = new Intl.DateTimeFormat(intlLocale(t.locale), { month: 'short' });
    return (
        <div className="zenith-jyear__grid" role="grid" aria-label={String(year)}>
            {yearMonths(year).map((dates, m) => (
                <div className="zenith-jyear__row" role="row" key={m}>
                    <span className="zenith-jyear__month" aria-hidden="true">
                        {monthName
                            .format(new Date(year, m, 1))
                            .replace(/\.$/, '')
                            .slice(0, 6)}
                    </span>
                    {dates.map((date) => {
                        const day = days.get(date);
                        const done = day
                            ? PRAYERS.filter((id) => isPerformed(day.statuses[id])).length
                            : 0;
                        const label = day ? dayTitle(t, day) : date;
                        return (
                            <button
                                key={date}
                                type="button"
                                role="gridcell"
                                className={[
                                    'zenith-jyear__px',
                                    done ? 'is-filled' : '',
                                    date > today ? 'is-future' : '',
                                    date === selected ? 'is-selected' : '',
                                    date === today ? 'is-today' : '',
                                ]
                                    .filter(Boolean)
                                    .join(' ')}
                                style={
                                    done
                                        ? ({
                                              '--jyear-color': 'var(--zp-done)',
                                              '--jyear-strength': done / PRAYERS.length,
                                          } as CSSProperties)
                                        : undefined
                                }
                                title={label}
                                aria-label={label}
                                aria-selected={date === selected}
                                onClick={() => onSelect(date)}
                            />
                        );
                    })}
                </div>
            ))}
        </div>
    );
};

function dayTitle(t: ReturnType<typeof useTranslation>, day: PrayerDay): string {
    const date = isoToDate(day.date).toLocaleDateString(intlLocale(t.locale), {
        day: 'numeric',
        month: 'long',
    });
    const done = PRAYERS.filter((id) => isPerformed(day.statuses[id])).length;
    return `${date}, ${t('prayer.done', { done, total: PRAYERS.length })}`;
}
