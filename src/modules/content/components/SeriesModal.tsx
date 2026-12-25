import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Notice } from 'obsidian';
import { GripVertical, Plus, X } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import { useApp } from '../../../context/AppContext';
import { ConfirmModal } from '../../../core/ConfirmModal';
import { useTranslation } from '../../../core/i18n';
import { Dashes } from '../../../components/shared/Dashes';
import { ICON } from '../../../components/shared/iconSize';
import { Modal } from '../../../components/shared/Modal';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { SearchField } from '../../../components/ui/fields';
import { useSortableRows, type SortableRow } from '../../tasks/components/useSortableRows';
import type { DropPosition } from '../../tasks/services/taskMove';
import { progressPercent } from '../services/progress';
import { groupSeries, partTitle, seriesKey, seriesProgress } from '../services/series';
import { renameSeries, setItemsSeries, setSeriesOrder } from '../services/contentActions';
import { statusLabel } from '../contentLabels';
import { useLibraryItems } from '../useContentTypes';
import { CoverArt } from './CoverArt';

interface SeriesModalProps {
    /** The series' key — `seriesKey(name)` — which a rename keeps. */
    seriesKey: string;
    onClose: () => void;
    /** Open one part's card; the series gives way to it. */
    onOpenItem: (item: ContentItem) => void;
    /** Add a new item to this series; the series gives way to the add form. */
    onCreatePart?: (name: string, typeId: string) => void;
    /** The series was renamed to a name with another key; the page follows it. */
    onRenamed?: (key: string) => void;
}

/** Search results offered for "add a part", at most. */
const ADD_LIMIT = 8;

/**
 * SeriesModal — one series' own page: how far through it is, and every part
 * in order.
 *
 * The name is a field, the order is dragged, a part is taken out with ✕ and
 * added by searching for it; its title opens its own card.
 */
export const SeriesModal: React.FC<SeriesModalProps> = ({
    seriesKey: key,
    onClose,
    onOpenItem,
    onCreatePart,
    onRenamed,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const { items } = useLibraryItems();
    const group = useMemo(() => groupSeries(items).get(key), [items, key]);
    const parts = useMemo(() => group?.items ?? [], [group]);
    const name = group?.name ?? '';

    const [draftName, setDraftName] = useState(name);
    const [query, setQuery] = useState('');

    // Ungrouped, or its last part taken out: there is no series left to show.
    useEffect(() => {
        if (!group) onClose();
    }, [group, onClose]);

    const { done, total } = seriesProgress(parts);
    const oneType = new Set(parts.map((p) => p.type)).size === 1 ? parts[0]?.type : undefined;

    const fail = (err: unknown) => {
        console.error('Zenith: series change failed:', err);
        new Notice(t('content.error.series'));
    };

    // ── Order ───────────────────────────────────────────────────────────────
    const rows: SortableRow[] = useMemo(
        () => parts.map((p) => ({ key: p.id, filePath: p.filePath, lineNumber: 0 })),
        [parts]
    );
    const move = (source: SortableRow, target: SortableRow, position: DropPosition) => {
        const order = parts.filter((p) => p.id !== source.key);
        const moved = parts.find((p) => p.id === source.key);
        const at = order.findIndex((p) => p.id === target.key);
        if (!moved || at < 0) return;
        order.splice(position === 'before' ? at : at + 1, 0, moved);
        setSeriesOrder(app, order).catch(fail);
    };
    const sortable = useSortableRows({ rows, onMove: move });

    // ── Name ────────────────────────────────────────────────────────────────
    // The series' own name is what the field follows until it is typed in.
    const [namedFor, setNamedFor] = useState(name);
    if (namedFor !== name) {
        setNamedFor(name);
        setDraftName(name);
    }
    const commitName = () => {
        const next = draftName.trim();
        if (!next || next === name) {
            setDraftName(name);
            return;
        }
        // A new spelling of the same name keeps the key; a new name moves the
        // page along with the series.
        renameSeries(app, parts, next).catch(fail);
        const nextKey = seriesKey(next);
        if (nextKey !== key) {
            if (onRenamed) onRenamed(nextKey);
            else onClose();
        }
    };

    // ── Adding ──────────────────────────────────────────────────────────────
    const q = query.trim().toLowerCase();
    const candidates = useMemo(() => {
        if (!q) return [];
        return items
            .filter(
                (i) =>
                    !(i.series && seriesKey(i.series) === key) &&
                    (i.title.toLowerCase().includes(q) ||
                        i.aliases?.some((a) => a.toLowerCase().includes(q)))
            )
            .slice(0, ADD_LIMIT);
    }, [items, q, key]);

    const add = (item: ContentItem) => {
        setQuery('');
        setItemsSeries(app, [item], name).catch(fail);
    };

    const remove = (item: ContentItem) => {
        setItemsSeries(app, [item], undefined).catch(fail);
    };

    const ungroup = async () => {
        const ok = await new ConfirmModal(app, {
            title: t('content.series.ungroup'),
            body: t('content.series.ungroupConfirm', { name }),
            confirmText: t('content.series.ungroup'),
            cancelText: t('common.cancel'),
        }).ask();
        if (!ok) return;
        await setItemsSeries(app, parts, undefined).catch(fail);
        onClose();
    };

    const listRef = useRef<HTMLOListElement>(null);
    useRowMotion(listRef, parts.map((p) => p.id).join());

    if (!group) return null;

    const header = (
        <div className="zenith-series__heading">
            <input
                type="text"
                className="zenith-series__name"
                aria-label={t('content.series.name')}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
            />
            <p>
                {t('content.series.label')}
                {', '}
                {t('content.series.doneOf', {
                    status: statusLabel(t, 'completed', oneType).toLocaleLowerCase(),
                    done,
                    total,
                })}
            </p>
        </div>
    );
    const footer = (
        <>
            <button
                type="button"
                className="zenith-btn zenith-btn--word zenith-series__ungroup"
                onClick={() => void ungroup()}
            >
                {t('content.series.ungroup')}
            </button>
            <button type="button" className="zenith-btn zenith-btn--cta" onClick={onClose}>
                {t('content.series.editDone')}
            </button>
        </>
    );

    return (
        <Modal
            title={name}
            header={header}
            onClose={onClose}
            size="md"
            className="zenith-series"
            quietStart
            footer={footer}
        >
            <Dashes done={done} total={total} />

            <ol className="zenith-series__parts" ref={listRef}>
                {parts.map((part, i) => {
                    const drop =
                        sortable.dropTarget?.kind === 'row' && sortable.dropTarget.key === part.id
                            ? ` is-drop-${sortable.dropTarget.position}`
                            : '';
                    const current = part.progressCurrent ?? 0;
                    return (
                        <li
                            key={part.id}
                            data-row={part.id}
                            ref={sortable.registerRow(part.id)}
                            className={`${sortable.dragKey === part.id ? 'is-dragging' : ''}${drop}`}
                        >
                            <span
                                className="zenith-series__grip"
                                role="button"
                                tabIndex={0}
                                aria-label={t('content.series.drag')}
                                title={t('content.series.drag')}
                                {...sortable.handleProps(part.id)}
                            >
                                <GripVertical size={ICON.sm} />
                            </span>
                            <i>{i + 1}</i>
                            <CoverArt
                                item={part}
                                mini
                                percent={
                                    part.status === 'completed'
                                        ? null
                                        : progressPercent({ current, total: part.progressTotal })
                                }
                            />
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word zenith-series__part"
                                title={part.title}
                                onClick={() => onOpenItem(part)}
                            >
                                {partTitle(part.title, name)}
                            </button>
                            <span className="zenith-series__where">
                                {statusLabel(t, part.status, part.type).toLocaleLowerCase()}
                            </span>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                                aria-label={t('content.series.remove')}
                                title={t('content.series.remove')}
                                onClick={() => remove(part)}
                            >
                                <X size={ICON.sm} />
                            </button>
                        </li>
                    );
                })}
            </ol>

            <SearchField
                value={query}
                onChange={setQuery}
                aria-label={t('content.series.addPart')}
                placeholder={t('content.series.addPart')}
            />
            {q && (
                <ul className="zenith-series__found">
                    {candidates.map((c) => (
                        <li key={c.id}>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word"
                                onClick={() => add(c)}
                            >
                                <Plus size={ICON.sm} />
                                <span>{c.title}</span>
                                {c.series && <small>{c.series}</small>}
                            </button>
                        </li>
                    ))}
                    {onCreatePart && (
                        <li>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word"
                                onClick={() => onCreatePart(name, oneType ?? parts[0].type)}
                            >
                                <Plus size={ICON.sm} />
                                <span>{t('content.series.createPart')}</span>
                            </button>
                        </li>
                    )}
                    {candidates.length === 0 && !onCreatePart && (
                        <li className="zenith-text--muted">{t('content.series.addNone')}</li>
                    )}
                </ul>
            )}
        </Modal>
    );
};
