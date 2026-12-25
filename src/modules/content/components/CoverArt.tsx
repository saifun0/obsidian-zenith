import React, { useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { useApp } from '../../../context/AppContext';
import type { ContentItem } from '../../../store/contentSlice';
import { coverHue, coverLetter, coverLine, hasLongWord } from '../services/cover';
import { resolveCover } from '../services/coverUrl';

interface CoverProps {
    title: string;
    /** Under the title, on a cover with room for it: who made it and when. */
    line?: string;
    /** Where the picture is, if there is one. */
    src?: string;
    /** 0–100, or nothing to mark. */
    percent?: number | null;
    /** Only room for the title's first letter. */
    mini?: boolean;
    className?: string;
    /** What lies on the cover: a mark, a button. */
    children?: ReactNode;
}

/**
 * A cover: the picture, or — without one, or with one that will not load — the
 * title set on a colour of its own, so a shelf is never a row of grey icons.
 * A bookmark hangs down it as far as it has been read.
 */
export const Cover: FC<CoverProps> = ({
    title,
    line,
    src,
    percent,
    mini,
    className = '',
    children,
}) => {
    const [broken, setBroken] = useState<string | null>(null);
    const picture = src && broken !== src ? src : undefined;
    return (
        <span
            className={`zenith-cover${mini ? ' is-mini' : ''}${picture ? ' has-image' : ''}${percent ? ' is-marked' : ''} ${className}`}
            style={{ '--hue': coverHue(title) } as CSSProperties}
        >
            {picture ? (
                <img
                    className="zenith-cover__picture"
                    src={picture}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    onError={() => setBroken(picture)}
                />
            ) : mini ? (
                <span className="zenith-cover__letter" aria-hidden="true">
                    {coverLetter(title)}
                </span>
            ) : (
                <>
                    <span
                        className={`zenith-cover__title ${hasLongWord(title) ? 'is-long' : ''}`}
                        dir="auto"
                    >
                        {title}
                    </span>
                    {line && <span className="zenith-cover__line">{line}</span>}
                </>
            )}
            {!!percent && percent > 0 && (
                <span
                    className="zenith-cover__mark"
                    style={{ '--read': `${Math.min(100, percent)}%` } as CSSProperties}
                    aria-hidden="true"
                />
            )}
            {children}
        </span>
    );
};

/** The cover of one of the library's items. */
export const CoverArt: FC<
    { item: ContentItem } & Pick<CoverProps, 'percent' | 'mini' | 'className' | 'children'>
> = ({ item, ...rest }) => {
    const { app } = useApp();
    return (
        <Cover
            title={item.title}
            line={coverLine(item)}
            src={resolveCover(app, item.coverImage)}
            {...rest}
        />
    );
};
