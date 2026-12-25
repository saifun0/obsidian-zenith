import React, { type FC } from 'react';
import type { ContentItem } from '../../../store/contentSlice';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { CheckMark } from '../../../components/shared/CheckMark';
import { resolveCover } from '../services/coverUrl';
import { seriesProgress } from '../services/series';
import { Cover } from './CoverArt';

interface SeriesCardProps {
    id: string;
    name: string;
    parts: ContentItem[];
    onOpen: () => void;
    selectionMode?: boolean;
    picked?: number;
    onPickAll?: () => void;
}

/**
 * A series as one cover of the shelf, with the edges of its parts behind it.
 * Under it, how many of the parts are finished.
 */
export const SeriesCard: FC<SeriesCardProps> = ({
    id,
    name,
    parts,
    onOpen,
    selectionMode,
    picked = 0,
    onPickAll,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const { done, total } = seriesProgress(parts);
    const all = picked === parts.length;
    const activate = selectionMode ? onPickAll : onOpen;
    const src = resolveCover(app, parts.find((p) => p.coverImage)?.coverImage);

    return (
        <div
            className={`zenith-tile is-series ${selectionMode && all ? 'is-selected' : ''}`}
            data-row={id}
            role={selectionMode ? 'checkbox' : 'button'}
            aria-checked={selectionMode ? all : undefined}
            aria-label={name}
            tabIndex={0}
            title={name}
            onClick={activate}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activate?.();
                }
            }}
        >
            <Cover title={name} line={t.plural('content.series.parts', parts.length)} src={src}>
                {selectionMode && (
                    <CheckMark on={all} className="zenith-tile__check" />
                )}
            </Cover>
            <span className="zenith-tile__foot">
                <span className="zenith-tile__where">
                    {t('content.series.of', { index: done, total })}
                </span>
            </span>
        </div>
    );
};
