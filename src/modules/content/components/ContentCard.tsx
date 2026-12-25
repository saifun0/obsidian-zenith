import React, { type FC } from 'react';
import { Plus, Star } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import { useTranslation } from '../../../core/i18n';
import { CheckMark } from '../../../components/shared/CheckMark';
import { ICON } from '../../../components/shared/iconSize';
import { progressPercent, shortUnit } from '../services/progress';
import { statusLabel } from '../contentLabels';
import { useContentMenu } from './useContentMenu';
import { useBump } from './useBump';
import { ItemHeart } from './FavoriteHeart';
import { CoverArt } from './CoverArt';

interface ContentCardProps {
    item: ContentItem;
    type: ContentTypeConfig;
    onOpen: (item: ContentItem) => void;
    /** When set, the card is a selection target rather than a link. */
    selectionMode?: boolean;
    selected?: boolean;
    onToggleSelect?: (item: ContentItem) => void;
}

/**
 * ContentCard — a cover on the shelf, and one line under it: the score, and
 * where it stands if it is not simply finished.
 *
 * A right click changes its status, its progress, opens the note or deletes
 * it; one that is under way has a "+1" on hover.
 */
export const ContentCard: FC<ContentCardProps> = ({
    item,
    type,
    onOpen,
    selectionMode,
    selected,
    onToggleSelect,
}) => {
    const t = useTranslation();
    const openMenu = useContentMenu(item, type, onOpen);
    const bump = useBump(item, type);

    const tracks = type.fields.includes('progress');
    const current = (tracks && item.progressCurrent) || 0;
    const over = item.status === 'completed';
    const percent =
        over || !current ? null : progressPercent({ current, total: item.progressTotal });

    // Finished is what most of a shelf is, so it is not said on every cover.
    const where = over
        ? ''
        : [
              statusLabel(t, item.status, item.type).toLocaleLowerCase(),
              current > 0 && `${shortUnit(type.progressUnit)} ${current}`,
          ]
              .filter(Boolean)
              .join(', ');

    const activate = () => {
        if (selectionMode) onToggleSelect?.(item);
        else onOpen(item);
    };

    return (
        <div
            className={`zenith-tile ${selected ? 'is-selected' : ''}`}
            data-row={item.id}
            role={selectionMode ? 'checkbox' : 'button'}
            aria-checked={selectionMode ? !!selected : undefined}
            aria-label={item.title}
            tabIndex={0}
            title={item.title}
            onClick={activate}
            onContextMenu={openMenu}
            onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activate();
                }
            }}
        >
            <CoverArt item={item} percent={percent}>
                {selectionMode ? (
                    <CheckMark on={!!selected} className="zenith-tile__check" />
                ) : (
                    <ItemHeart item={item} quiet className="zenith-tile__heart" />
                )}
                {bump && !selectionMode && (
                    <button
                        type="button"
                        className="zenith-tile__bump"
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
                )}
            </CoverArt>
            <span className="zenith-tile__foot">
                {item.rating > 0 && (
                    <span className="zenith-tile__score" title={t('content.form.rating')}>
                        <Star size={ICON.sm} aria-hidden="true" />
                        {item.rating}
                    </span>
                )}
                {where && <span className="zenith-tile__where">{where}</span>}
            </span>
        </div>
    );
};
