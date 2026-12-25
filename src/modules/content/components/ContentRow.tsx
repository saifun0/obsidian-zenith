import React from 'react';
import { Check, Plus, Star } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import { useTranslation } from '../../../core/i18n';
import { CheckMark } from '../../../components/shared/CheckMark';
import { ICON } from '../../../components/shared/iconSize';
import { Meter } from '../../../components/shared/Meter';
import { formatProgress, progressPercent, shortUnit } from '../services/progress';
import { useContentMenu } from './useContentMenu';
import { useBump } from './useBump';
import { ItemHeart } from './FavoriteHeart';
import { CoverArt } from './CoverArt';

interface ContentRowProps {
    item: ContentItem;
    type: ContentTypeConfig;
    onOpen: (item: ContentItem) => void;
    selectionMode?: boolean;
    selected?: boolean;
    onToggleSelect?: (item: ContentItem) => void;
    /** The title to show, when a series lists the part by what sets it apart. */
    title?: string;
}

/**
 * One item as a line of the list: its cover, the title with what it is, how far
 * in, the score, the favourite heart, and "+1" for what is under way.
 */
export const ContentRow: React.FC<ContentRowProps> = ({
    item,
    type,
    onOpen,
    selectionMode,
    selected,
    onToggleSelect,
    title,
}) => {
    const t = useTranslation();
    const bump = useBump(item, type);
    const openMenu = useContentMenu(item, type, onOpen);

    const tracksProgress = type.fields.includes('progress');
    const progress = { current: item.progressCurrent ?? 0, total: item.progressTotal };
    const pct = tracksProgress ? progressPercent(progress) : undefined;
    const running = item.status === 'in-progress';
    const sub = [type.label, item.creator, item.year].filter(Boolean).join(', ');

    // One value on the right, as on a poster: a tick for something finished,
    // how far in, or how long it is.
    const value = (() => {
        if (item.status === 'completed') return null;
        if (tracksProgress && progress.current > 0) {
            return formatProgress(progress, type.progressUnit, { short: true });
        }
        if (tracksProgress && progress.total)
            return `${progress.total} ${shortUnit(type.progressUnit)}`;
        return '';
    })();

    const activate = () => {
        if (selectionMode) onToggleSelect?.(item);
        else onOpen(item);
    };

    return (
        <div
            className={`zenith-crow${selected ? ' is-selected' : ''}${running ? ' is-running' : ''}`}
            role={selectionMode ? 'checkbox' : 'button'}
            aria-checked={selectionMode ? !!selected : undefined}
            tabIndex={0}
            onClick={activate}
            onContextMenu={openMenu}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activate();
                }
            }}
        >
            {selectionMode ? <CheckMark on={!!selected} /> : <CoverArt item={item} mini />}

            <span className="zenith-crow__main">
                <span
                    className="zenith-crow__title"
                    dir="auto"
                    title={title && title !== item.title ? item.title : undefined}
                >
                    {title ?? item.title}
                </span>
                <span className="zenith-crow__sub">{sub}</span>
            </span>

            {pct != null && progress.current > 0 && item.status !== 'completed' && (
                <Meter percent={pct} size="xs" className="zenith-crow__meter" />
            )}

            {value === null ? (
                <span className="zenith-crow__value is-done" title={t('content.status.completed')}>
                    <Check size={ICON.sm} strokeWidth={2.6} />
                </span>
            ) : (
                value && <span className="zenith-crow__value">{value}</span>
            )}

            {item.rating > 0 && (
                <span className="zenith-crow__score" title={t('content.form.rating')}>
                    <Star size={ICON.xs} className="zenith-rating-star" />
                    {item.rating}
                </span>
            )}

            {!selectionMode && <ItemHeart item={item} quiet className="zenith-crow__heart" />}

            {bump && !selectionMode ? (
                <button
                    type="button"
                    className="zenith-bump zenith-crow__bump"
                    aria-label={t('content.widget.bump', {
                        unit: type.progressUnit ?? '',
                        title: item.title,
                    })}
                    title="+1"
                    onClick={(e) => {
                        e.stopPropagation();
                        bump();
                    }}
                >
                    <Plus size={ICON.sm} />
                </button>
            ) : (
                <span className="zenith-crow__bump-slot" aria-hidden="true" />
            )}
        </div>
    );
};
