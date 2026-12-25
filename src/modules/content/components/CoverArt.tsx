import React, { type CSSProperties, type FC } from 'react';
import { useApp } from '../../../context/AppContext';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import { resolveCover } from '../services/coverUrl';

/**
 * A cover: the item's own picture, or — without one — its first letter set on
 * the colour of its type, so a shelf is never a row of grey icons. A bookmark
 * hangs down it as far as it has been read.
 */
export const CoverArt: FC<{
    item: ContentItem;
    type: ContentTypeConfig;
    /** 0–100, or nothing to mark. */
    percent?: number | null;
}> = ({ item, type, percent }) => {
    const { app } = useApp();
    const src = resolveCover(app, item.coverImage);
    return (
        <span
            className={`zenith-cover${src ? ' has-image' : ''}`}
            style={
                {
                    '--cover': type.color,
                    ...(src ? { backgroundImage: `url("${src.replace(/"/g, '%22')}")` } : {}),
                } as CSSProperties
            }
            aria-hidden="true"
        >
            {!src && (
                <span className="zenith-cover__letter">
                    {Array.from(item.title.trim())[0]?.toLocaleUpperCase() ?? '·'}
                </span>
            )}
            {!!percent && percent > 0 && (
                <span
                    className="zenith-cover__mark"
                    style={{ '--read': `${Math.min(100, percent)}%` } as CSSProperties}
                />
            )}
        </span>
    );
};
