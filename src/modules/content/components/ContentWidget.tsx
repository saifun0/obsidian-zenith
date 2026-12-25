import React, { useCallback, useMemo, type CSSProperties, type FC } from 'react';
import { Notice } from 'obsidian';
import { Library } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { ICON } from '../../../components/shared/iconSize';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { ROOM_MEDIUM, ROOM_WIDE, useCardNote, useCardRoom } from '../../dashboard/cardRoom';
import { WidgetEmpty } from '../../dashboard/components/WidgetEmpty';
import { useLibraryItems } from '../useContentTypes';
import { bumpProgress } from '../services/contentActions';
import { buildContentShelf } from '../services/contentShelf';
import { progressPercent, shortUnit } from '../services/progress';
import { CoverArt } from './CoverArt';
import { ProgressPopover } from './ProgressPopover';
import { useContentMenu } from './useContentMenu';

/** What a card lists before it says how many more there are. */
const ROWS = 5;
/** Covers in a narrow card: a row of them, and a phone's width holds four. */
const COVERS = 4;

/**
 * The library on the dashboard: what is under way, and how far in.
 *
 * Covers with a bookmark where the card is narrow, lines with a bar where it
 * is not. With nothing under way it offers the best of what is waiting.
 * A press opens the item in the library, as it does there.
 */
export const ContentWidget: FC<DashboardWidgetProps> = () => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const quickOn = useFeature('content.quickIncrement');
    // Items of a switched-off type are kept out, as in the library.
    const { items, types } = useLibraryItems();
    const patchContentItem = useZenithStore((s) => s.patchContentItem);
    const setFocusContentId = useZenithStore((s) => s.setFocusContentId);
    const room = useCardRoom();

    const shelf = useMemo(() => buildContentShelf(items), [items]);
    const waiting = shelf.underWay.length === 0;
    const from = waiting ? shelf.upNext : shelf.underWay;
    useCardNote(
        from.length
            ? t.plural(waiting ? 'content.widget.waiting' : 'content.widget.underWay', from.length)
            : ''
    );

    const openLibrary = useCallback(() => {
        void plugin.moduleManager.get('content')?.activateView();
    }, [plugin]);
    const open = useCallback(
        (item: ContentItem) => {
            setFocusContentId(item.id);
            openLibrary();
        },
        [openLibrary, setFocusContentId]
    );
    const bump = useCallback(
        async (item: ContentItem, delta: number) => {
            try {
                const patch = await bumpProgress(app, item, delta);
                if (patch) patchContentItem(item.id, patch);
            } catch (err) {
                console.error('Zenith: Failed to save progress:', err);
                new Notice(t('content.error.progress'));
            }
        },
        [app, patchContentItem, t]
    );

    if (from.length === 0) {
        return (
            <WidgetEmpty icon={<Library size={ICON.sm} />}>
                {t('content.widget.noContent')}
            </WidgetEmpty>
        );
    }

    if (room.width < ROOM_MEDIUM) {
        return (
            <ul className="zenith-lib__covers">
                {from.slice(0, COVERS).map((item) => (
                    <LibraryCover
                        key={item.id}
                        item={item}
                        type={types.typeOf(item.type)}
                        onOpen={open}
                    />
                ))}
            </ul>
        );
    }

    const columns = room.width >= ROOM_WIDE * 1.4 ? 2 : 1;
    const shown = from.slice(0, ROWS * columns);
    return (
        <>
            <ul
                className="zenith-wlist zenith-wcols"
                style={{ '--rows': Math.ceil(shown.length / columns) } as CSSProperties}
                data-columns={columns}
            >
                {shown.map((item) => (
                    <LibraryLine
                        key={item.id}
                        item={item}
                        type={types.typeOf(item.type)}
                        onOpen={open}
                        onBump={quickOn && !waiting ? bump : undefined}
                    />
                ))}
            </ul>
            {from.length > shown.length && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-wmore"
                    onClick={openLibrary}
                >
                    {t('tasks.lines.more', { count: from.length - shown.length })}
                </button>
            )}
        </>
    );
};

const percentOf = (item: ContentItem) =>
    item.progressCurrent !== undefined && item.progressTotal
        ? (progressPercent({ current: item.progressCurrent, total: item.progressTotal }) ?? null)
        : null;

interface ItemProps {
    item: ContentItem;
    type: ContentTypeConfig;
    onOpen: (item: ContentItem) => void;
}

const LibraryCover: FC<ItemProps> = ({ item, type, onOpen }) => {
    const menu = useContentMenu(item, type, onOpen);
    return (
        <li>
            <button
                type="button"
                className="zenith-lib__cover"
                title={item.title}
                aria-label={item.title}
                onClick={() => onOpen(item)}
                onContextMenu={menu}
            >
                <CoverArt item={item} type={type} percent={percentOf(item)} />
            </button>
        </li>
    );
};

const LibraryLine: FC<
    ItemProps & { onBump?: (item: ContentItem, delta: number) => Promise<void> }
> = ({ item, type, onOpen, onBump }) => {
    const t = useTranslation();
    const menu = useContentMenu(item, type, onOpen);
    const percent = percentOf(item);
    const unit = type.progressUnit ?? '';
    const said =
        item.progressCurrent === undefined
            ? [item.creator, item.year].filter(Boolean).join(', ')
            : item.progressTotal
              ? t('content.widget.of', {
                    done: item.progressCurrent,
                    total: item.progressTotal,
                    unit,
                }).trim()
              : `${item.progressCurrent} ${unit}`.trim();
    return (
        <li className="zenith-lib__line">
            <button
                type="button"
                className="zenith-wline"
                title={item.title}
                onClick={() => onOpen(item)}
                onContextMenu={menu}
            >
                <span className="zenith-wline__name">{item.title}</span>
                <span className="zenith-wline__end">{said}</span>
                {percent !== null && (
                    <span
                        className="zenith-wbar zenith-wline__bar"
                        style={{ '--zenith-wbar': `${percent}%` } as CSSProperties}
                        aria-hidden="true"
                    >
                        <span className="zenith-wbar__fill" />
                    </span>
                )}
            </button>
            {onBump && item.progressCurrent !== undefined && (
                <ProgressPopover
                    title={item.title}
                    current={item.progressCurrent}
                    total={item.progressTotal}
                    unit={shortUnit(type.progressUnit)}
                    color={type.color}
                    onBump={(delta) => onBump(item, delta)}
                />
            )}
        </li>
    );
};
