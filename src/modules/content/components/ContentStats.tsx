import React, { useMemo, type CSSProperties, type FC } from 'react';
import { useFeature } from '../../../core/useFeature';
import type { ContentItem } from '../../../store/contentSlice';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { Dashes } from '../../../components/shared/Dashes';
import { Meter } from '../../../components/shared/Meter';
import { computeContentStats } from '../services/contentStats';
import type { ChallengeProgress } from '../services/challenge';
import { kindName } from '../contentLabels';
import { useChallenge } from '../useChallenge';
import type { LibraryTypes } from '../useContentTypes';

interface ContentStatsProps {
    items: ContentItem[];
    types: LibraryTypes;
    /** Clicking a genre asks the library to show it. */
    onSelectGenre?: (genre: string) => void;
    onOpen: (item: ContentItem) => void;
}

const DAY_MS = 86_400_000;
/** Rows in a column: past them it is a table, not a glance. */
const ROWS = 6;

/**
 * ContentStats — the library at a distance: four figures, the months it was
 * finished in, the year's goals, what it is made of, and what has gone quiet.
 *
 * Only dates the items record count in time — see `computeContentStats`.
 */
export const ContentStats: FC<ContentStatsProps> = ({ items, types, onSelectGenre, onOpen }) => {
    const t = useTranslation();
    const challengeOn = useFeature('content.challenge');
    const challenge = useChallenge();

    // Read here rather than inside the service, which keeps that one testable.
    const now = Date.now();
    const stats = useMemo(() => computeContentStats(items, now), [items, now]);

    const byType = useMemo(
        () =>
            Object.entries(stats.byType)
                .map(([id, count]) => ({ type: types.typeOf(id), count }))
                .sort((a, b) => b.count - a.count)
                .slice(0, ROWS),
        [stats.byType, types]
    );
    const monthName = useMemo(
        () => new Intl.DateTimeFormat(intlLocale(t.locale), { month: 'short' }),
        [t.locale]
    );
    const number = useMemo(
        () => new Intl.NumberFormat(intlLocale(t.locale), { maximumFractionDigits: 1 }),
        [t.locale]
    );
    const most = Math.max(1, ...stats.finishedByMonth.map((m) => m.count));
    const year = stats.finishedByMonth.reduce((n, m) => n + m.count, 0);

    const pace = (p: ChallengeProgress) => {
        if (p.pace.status === 'done') return t('content.challenge.done');
        const off = Math.round(Math.abs(p.pace.delta));
        return p.pace.status === 'onTrack' || off === 0
            ? t('content.challenge.onTrack')
            : t(`content.challenge.${p.pace.status}`, { count: off });
    };

    const figures = [
        { id: 'all', value: items.length, text: t('content.stats.figure.all') },
        { id: 'year', value: year, text: t('content.stats.figure.year') },
        stats.avgRating > 0 && {
            id: 'score',
            value: number.format(stats.avgRating),
            text: t('content.stats.figure.score'),
        },
        stats.stalled.length > 0 && {
            id: 'quiet',
            value: stats.stalled.length,
            text: t('content.stats.figure.quiet'),
        },
    ].filter((x) => !!x);

    return (
        <div className="zenith-cstats">
            <div className="zenith-cstats__figures">
                {figures.map((f) => (
                    <div key={f.id}>
                        <b>{f.value}</b>
                        <span>{f.text}</span>
                    </div>
                ))}
            </div>

            {year > 0 && (
                <section>
                    <h2>{t('content.stats.finishedByMonth')}</h2>
                    <ol className="zenith-cstats__months">
                        {stats.finishedByMonth.map((m, i) => {
                            const [y, month] = m.month.split('-').map(Number);
                            const name = monthName.format(new Date(y, month - 1, 1));
                            return (
                                <li
                                    key={m.month}
                                    className={
                                        i === stats.finishedByMonth.length - 1 ? 'is-now' : undefined
                                    }
                                    title={`${name} ${y}: ${m.count}`}
                                >
                                    <span>{m.count || ''}</span>
                                    <i
                                        style={
                                            { '--share': m.count / most, '--at': i } as CSSProperties
                                        }
                                    />
                                    <small>{name}</small>
                                </li>
                            );
                        })}
                    </ol>
                </section>
            )}

            <div className="zenith-cstats__columns">
                {challengeOn && challenge.length > 0 && (
                    <section>
                        <h2>{t('content.stats.goals')}</h2>
                        {challenge.map((p) => (
                            <div key={p.typeId} className="zenith-cstats__goal">
                                <span>{kindName(t, types.typeOf(p.typeId))}</span>
                                <em>
                                    {t('content.series.of', { index: p.done, total: p.target })},{' '}
                                    {pace(p)}
                                </em>
                                <Dashes done={p.done} total={p.target} />
                            </div>
                        ))}
                    </section>
                )}
                {stats.topGenres.length > 0 && (
                    <section>
                        <h2>{t('content.stats.topGenres')}</h2>
                        {stats.topGenres.slice(0, ROWS).map((g) => {
                            const line = (
                                <>
                                    <span>{g.genre}</span>
                                    <Meter
                                        percent={(g.count / stats.topGenres[0].count) * 100}
                                        size="xs"
                                        color="var(--zenith-text-muted)"
                                    />
                                    <b>{g.count}</b>
                                </>
                            );
                            return onSelectGenre ? (
                                <button
                                    type="button"
                                    key={g.genre}
                                    className="zenith-btn zenith-btn--word zenith-cstats__line"
                                    title={t('content.filterByGenre', { genre: g.genre })}
                                    onClick={() => onSelectGenre(g.genre)}
                                >
                                    {line}
                                </button>
                            ) : (
                                <div key={g.genre} className="zenith-cstats__line">
                                    {line}
                                </div>
                            );
                        })}
                    </section>
                )}
                {byType.length > 1 && (
                    <section>
                        <h2>{t('content.stats.byType')}</h2>
                        {byType.map(({ type, count }) => (
                            <div key={type.id} className="zenith-cstats__line">
                                <span>{kindName(t, type)}</span>
                                <Meter
                                    percent={(count / byType[0].count) * 100}
                                    size="xs"
                                    color="var(--zenith-text-muted)"
                                />
                                <b>{count}</b>
                            </div>
                        ))}
                    </section>
                )}
                {stats.stalled.length > 0 && (
                    <section>
                        <h2>{t('content.stats.stalled')}</h2>
                        {stats.stalled.slice(0, ROWS).map((i) => (
                            <button
                                key={i.id}
                                type="button"
                                className="zenith-btn zenith-btn--word zenith-cstats__quiet"
                                onClick={() => onOpen(i)}
                            >
                                <span>{i.title}</span>
                                <em>
                                    {t.plural(
                                        'content.stats.daysIdle',
                                        Math.floor((now - (i.updatedAt ?? now)) / DAY_MS)
                                    )}
                                </em>
                            </button>
                        ))}
                    </section>
                )}
            </div>
        </div>
    );
};
