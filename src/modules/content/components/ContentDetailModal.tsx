import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Notice, Platform } from 'obsidian';
import { MoreHorizontal } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig, ContentFieldId } from '../../../core/contentTypes';
import type { ContentStatus } from '../../../core/constants';
import { useZenithStore } from '../../../store';
import { useApp } from '../../../context/AppContext';
import { useFeature } from '../../../core/useFeature';
import { confirmDelete } from '../../../core/ConfirmModal';
import { showMenuAt } from '../../../core/menuAt';
import { getTodayString } from '../../../core/dateUtils';
import { useTranslation } from '../../../core/i18n';
import { openFileAtLine } from '../../../core/openInVault';
import { ICON } from '../../../components/shared/iconSize';
import { Modal } from '../../../components/shared/Modal';
import { Segmented } from '../../../components/shared/Segmented';
import { StarRating } from '../../../components/shared/StarRating';
import { ContentWriter } from '../services/contentWriter';
import { setItemsSeries, setItemStatus } from '../services/contentActions';
import { daysBetween, type ContentDates } from '../services/contentDates';
import {
    DEFAULT_PROGRESS_UNIT,
    progressPercent,
    statusForProgress,
    type ProgressValue,
} from '../services/progress';
import { tellItemProgress } from '../services/progressEvents';
import { readingsOf, transitionFor } from '../services/readings';
import { partsOf, seriesKey } from '../services/series';
import { longDate, statusLabel, unitOne } from '../contentLabels';
import { CoverArt } from './CoverArt';
import { ItemHeart } from './FavoriteHeart';
import { ProgressFigures } from './ProgressFigures';
import { askSeriesName } from './seriesPrompt';

interface ContentDetailModalProps {
    item: ContentItem;
    type: ContentTypeConfig;
    onClose: () => void;
    /** Open the series this item is a part of, by its key. Absent with series off. */
    onOpenSeries?: (key: string) => void;
}

/** Characters of synopsis to show before folding the rest behind a toggle. */
const DESC_CLAMP = 320;

/** How long to sit on rapid progress clicks before writing to disk. */
const PROGRESS_WRITE_DELAY = 600;

/** What a progress write puts in the note. */
interface PendingValues {
    progress: ProgressValue;
    status: ContentStatus;
    dates: ContentDates & { readings?: string[] };
}

/** The road most things take; the other two statuses are in the "…" menu. */
const ROAD: readonly ContentStatus[] = ['backlog', 'in-progress', 'completed'];

/**
 * ContentDetailModal — one item: its cover, where it stands, how far in, what
 * it was worth, and what the note says of it.
 *
 * Edits are optimistic: local state updates immediately, the store is patched,
 * and only then does the file get written. That matters because writing the
 * note fires a vault event which re-parses the folder and hands this component
 * a *new* item object a moment later — without the local mirror, every single
 * edit visibly reset the modal. Progress writes are additionally debounced so
 * holding "+1" produces one file write, not ten.
 */
export const ContentDetailModal: React.FC<ContentDetailModalProps> = ({
    item,
    type,
    onClose,
    onOpenSeries,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const genreFilterOn = useFeature('content.genreFilter');
    const readingsOn = useFeature('content.readings');
    const updateItemRating = useZenithStore((s) => s.updateItemRating);
    const patchContentItem = useZenithStore((s) => s.patchContentItem);
    const setContentGenreFilter = useZenithStore((s) => s.setContentGenreFilter);
    const library = useZenithStore((s) => s.contentItems);

    /** Where this item stands in its series: "3 of 11". */
    const series = useMemo(() => {
        if (!onOpenSeries || !item.series?.trim()) return null;
        const key = seriesKey(item.series);
        const parts = partsOf(library, key);
        return { key, index: parts.findIndex((p) => p.id === item.id) + 1, total: parts.length };
    }, [onOpenSeries, item.series, item.id, library]);

    const putInSeries = async () => {
        const name = await askSeriesName(app, t, item.series ?? '');
        if (!name) return;
        try {
            await setItemsSeries(app, [item], name);
        } catch (err) {
            console.error('Zenith: Failed to set series:', err);
            new Notice(t('content.error.series'));
        }
    };

    // Local mirror so the modal reflects edits without waiting for a re-parse.
    const [rating, setRating] = useState(item.rating);
    const [status, setStatus] = useState<ContentStatus>(item.status);
    const [dates, setDates] = useState<ContentDates & { readings?: string[] }>({
        started: item.started,
        finished: item.finished,
        readings: item.readings,
    });
    const [progress, setProgress] = useState<ProgressValue>({
        current: item.progressCurrent ?? 0,
        total: item.progressTotal,
    });
    const [busy, setBusy] = useState(false);
    const [showFullDesc, setShowFullDesc] = useState(false);

    const writer = useRef(new ContentWriter(app));
    const progressTimer = useRef<number | null>(null);
    // Freshest values, for the debounced writer to read at fire time.
    const pending = useRef({ progress, status, dates });
    pending.current = { progress, status, dates };

    // Re-sync when a *different* item is shown (the modal instance is reused
    // between cards). Keyed on id, not on the values, so the re-parse triggered
    // by our own write can't clobber an edit that hasn't been flushed yet.
    const [shownId, setShownId] = useState(item.id);
    if (shownId !== item.id) {
        setShownId(item.id);
        setRating(item.rating);
        setStatus(item.status);
        setDates({ started: item.started, finished: item.finished, readings: item.readings });
        setProgress({ current: item.progressCurrent ?? 0, total: item.progressTotal });
        setShowFullDesc(false);
    }

    /**
     * The progress write still waiting, and WHOSE it is.
     *
     * The modal is reused between cards, so "the freshest values" and "the
     * note to write them to" can belong to different items: switching cards
     * inside the delay used to write the new card's progress, status and
     * dates into the old card's note. The write carries its own path, and
     * only takes fresher values while its item is still the one shown.
     */
    const pendingWrite = useRef<{ id: string; path: string; values: PendingValues } | null>(null);
    if (shownId === item.id && pendingWrite.current?.id === item.id) {
        pendingWrite.current.values = { progress, status, dates };
    }

    const shows = (f: ContentFieldId) => type.fields.includes(f);
    const unit = type.progressUnit || DEFAULT_PROGRESS_UNIT;

    const persistRating = async (value: number) => {
        setRating(value);
        updateItemRating(item.id, value);
        try {
            await writer.current.setRating(item.filePath, value);
        } catch (err) {
            console.error('Zenith: Failed to save rating:', err);
            new Notice(t('content.error.rating'));
        }
    };

    const persistStatus = async (value: ContentStatus) => {
        setStatus(value);
        // Mirror the date stamps locally too, so the "started / finished" row
        // updates with the dropdown rather than a re-parse later.
        const patch = transitionFor(value, pending.current.dates, getTodayString(), readingsOn);
        if (patch) setDates((d) => ({ ...d, ...patch }));
        patchContentItem(item.id, { status: value, ...(patch ?? {}) });
        try {
            await setItemStatus(app, item, value);
        } catch (err) {
            console.error('Zenith: Failed to save status:', err);
            new Notice(t('content.error.status'));
        }
    };

    const flushProgress = useCallback(async () => {
        const write = pendingWrite.current;
        pendingWrite.current = null;
        if (!write) return;
        const { progress: p, status: s, dates: d } = write.values;
        try {
            await writer.current.patch(write.path, {
                progress: p.current > 0 ? p.current : undefined,
                progressTotal: p.total && p.total > 0 ? p.total : undefined,
                status: s,
                // Spread last: an undefined date here means "clear the key",
                // which is what going back to the backlog has to do.
                ...d,
            });
        } catch (err) {
            console.error('Zenith: Failed to save progress:', err);
            new Notice(t('content.error.progress'));
        }
    }, [t]);

    const changeProgress = (next: ProgressValue) => {
        tellItemProgress(item, progress.current, next.current);
        setProgress(next);
        // Finishing the last episode moves the item to Completed on its own —
        // and that transition earns its date stamp exactly like a manual one.
        const nextStatus = statusForProgress(next, status);
        let datePatch: ContentDates | null = null;
        if (nextStatus !== status) {
            setStatus(nextStatus);
            const patch = transitionFor(
                nextStatus,
                pending.current.dates,
                getTodayString(),
                readingsOn
            );
            if (patch) setDates((d) => ({ ...d, ...patch }));
            datePatch = patch;
        }

        pendingWrite.current = {
            id: item.id,
            path: item.filePath,
            values: {
                progress: next,
                status: nextStatus,
                dates: { ...pending.current.dates, ...(datePatch ?? {}) },
            },
        };

        patchContentItem(item.id, {
            progressCurrent: next.current,
            progressTotal: next.total,
            status: nextStatus,
            ...(datePatch ?? {}),
        });

        if (progressTimer.current) window.clearTimeout(progressTimer.current);
        progressTimer.current = window.setTimeout(() => {
            // Cleared before the write so closing the modal afterwards doesn't
            // flush the same values a second time.
            progressTimer.current = null;
            void flushProgress();
        }, PROGRESS_WRITE_DELAY);
    };

    // Never lose a pending progress write when the modal closes, or moves
    // on to another card: it is written now, to its own note.
    useEffect(
        () => () => {
            if (progressTimer.current) {
                window.clearTimeout(progressTimer.current);
                progressTimer.current = null;
                void flushProgress();
            }
        },
        [item.id, flushProgress]
    );

    const remove = async () => {
        if (busy) return;
        // The note goes to the vault's trash, so this is a reassurance rather
        // than a last warning.
        if (!(await confirmDelete(app, t('content.detail.deleteConfirm', { title: item.title }))))
            return;
        setBusy(true);
        try {
            if (await writer.current.deleteItem(item.filePath)) onClose();
            else new Notice(t('content.error.delete'));
        } catch (err) {
            console.error('Zenith: Failed to delete item:', err);
            new Notice(t('content.error.delete'));
        } finally {
            setBusy(false);
        }
    };

    const day = (iso?: string) => (iso ? longDate(t, iso) : '…');
    const span = daysBetween(dates.started, dates.finished);
    const readings = readingsOf(dates);
    const descTruncated = (item.description?.length ?? 0) > DESC_CLAMP;
    const genres = (shows('genres') && item.genres) || [];
    const statuses = ROAD.includes(status) ? ROAD : [...ROAD, status];

    const openMenu = (e: React.MouseEvent) => {
        const menu = new Menu();
        for (const [s, icon] of [
            ['on-hold', 'pause'],
            ['dropped', 'x'],
        ] as const) {
            menu.addItem((mi) =>
                mi
                    .setTitle(statusLabel(t, s, item.type))
                    .setIcon(icon)
                    .setChecked(status === s)
                    .onClick(() => void persistStatus(s))
            );
        }
        menu.addSeparator();
        if (onOpenSeries) {
            menu.addItem((mi) =>
                mi
                    .setTitle(t('content.series.putIn'))
                    .setIcon('layers')
                    .onClick(() => void putInSeries())
            );
        }
        menu.addItem((mi) =>
            mi
                .setTitle(t('content.detail.delete'))
                .setIcon('trash-2')
                .setDisabled(busy)
                .onClick(() => void remove())
        );
        showMenuAt(menu, e);
    };

    const marks = (
        <span className="zenith-entry__marks">
            <ItemHeart item={item} size={ICON.lg} />
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                aria-label={t('content.menu')}
                title={t('content.menu')}
                onClick={openMenu}
            >
                <MoreHorizontal size={ICON.md} />
            </button>
        </span>
    );

    const when = [
        dates.started && t('content.detail.started', { date: day(dates.started) }),
        dates.finished && t('content.detail.finished', { date: day(dates.finished) }),
        span != null && readings.length < 2 && t.plural('content.detail.tookDays', span),
    ]
        .filter(Boolean)
        .join(', ');

    return (
        <Modal
            title={item.title}
            header={
                <div className="zenith-psheet__bar">
                    <h2 className="zenith-tsheet__bartitle">{type.label}</h2>
                    {marks}
                </div>
            }
            onClose={onClose}
            size="lg"
            className="zenith-ttask-dialog zenith-entry-dialog"
            quietStart
            footer={
                <>
                    <span className="zenith-entry__when">{when}</span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline"
                        onClick={() => {
                            void openFileAtLine(app, item.filePath);
                            onClose();
                        }}
                    >
                        {t('common.openNote')}
                    </button>
                </>
            }
        >
            <div className="zenith-entry">
                <CoverArt
                    item={item}
                    percent={
                        shows('progress') && status !== 'completed'
                            ? progressPercent(progress)
                            : null
                    }
                />

                <div className="zenith-entry__name">
                    <h2 dir="auto">{item.title}</h2>
                    <p>
                        {[type.label, shows('creator') && item.creator, shows('year') && item.year]
                            .filter(Boolean)
                            .join(', ')}
                    </p>
                    {!!item.aliases?.length && (
                        <p className="zenith-entry__aliases">{item.aliases.join(', ')}</p>
                    )}
                </div>

                <div className="zenith-entry__controls">
                    <Segmented
                        label={t('content.form.status')}
                        options={statuses.map((s) => ({
                            id: s,
                            label: statusLabel(t, s, item.type),
                        }))}
                        value={status}
                        onChange={(s) => void persistStatus(s)}
                    />
                    {shows('progress') && (
                        <ProgressFigures
                            value={progress}
                            onChange={changeProgress}
                            unit={unit}
                            one={unitOne(t, type)}
                        />
                    )}
                    {shows('rating') && (
                        <div className="zenith-entry__score">
                            <StarRating
                                value={rating}
                                whole
                                size={Platform.isPhone ? 24 : ICON.lg}
                                onChange={(v) => void persistRating(v)}
                                ariaLabel={t('content.form.rating')}
                            />
                            <span>
                                {rating > 0
                                    ? t('content.detail.score', { score: rating })
                                    : t('content.detail.noScore')}
                            </span>
                        </div>
                    )}
                </div>

                {(genres.length > 0 || series || item.tags.length > 0 || readings.length > 1) && (
                    <dl className="zenith-entry__facts">
                        {genres.length > 0 && (
                            <div>
                                <dt>{t('content.form.genres')}</dt>
                                <dd>
                                    {genres.map((g) =>
                                        // The most natural way to ask "what else
                                        // like this do I have".
                                        genreFilterOn ? (
                                            <button
                                                type="button"
                                                key={g}
                                                className="zenith-btn zenith-btn--word"
                                                title={t('content.filterByGenre', { genre: g })}
                                                onClick={() => {
                                                    setContentGenreFilter(g);
                                                    onClose();
                                                }}
                                            >
                                                {g}
                                            </button>
                                        ) : (
                                            <span key={g}>{g}</span>
                                        )
                                    )}
                                </dd>
                            </div>
                        )}
                        {series && onOpenSeries && (
                            <div>
                                <dt>{t('content.series.label')}</dt>
                                <dd>
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--word"
                                        onClick={() => onOpenSeries(series.key)}
                                    >
                                        {item.series}
                                        {series.total > 1 &&
                                            `, ${t('content.series.of', { index: series.index, total: series.total })}`}
                                    </button>
                                </dd>
                            </div>
                        )}
                        {shows('tags') && item.tags.length > 0 && (
                            <div>
                                <dt>{t('content.form.tags')}</dt>
                                <dd>
                                    {item.tags.map((tag) => (
                                        <span key={tag}>#{tag}</span>
                                    ))}
                                </dd>
                            </div>
                        )}
                        {/* Every reading, once there is more than one: the history
                            the two dates below can only summarise. */}
                        {readings.length > 1 && (
                            <div>
                                <dt>{t('content.detail.readings')}</dt>
                                <dd className="is-lines">
                                    {readings.map((r, i) => (
                                        <span key={i}>
                                            {r.end
                                                ? t('content.detail.readingSpan', {
                                                      from: day(r.start),
                                                      to: day(r.end),
                                                  })
                                                : t('content.detail.readingOpen', {
                                                      date: day(r.start),
                                                  })}
                                        </span>
                                    ))}
                                </dd>
                            </div>
                        )}
                    </dl>
                )}

                {shows('description') && item.description && (
                    // A synopsis is a paragraph; a review written into the note
                    // can be pages.
                    <div className="zenith-entry__text">
                        <p>
                            {descTruncated && !showFullDesc
                                ? `${item.description.slice(0, DESC_CLAMP).trimEnd()}…`
                                : item.description}
                        </p>
                        {descTruncated && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--link"
                                onClick={() => setShowFullDesc((v) => !v)}
                            >
                                {t(showFullDesc ? 'common.showLess' : 'common.showMore')}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </Modal>
    );
};
