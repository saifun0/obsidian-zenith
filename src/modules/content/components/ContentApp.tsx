import React, { useCallback, useEffect, useMemo, useState, type FC, type ReactNode } from 'react';
import { openNoteRepair } from './NoteRepairWindow';
import { Notice, Platform } from 'obsidian';
import { ArrowLeft, Plus } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useFeature } from '../../../core/useFeature';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useZenithStore } from '../../../store';
import { PageHead } from '../../../components/shared';
import { ICON } from '../../../components/shared/iconSize';
import { rollFigures } from '../../../components/shared/Rolling';
import { useHorizontalWheelRef } from '../../../components/shared/useHorizontalWheel';
import { SearchField } from '../../../components/ui/fields';
import { useLibraryItems } from '../useContentTypes';
import { kindName } from '../contentLabels';
import { computeContentStats } from '../services/contentStats';
import { ContentForm } from './ContentForm';
import { ContentGallery } from './ContentGallery';
import { ContentImportModal } from './ContentImportModal';
import { ContentStats } from './ContentStats';
import { LibraryFilter } from './LibraryFilter';
import { SeriesSuggestModal } from './SeriesSuggestModal';
import { useLibraryView, type LibraryLook } from './useLibraryView';

type Dialog =
    | { kind: 'add'; series?: { name: string; typeId: string } }
    | { kind: 'import' }
    | { kind: 'findSeries' };

/**
 * ContentApp — the library: the shelf, or how it has gone.
 *
 * Data is kept live by the DataService; this component only reads the store.
 */
export const ContentApp: FC = () => {
    const { plugin } = useApp();
    const t = useTranslation();
    const importOn = useFeature('content.import');
    const statsOn = useFeature('content.stats');
    const genreFilterOn = useFeature('content.genreFilter');
    const seriesOn = useFeature('content.series');
    const selectOn = useFeature('content.multiSelect');
    // Items of a switched-off type stay in the vault and out of every view here.
    const { items, types } = useLibraryItems();
    const loading = useZenithStore((s) => s.contentLoading);
    const setGenre = useZenithStore((s) => s.setContentGenreFilter);
    const view = useLibraryView(items);
    const typesRef = useHorizontalWheelRef();
    const phone = Platform.isPhone;

    const [statsOpen, setStatsOpen] = useState(false);
    const [selecting, setSelecting] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const stats = statsOn && statsOpen;

    // Asked for from outside the view: a command, the phone's "+".
    const request = useZenithStore((s) => s.contentRequest);
    const setRequest = useZenithStore((s) => s.setContentRequest);
    useEffect(() => {
        if (!request) return;
        setRequest(null);
        if (request === 'findSeries' && !seriesOn) return;
        setStatsOpen(false);
        setDialog({ kind: request });
    }, [request, setRequest, seriesOn]);

    // Selecting ends with its feature, so nothing is left without a way out.
    useEffect(() => {
        if (!selectOn) setSelecting(false);
    }, [selectOn]);

    const broken = useZenithStore((s) => s.brokenNotes);
    const reload = useCallback(() => plugin.dataService.reloadContent(), [plugin]);

    const lead = useMemo((): ReactNode => {
        const unread = broken.length > 0 && (
            <button
                type="button"
                className="zenith-btn zenith-btn--link zenith-btn--inline zenith-shelf__unread"
                onClick={() => openNoteRepair(plugin, broken[0].filePath)}
            >
                {t.plural('content.unread', broken.length)}
            </button>
        );
        if (items.length === 0) return unread || null;
        const count = (status: string) => items.filter((i) => i.status === status).length;
        const doing = count('in-progress');
        const done = count('completed');
        const rated = items.filter((i) => i.rating > 0);
        const score = rated.reduce((sum, i) => sum + i.rating, 0) / rated.length;
        const facts = [
            doing > 0 && t.plural('content.lead.doing', doing),
            done > 0 && t.plural('content.lead.done', done),
            rated.length > 0 &&
                t('content.lead.score', {
                    score: new Intl.NumberFormat(intlLocale(t.locale), {
                        maximumFractionDigits: 1,
                    }).format(score),
                }),
        ].filter((x): x is string => !!x);
        const said = rollFigures(
            facts.length > 0 ? facts.join(', ') : t.plural('content.lead.all', items.length)
        );
        return unread ? (
            <>
                {said}. {unread}
            </>
        ) : (
            said
        );
    }, [items, broken, plugin, t]);

    const statsLead = useMemo(() => {
        if (!stats) return null;
        const { finishedByMonth, avgDaysToFinish } = computeContentStats(items, Date.now());
        const year = finishedByMonth.reduce((n, m) => n + m.count, 0);
        return [
            t.plural('content.stats.lead', year),
            avgDaysToFinish != null &&
                t.plural('content.stats.leadDays', Math.max(1, Math.round(avgDaysToFinish))),
        ]
            .filter(Boolean)
            .join(', ');
    }, [stats, items, t]);

    const kinds = useMemo(() => {
        const of = (id: string) => items.filter((i) => i.type === id).length;
        const own = types.visible
            .map((type) => ({ id: type.id, name: kindName(t, type), count: of(type.id) }))
            // An empty one stays while it is the one chosen, or there would be
            // no seeing where you are.
            .filter((kind) => kind.count > 0 || kind.id === view.type);
        return own.length > 1 || view.type !== 'all'
            ? [{ id: 'all', name: t('content.kind.all'), count: items.length }, ...own]
            : [];
    }, [items, types, view.type, t]);

    const menu = [
        {
            id: 'look',
            label: t('content.look'),
            actions: stats
                ? []
                : (['covers', 'rows'] as const).map((look: LibraryLook) => ({
                      id: look,
                      title: t(`content.look.${look}`),
                      checked: view.look === look,
                      run: () => view.setLook(look),
                  })),
        },
        {
            id: 'more',
            actions: [
                phone && {
                    id: 'add',
                    title: t('content.addItem'),
                    icon: 'plus',
                    run: () => setDialog({ kind: 'add' }),
                },
                phone &&
                    !stats && {
                        id: 'search',
                        title: t('content.search'),
                        icon: 'search',
                        run: () => {
                            if (searchOpen) view.setSearch('');
                            setSearchOpen(!searchOpen);
                        },
                    },
                selectOn &&
                    !stats &&
                    items.length > 0 && {
                        id: 'select',
                        title: t('content.bulk.select'),
                        icon: 'check-square',
                        checked: selecting,
                        run: () => setSelecting(!selecting),
                    },
                statsOn && {
                    id: 'stats',
                    title: t(stats ? 'content.stats.back' : 'common.statistics'),
                    icon: stats ? 'library' : 'bar-chart-3',
                    run: () => setStatsOpen(!statsOpen),
                },
                seriesOn && {
                    id: 'series',
                    title: t('content.series.find'),
                    icon: 'layers',
                    run: () => setDialog({ kind: 'findSeries' }),
                },
                importOn && {
                    id: 'import',
                    title: t('content.import.title'),
                    icon: 'file-up',
                    run: () => setDialog({ kind: 'import' }),
                },
                {
                    id: 'refresh',
                    title: t('common.refresh'),
                    icon: 'rotate-cw',
                    disabled: loading,
                    run: () => void reload(),
                },
            ].filter((x) => !!x),
        },
    ];

    const searchField = (
        <SearchField
            className="zenith-shelf__search"
            value={view.search}
            onChange={view.setSearch}
            placeholder={t('content.searchPlaceholder')}
            autoFocus={phone}
        />
    );

    return (
        <div className="zenith-content">
            <PageHead
                title={t(stats ? 'content.stats.title' : 'content.title')}
                lead={stats ? statsLead : lead}
                menu={menu}
                more={t('content.menu')}
                main={
                    stats ? (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            onClick={() => setStatsOpen(false)}
                        >
                            <ArrowLeft size={ICON.sm} className="zenith-flip-rtl" />{' '}
                            {t('content.stats.back')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--cta"
                            onClick={() => setDialog({ kind: 'add' })}
                        >
                            <Plus size={ICON.sm} /> {t('content.addItem')}
                        </button>
                    )
                }
                tabs={
                    !stats && items.length > 0 ? (
                        <div className="zenith-shelf__bar">
                            <nav
                                className={phone ? 'zenith-shelf__kinds' : 'zenith-wordtabs'}
                                ref={typesRef}
                                aria-label={t('content.filterByType')}
                            >
                                {kinds.map((kind) => {
                                    const on = view.type === kind.id;
                                    return phone ? (
                                        <button
                                            key={kind.id}
                                            type="button"
                                            className={`zenith-chip ${on ? 'is-accent' : ''}`}
                                            aria-pressed={on}
                                            onClick={() => view.setType(kind.id)}
                                        >
                                            <span className="zenith-chip__text">{kind.name}</span>
                                        </button>
                                    ) : (
                                        <button
                                            key={kind.id}
                                            type="button"
                                            className={`zenith-wordtabs__tab ${on ? 'is-on' : ''}`}
                                            aria-pressed={on}
                                            onClick={() => view.setType(kind.id)}
                                        >
                                            {kind.name}
                                            <span className="zenith-wordtabs__count">
                                                {kind.count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </nav>
                            {!phone && (
                                <div className="zenith-shelf__tools">
                                    {searchField}
                                    <LibraryFilter items={items} view={view} />
                                </div>
                            )}
                        </div>
                    ) : undefined
                }
            />
            {phone && !stats && (searchOpen || view.search !== '') && searchField}

            {stats ? (
                <ContentStats
                    items={items}
                    types={types}
                    // Picking a genre out of the statistics is a request to see
                    // those items, so it hands the page back to the shelf.
                    onSelectGenre={
                        genreFilterOn
                            ? (genre) => {
                                  setGenre(genre);
                                  setStatsOpen(false);
                              }
                            : undefined
                    }
                    onOpen={(item) => {
                        useZenithStore.getState().setFocusContentId(item.id);
                        setStatsOpen(false);
                    }}
                />
            ) : (
                <ContentGallery
                    items={items}
                    types={types}
                    view={view}
                    loading={loading}
                    selecting={selecting}
                    onStopSelecting={() => setSelecting(false)}
                    onCreateInSeries={(name, typeId) =>
                        setDialog({ kind: 'add', series: { name, typeId } })
                    }
                />
            )}

            {dialog?.kind === 'add' && (
                <ContentForm
                    initialSeries={dialog.series?.name}
                    initialType={
                        dialog.series?.typeId ?? (view.type === 'all' ? undefined : view.type)
                    }
                    onCancel={() => setDialog(null)}
                    onCreated={async () => {
                        await reload();
                        new Notice(t('content.added'));
                    }}
                />
            )}
            {dialog?.kind === 'findSeries' && (
                <SeriesSuggestModal onClose={() => setDialog(null)} />
            )}
            {dialog?.kind === 'import' && importOn && (
                <ContentImportModal onClose={() => setDialog(null)} onImported={reload} />
            )}
        </div>
    );
};
