import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { CheckMark } from '../../../components/shared/CheckMark';
import { ICON } from '../../../components/shared/iconSize';
import { resolveCover } from '../services/coverUrl';
import { Cover } from './CoverArt';

/** "8 parts, Anime" — the type only when every part is of it. */
function useSeriesSub(
    parts: readonly ContentItem[],
    typeOf: (id: string) => ContentTypeConfig
): string {
    const t = useTranslation();
    const types = new Set(parts.map((p) => p.type));
    return [
        t.plural('content.series.parts', parts.length),
        types.size === 1 ? typeOf(parts[0].type).label : null,
    ]
        .filter(Boolean)
        .join(', ');
}

interface SeriesRowProps {
    name: string;
    parts: ContentItem[];
    typeOf: (id: string) => ContentTypeConfig;
    expanded: boolean;
    onToggle: () => void;
    onOpen: () => void;
    /** The parts' own rows, shown under the series while it is open. */
    renderPart: (item: ContentItem) => React.ReactNode;
    selectionMode?: boolean;
    /** How many of the parts are picked, in selection mode. */
    picked?: number;
    onPickAll?: () => void;
}

/**
 * A series as one line of the list: its parts folded under it.
 *
 * The name opens the series' own page; the arrow unfolds the parts in place,
 * each an ordinary row with its "+1" and heart. In selection mode the line
 * picks every part it holds.
 */
export const SeriesRow: React.FC<SeriesRowProps> = ({
    name,
    parts,
    typeOf,
    expanded,
    onToggle,
    onOpen,
    renderPart,
    selectionMode,
    picked = 0,
    onPickAll,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const sub = useSeriesSub(parts, typeOf);
    const all = picked === parts.length;

    return (
        <div className={`zenith-cseries ${expanded ? 'is-open' : ''}`}>
            <div
                className={`zenith-crow zenith-cseries__row ${selectionMode && all ? 'is-selected' : ''}`}
            >
                <button
                    type="button"
                    className="zenith-cseries__open"
                    role={selectionMode ? 'checkbox' : undefined}
                    aria-checked={selectionMode ? all : undefined}
                    onClick={selectionMode ? onPickAll : onOpen}
                >
                    {selectionMode ? (
                        <CheckMark on={all} />
                    ) : (
                        <Cover
                            title={name}
                            mini
                            src={resolveCover(app, parts.find((p) => p.coverImage)?.coverImage)}
                            className="is-series"
                        />
                    )}
                    <span className="zenith-crow__main">
                        <span className="zenith-crow__title">{name}</span>
                        <span className="zenith-crow__sub">{sub}</span>
                    </span>
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-cseries__toggle"
                    aria-expanded={expanded}
                    aria-label={t.plural('content.series.parts', parts.length)}
                    onClick={onToggle}
                >
                    <ChevronRight size={ICON.md} />
                </button>
            </div>
            {expanded && <div className="zenith-cseries__parts">{parts.map(renderPart)}</div>}
        </div>
    );
};
