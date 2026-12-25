import React, { useMemo, type FC, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import { useTranslation } from '../../../core/i18n';
import { ICON } from '../../../components/shared/iconSize';
import { Popover, usePopover } from '../../../components/shared/Popover';
import { Switch } from '../../../components/shared/Switch';
import { STATUS_ORDER, statusLabel } from '../contentLabels';
import { SORTS, type LibraryView } from './useLibraryView';

/** Genres offered; the rest are found by the search. */
const GENRES = 8;

/**
 * The library's one filter: the status, the order, the favourites, the genre.
 * It was five controls in a row, most of them never touched.
 *
 * `quiet` is the phone's: a word beside the shelf's name, saying the order.
 */
export const LibraryFilter: FC<{ items: ContentItem[]; view: LibraryView; quiet?: boolean }> = ({
    items,
    view,
    quiet,
}) => {
    const t = useTranslation();
    const pop = usePopover();

    const scope = useMemo(
        () => (view.type === 'all' ? items : items.filter((i) => i.type === view.type)),
        [items, view.type]
    );
    const genres = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of scope) {
            for (const g of item.genres ?? []) counts.set(g, (counts.get(g) ?? 0) + 1);
        }
        const top = [...counts]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, GENRES)
            .map(([g]) => g);
        return view.genre && !top.includes(view.genre) ? [view.genre, ...top] : top;
    }, [scope, view.genre]);

    const chip = (key: string, on: boolean, text: ReactNode, onClick: () => void) => (
        <button
            key={key}
            type="button"
            className={`zenith-chip ${on ? 'is-accent' : ''}`}
            aria-pressed={on}
            onClick={onClick}
        >
            <span className="zenith-chip__text">{text}</span>
        </button>
    );

    const Arrow = view.desc ? ArrowDown : ArrowUp;
    return (
        <>
            {quiet ? (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-shelf__order"
                    onClick={pop.toggle}
                    {...pop.anchorProps}
                >
                    {t(`content.order.${view.sort}`)}
                    {view.filters > 0 && ` (${view.filters})`}
                    <ChevronDown size={ICON.sm} />
                </button>
            ) : (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline"
                    onClick={pop.toggle}
                    {...pop.anchorProps}
                >
                    <SlidersHorizontal size={ICON.sm} /> {t('content.filter')}
                    {view.filters > 0 && (
                        <span className="zenith-shelf__filters">{view.filters}</span>
                    )}
                </button>
            )}
            <Popover
                anchor={pop.anchor}
                open={pop.open}
                onClose={pop.close}
                width={320}
                height={420}
                align="end"
                role="dialog"
                label={t('content.filter')}
                className="zenith-libfilter"
            >
                <section>
                    <h3>{t('content.form.status')}</h3>
                    <div className="zenith-libfilter__chips">
                        {chip('all', view.status === 'all', t('common.all'), () =>
                            view.setStatus('all')
                        )}
                        {STATUS_ORDER.map((status) => {
                            const count = scope.filter((i) => i.status === status).length;
                            if (count === 0 && view.status !== status) return null;
                            return chip(
                                status,
                                view.status === status,
                                <>
                                    {statusLabel(
                                        t,
                                        status,
                                        view.type === 'all' ? undefined : view.type
                                    )}{' '}
                                    <small>{count}</small>
                                </>,
                                () => view.setStatus(view.status === status ? 'all' : status)
                            );
                        })}
                    </div>
                </section>
                <section>
                    <h3>{t('content.order')}</h3>
                    <div className="zenith-libfilter__chips">
                        {SORTS.map((key) =>
                            chip(
                                key,
                                view.sort === key,
                                <>
                                    {t(`content.sort.${key}`)}
                                    {view.sort === key && (
                                        <Arrow size={ICON.xs} aria-hidden="true" />
                                    )}
                                </>,
                                () => view.sortBy(key)
                            )
                        )}
                    </div>
                </section>
                {view.genreFilterOn && genres.length > 0 && (
                    <section>
                        <h3>{t('content.form.genres')}</h3>
                        <div className="zenith-libfilter__chips">
                            {genres.map((g) =>
                                chip(g, view.genre === g, g, () =>
                                    view.setGenre(view.genre === g ? null : g)
                                )
                            )}
                        </div>
                    </section>
                )}
                <div className="zenith-libfilter__switch">
                    {t('content.favorite.filter')}
                    <Switch
                        checked={view.favorites}
                        onChange={view.setFavorites}
                        label={t('content.favorite.filter')}
                    />
                </div>
            </Popover>
        </>
    );
};
