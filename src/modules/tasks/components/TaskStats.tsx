import React, { useEffect, useMemo, useRef, useState, type FC } from 'react';
import type { Task } from '../../../store/taskSlice';
import { getTodayString } from '../../../core/dateUtils';
import { computeTaskStats, type HeatCell, type StatsRange } from '../services/taskStats';
import { TaskItem } from './TaskItem';
import { intlLocale, useTranslation, type Translator } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';

const RANGES: StatsRange[] = ['week', 'month', 'year', 'all'];

/** Tags listed; the rest are one "other" line. */
const TAGS_SHOWN = 6;

/** A heatmap column: an 11px cell and the 3px gap after it. */
const WEEK_PX = 14;

function heatLevel(count: number): number {
    if (count <= 0) return 0;
    if (count === 1) return 1;
    if (count <= 3) return 2;
    if (count <= 5) return 3;
    return 4;
}

interface TaskStatsProps {
    tasks: Task[];
}

/**
 * The tasks at a distance, for a week, a month, a year or all of them.
 *
 * Four figures first — how many were closed, how many days in a row, the
 * weekday most gets done on, how far from the deadlines — then the year of
 * completions, and under it what the closed ones were about, by tag, beside
 * the last of them.
 */
export const TaskStats: FC<TaskStatsProps> = ({ tasks }) => {
    const heatmapOn = useFeature('tasks.heatmap');
    const t = useTranslation();
    const [range, setRange] = useState<StatsRange>('month');
    const today = getTodayString();
    const stats = useMemo(() => computeTaskStats(tasks, today, range), [tasks, today, range]);
    const closed = range === 'all' ? stats.done : stats.completedInRange;

    const named = stats.closedByTag.filter((x) => x.tag);
    const tags = [
        ...named.slice(0, TAGS_SHOWN).map((x) => ({ label: `#${x.tag}`, count: x.count })),
        {
            label: t('tasks.stats.otherTags'),
            count: named.slice(TAGS_SHOWN).reduce((n, x) => n + x.count, 0),
        },
        {
            label: t('tasks.stats.untagged'),
            count: stats.closedByTag.find((x) => !x.tag)?.count ?? 0,
        },
    ].filter((x) => x.count > 0);
    const maxTag = Math.max(1, ...tags.map((x) => x.count));

    const offset = stats.avgOffsetDays;
    const number = new Intl.NumberFormat(intlLocale(t.locale), { maximumFractionDigits: 1 });
    const figures: Array<{ value: string; label: string }> = [
        { value: number.format(closed), label: t('tasks.stats.fig.closed') },
        {
            value: number.format(stats.streak),
            label: t.plural('tasks.stats.fig.streak', stats.streak),
        },
        ...(stats.bestWeekday !== null
            ? [
                  {
                      value: weekdayName(stats.bestWeekday, t),
                      label: t('tasks.stats.fig.weekday'),
                  },
              ]
            : []),
        ...(offset !== null
            ? [
                  {
                      value: number.format(Math.abs(offset)),
                      label: t(
                          `tasks.stats.fig.${offset > 0 ? 'late' : offset < 0 ? 'early' : 'onTime'}`
                      ),
                  },
              ]
            : []),
    ];

    return (
        <div className="zenith-trep">
            <div className="zenith-trep__head">
                <p className="zenith-trep__lead">
                    {t('tasks.stats.report.closed', {
                        period: t(`tasks.stats.report.period.${range}`),
                        // What was closed IN the period the sentence names —
                        // the all-time count read as "this week" otherwise.
                        done: closed,
                        total: stats.total,
                        progress: stats.total > 0 ? Math.round((closed / stats.total) * 100) : 0,
                    })}
                </p>
                <nav className="zenith-trep__range" aria-label={t('tasks.stats.range')}>
                    {RANGES.map((r) => (
                        <button
                            key={r}
                            type="button"
                            className={`zenith-btn zenith-btn--word ${range === r ? 'is-on' : ''}`}
                            aria-pressed={range === r}
                            onClick={() => setRange(r)}
                        >
                            {t(`tasks.stats.range.${r}`)}
                        </button>
                    ))}
                </nav>
            </div>

            <dl className="zenith-trep__figures">
                {figures.map(({ value, label }) => (
                    <div key={label} className="zenith-trep__figure">
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>

            {heatmapOn && (
                <section className="zenith-trep__section">
                    <h3 className="zenith-trep__title">{t('tasks.stats.year')}</h3>
                    <Heatmap cells={stats.heatmap} t={t} />
                </section>
            )}

            <div className="zenith-trep__pair">
                {tags.length > 0 && (
                    <section className="zenith-trep__section">
                        <h3 className="zenith-trep__title">{t('tasks.stats.byTag')}</h3>
                        <ol className="zenith-trep__tags">
                            {tags.map(({ label, count }) => (
                                <li key={label} className="zenith-trep__tag">
                                    <span className="zenith-trep__tag-label" title={label}>
                                        {label}
                                    </span>
                                    <span className="zenith-trep__tag-share" aria-hidden="true">
                                        <i style={{ width: `${(count / maxTag) * 100}%` }} />
                                    </span>
                                    <span className="zenith-trep__tag-count">{count}</span>
                                </li>
                            ))}
                        </ol>
                    </section>
                )}
                {stats.recent.length > 0 && (
                    <section className="zenith-trep__section zenith-trep__recent">
                        <h3 className="zenith-trep__title">{t('tasks.stats.recent')}</h3>
                        {stats.recent.map((task) => (
                            <TaskItem key={task.id} task={task} />
                        ))}
                    </section>
                )}
            </div>
        </div>
    );
};

/** "Thu", for a day of the week: the first of June 2026 was a Monday. */
function weekdayName(day: number, t: Translator): string {
    const tag = intlLocale(t.locale);
    const name = new Date(2026, 5, 7 + day)
        .toLocaleDateString(tag, { weekday: 'short' })
        .replace(/\.$/, '');
    return name.charAt(0).toLocaleUpperCase(tag) + name.slice(1);
}

/**
 * The year of completions, as many recent weeks as the width holds, with the
 * months named over the weeks they begin in.
 *
 * Measuring the width and dropping the oldest weeks keeps the newest one at
 * the right edge, always — a scroll that opened on the empty middle of the
 * year looked broken.
 */
const Heatmap: FC<{ cells: HeatCell[]; t: Translator }> = ({ cells, t }) => {
    const ref = useRef<HTMLDivElement>(null);
    const [weeks, setWeeks] = useState(53);

    useEffect(() => {
        const el = ref.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(([entry]) => {
            const fit = Math.floor((entry.contentRect.width + 3) / WEEK_PX);
            setWeeks(Math.max(8, Math.min(53, fit)));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const shown = cells.slice(-weeks * 7);
    const columns: HeatCell[][] = [];
    for (let i = 0; i < shown.length; i += 7) columns.push(shown.slice(i, i + 7));

    // A month is named over the first week that holds its first days.
    let lastMonth = '';
    const months = columns.map((week, i) => {
        const month = week[0]?.date.slice(0, 7) ?? '';
        if (month === lastMonth) return '';
        lastMonth = month;
        // The first column is usually mid-month; naming it would crowd the next.
        if (i === 0) return '';
        return new Date(`${month}-01T00:00:00`)
            .toLocaleDateString(intlLocale(t.locale), { month: 'short' })
            .replace(/\.$/, '');
    });

    return (
        <div className="zenith-heatmap" ref={ref}>
            {columns.map((week, wi) => (
                <div key={wi} className="zenith-heatmap__col">
                    <span className="zenith-heatmap__month">{months[wi]}</span>
                    {week.map((cell) => (
                        <div
                            key={cell.date}
                            className={`zenith-heatmap__cell zenith-heatmap__cell--l${heatLevel(cell.count)}`}
                            title={t('tasks.stats.cell', { date: cell.date, count: cell.count })}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
};
