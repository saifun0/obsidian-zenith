import React, { useMemo, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { ChevronRight, Copy, Loader2 } from 'lucide-react';
import { useZenithStore } from '../../../store';
import { useApp } from '../../../context/AppContext';
import type { ContentStatus } from '../../../core/constants';
import type { ContentFieldId } from '../../../core/contentTypes';
import { getTodayString } from '../../../core/dateUtils';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { ICON } from '../../../components/shared/iconSize';
import { pickVaultImage } from '../../../components/shared/ImagePickerModal';
import { Modal } from '../../../components/shared/Modal';
import { ObsidianIcon } from '../../../components/shared/ObsidianIcon';
import { StarRating } from '../../../components/shared/StarRating';
import { Dropdown } from '../../../components/ui/fields';
import { ContentWriter } from '../services/contentWriter';
import { findDuplicates } from '../services/contentDuplicates';
import { resolveCover } from '../services/coverUrl';
import { DEFAULT_PROGRESS_UNIT, statusForProgress, type ProgressValue } from '../services/progress';
import { STATUS_ORDER, statusLabel } from '../contentLabels';
import { useContentTypes } from '../useContentTypes';
import { Cover } from './CoverArt';
import { FavoriteHeart } from './FavoriteHeart';
import { seriesNames } from './seriesPrompt';

interface ContentFormProps {
    onCancel: () => void;
    onCreated?: () => void | Promise<void>;
    /** Start in this series — a new part added from the series' page. */
    initialSeries?: string;
    /** Start on this type, when it is one of those offered. */
    initialType?: string;
}

/** Statuses that are partway through something, where progress means anything. */
const UNDERWAY: readonly ContentStatus[] = ['in-progress', 'on-hold'];
/** Statuses that are over, where a score means anything. */
const OVER: readonly ContentStatus[] = ['completed', 'dropped'];

/**
 * ContentForm — the "add item" dialog.
 *
 * Something is usually added on the way past — "I should watch that" — and
 * the details are filled in later, if ever. So the form opens on what that
 * takes: the type, the title on its cover, who made it, how long it is and the
 * status. How far in appears once the status says it has begun, a score once it
 * says it is over; the series, genres, tags and description wait under "More".
 *
 * Nothing is looked up. Auto-fill from online catalogues was tried and removed:
 * it guessed wrong often enough that every item needed checking anyway, and a
 * library is the user's own record rather than a mirror of someone's database.
 * The cover is a picture from the vault or a link pasted by hand, shown from
 * where it is and never downloaded.
 */
export const ContentForm: FC<ContentFormProps> = ({ onCancel, onCreated, initialSeries, initialType }) => {
    const { app } = useApp();
    const t = useTranslation();
    const contentFolderPath = useZenithStore((s) => s.settings.contentFolderPath);
    const existingItems = useZenithStore((s) => s.contentItems);
    const types = useContentTypes();
    // Only the types switched on are offered; with every one switched off,
    // "other" still gives the form something to write.
    const offered = types.visible.length > 0 ? types.visible : [types.typeOf('other')];

    const [typeId, setTypeId] = useState(
        offered.find((x) => x.id === initialType)?.id ?? offered[0]?.id ?? 'other'
    );
    const seriesOn = useFeature('content.series');
    const [series, setSeries] = useState(initialSeries ?? '');
    const knownSeries = useMemo(() => (seriesOn ? seriesNames() : []), [seriesOn]);
    const typeCfg = types.typeOf(typeId);
    const shows = (f: ContentFieldId) => typeCfg.fields.includes(f);
    const unit = typeCfg.progressUnit || DEFAULT_PROGRESS_UNIT;

    const [title, setTitle] = useState('');
    const [favorite, setFavorite] = useState(false);
    const [status, setStatus] = useState<ContentStatus>('backlog');
    const [rating, setRating] = useState(0);
    const [coverImage, setCoverImage] = useState('');
    const [year, setYear] = useState('');
    const [creator, setCreator] = useState('');
    const [genresInput, setGenresInput] = useState('');
    const [progress, setProgress] = useState<ProgressValue>({ current: 0 });
    const [tagsInput, setTagsInput] = useState('');
    const [description, setDescription] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const asksProgress = shows('progress') && UNDERWAY.includes(status);
    const asksRating = shows('rating') && OVER.includes(status);

    // Nothing here blocks the save — it only shows what's already in the library
    // so adding a second copy is a decision rather than an accident.
    const duplicates = useMemo(
        () => findDuplicates(existingItems, title, typeId).slice(0, 3),
        [existingItems, title, typeId]
    );

    const splitList = (raw: string) =>
        raw
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        const trimmed = title.trim();
        if (!trimmed) return;

        setSubmitting(true);
        try {
            const parsedYear = Number(year);
            const cover = coverImage.trim();
            // Starting or finishing something in the add form should land in the
            // right section without a second edit.
            const finalStatus = asksProgress ? statusForProgress(progress, status) : status;

            await new ContentWriter(app).createItem(contentFolderPath, {
                title: trimmed,
                type: typeId,
                status: finalStatus,
                rating: asksRating ? rating : 0,
                favorite,
                tags: shows('tags') ? splitList(tagsInput) : [],
                coverImage: cover || undefined,
                description: shows('description') ? description.trim() || undefined : undefined,
                year:
                    shows('year') && Number.isFinite(parsedYear) && parsedYear > 0
                        ? parsedYear
                        : undefined,
                creator: shows('creator') ? creator.trim() || undefined : undefined,
                genres: shows('genres') ? splitList(genresInput) : [],
                progress: asksProgress ? progress.current : undefined,
                progressTotal: shows('progress') ? progress.total : undefined,
                // An item added as already-finished is finished today; anything
                // else has no date to claim yet.
                finished: finalStatus === 'completed' ? getTodayString() : undefined,
                started: finalStatus === 'in-progress' ? getTodayString() : undefined,
                series: seriesOn ? series.trim() || undefined : undefined,
            });
            await onCreated?.();
            onCancel();
        } catch (err) {
            console.error('Zenith: Failed to create content item:', err);
            new Notice(t('content.error.create'));
        } finally {
            setSubmitting(false);
        }
    };

    const cover = resolveCover(app, coverImage.trim() || undefined);
    const setFigure = (key: keyof ProgressValue) => (e: React.ChangeEvent<HTMLInputElement>) => {
        const n = Number(e.target.value.replace(/\D/g, '').slice(0, 6));
        setProgress((p) => ({ ...p, [key]: key === 'total' ? n || undefined : n }));
    };
    const capital = (word: string) => word.charAt(0).toLocaleUpperCase() + word.slice(1);

    const footer = (
        <>
            <button type="button" className="zenith-btn zenith-btn--ghost" onClick={onCancel}>
                {t('common.cancel')}
            </button>
            <button
                type="submit"
                form="zenith-content-form"
                className="zenith-btn zenith-btn--cta"
                disabled={!title.trim() || submitting}
            >
                {submitting && <Loader2 size={ICON.sm} className="zenith-spin" />}
                {t(submitting ? 'content.form.adding' : 'content.addItem')}
            </button>
        </>
    );

    const field = (
        id: string,
        label: string,
        value: string,
        onChange: (e: React.ChangeEvent<HTMLInputElement>) => void,
        props: React.InputHTMLAttributes<HTMLInputElement> = {}
    ) => (
        <div className="zenith-field" key={id}>
            <label className="zenith-field__label" htmlFor={`content-${id}`}>
                {label}
            </label>
            <input
                id={`content-${id}`}
                type="text"
                className="zenith-input zenith-field__input"
                value={value}
                onChange={onChange}
                {...props}
            />
        </div>
    );
    const figures = { inputMode: 'numeric' as const };

    return (
        <Modal
            title={t('content.form.newItem')}
            onClose={onCancel}
            size="md"
            className="zenith-content-form-modal"
            footer={footer}
        >
            <form
                id="zenith-content-form"
                className="zenith-form zenith-cform"
                onSubmit={(e) => void handleSubmit(e)}
            >
                {offered.length > 1 && (
                    <div
                        className="zenith-cform__types"
                        role="tablist"
                        aria-label={t('content.form.type')}
                    >
                        {offered.map((type) => (
                            <button
                                type="button"
                                key={type.id}
                                role="tab"
                                aria-selected={type.id === typeId}
                                className={`zenith-chip ${type.id === typeId ? 'is-accent' : ''}`}
                                onClick={() => setTypeId(type.id)}
                            >
                                <ObsidianIcon name={type.icon} size={ICON.sm} />
                                <span className="zenith-chip__text">{type.label}</span>
                            </button>
                        ))}
                    </div>
                )}

                <div className="zenith-cform__page">
                    <div className="zenith-cform__cover">
                        <Cover
                            title={title || t('content.form.titleLabel')}
                            line={[creator.trim(), year].filter(Boolean).join(', ')}
                            src={cover}
                        />
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--word"
                            onClick={() =>
                                pickVaultImage(app, t('settings.vaultImage.search'), setCoverImage)
                            }
                        >
                            {t('content.form.coverPick')}
                        </button>
                    </div>

                    <div className="zenith-cform__fields">
                        <div className="zenith-cform__title-row">
                            <input
                                id="content-title"
                                type="text"
                                className="zenith-cform__title"
                                placeholder={t('content.form.titleLabel')}
                                aria-label={t('content.form.titleLabel')}
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                autoFocus
                            />
                            <FavoriteHeart
                                on={favorite}
                                onToggle={() => setFavorite((f) => !f)}
                                size={ICON.lg}
                            />
                        </div>
                        {duplicates.map(({ item, kind }) => (
                            <p key={item.id} className="zenith-cform__dupe">
                                <Copy size={ICON.sm} aria-hidden="true" />
                                {t(
                                    kind === 'exact'
                                        ? 'content.form.duplicateExact'
                                        : 'content.form.duplicateSimilar',
                                    {
                                        title: item.title,
                                        about: [
                                            types.typeOf(item.type).label.toLocaleLowerCase(),
                                            item.year,
                                        ]
                                            .filter(Boolean)
                                            .join(', '),
                                    }
                                )}
                            </p>
                        ))}

                        <div className="zenith-form__grid">
                            {shows('creator') &&
                                field(
                                    'creator',
                                    typeCfg.creatorLabel || t('content.field.creator'),
                                    creator,
                                    (e) => setCreator(e.target.value)
                                )}
                            {shows('year') &&
                                field(
                                    'year',
                                    t('content.form.year'),
                                    year,
                                    (e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4)),
                                    figures
                                )}
                            {shows('progress') &&
                                field(
                                    'total',
                                    capital(unit),
                                    progress.total ? String(progress.total) : '',
                                    setFigure('total'),
                                    figures
                                )}
                            <div className="zenith-field">
                                <label className="zenith-field__label" htmlFor="content-status">
                                    {t('content.form.status')}
                                </label>
                                <Dropdown
                                    id="content-status"
                                    className="zenith-input zenith-field__input"
                                    value={status}
                                    options={STATUS_ORDER.map((s) => ({
                                        value: s,
                                        label: statusLabel(t, s, typeId),
                                    }))}
                                    onChange={(v) => setStatus(v as ContentStatus)}
                                />
                            </div>
                            {asksProgress &&
                                field(
                                    'current',
                                    t('content.form.doneSoFar'),
                                    progress.current ? String(progress.current) : '',
                                    setFigure('current'),
                                    figures
                                )}
                        </div>
                        {asksRating && (
                            <div className="zenith-field">
                                <span className="zenith-field__label">
                                    {t('content.form.rating')}
                                </span>
                                <StarRating
                                    value={rating}
                                    whole
                                    onChange={setRating}
                                    ariaLabel={t('content.form.rating')}
                                />
                            </div>
                        )}
                    </div>
                </div>

                <details className="zenith-cform__more" open={!!initialSeries}>
                    <summary>
                        {t('content.form.more')}
                        <ChevronRight size={ICON.sm} />
                    </summary>

                    <div className="zenith-cform__more-body">
                        {seriesOn && (
                            <>
                                {field(
                                    'series',
                                    t('content.series.label'),
                                    series,
                                    (e) => setSeries(e.target.value),
                                    { list: 'zenith-content-series-names' }
                                )}
                                <datalist id="zenith-content-series-names">
                                    {knownSeries.map((name) => (
                                        <option key={name} value={name} />
                                    ))}
                                </datalist>
                            </>
                        )}
                        {shows('genres') &&
                            field(
                                'genres',
                                t('content.form.genres'),
                                genresInput,
                                (e) => setGenresInput(e.target.value),
                                { placeholder: t('content.form.genresPlaceholder') }
                            )}
                        {shows('tags') &&
                            field(
                                'tags',
                                t('content.form.tags'),
                                tagsInput,
                                (e) => setTagsInput(e.target.value),
                                { placeholder: t('content.form.tagsPlaceholder') }
                            )}
                        {field(
                            'cover',
                            t('content.form.cover'),
                            coverImage,
                            (e) => setCoverImage(e.target.value),
                            { placeholder: t('content.form.coverPlaceholder') }
                        )}
                        {shows('description') && (
                            <div className="zenith-field">
                                <label className="zenith-field__label" htmlFor="content-desc">
                                    {t('content.form.description')}
                                </label>
                                <textarea
                                    id="content-desc"
                                    className="zenith-input zenith-field__input zenith-field__textarea"
                                    rows={3}
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                />
                            </div>
                        )}
                    </div>
                </details>
            </form>
        </Modal>
    );
};
