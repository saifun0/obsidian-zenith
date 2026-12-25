import React, {
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type FC,
} from 'react';
import { GripVertical, MoreHorizontal, RectangleHorizontal, Square, X } from 'lucide-react';
import type { WidgetSize } from '../grid/gridTypes';
import { widgetLabel } from '../widgets';
import type { DashboardWidgetDefinition } from '../widgets';
import { useTranslation } from '../../../core/i18n';
import { useWidgetBodiesReady } from '../startupGate';
import { useZenithStore } from '../../../store';
import { useLongPress } from '../../../core/useLongPress';
import { cardNameOf } from '../widgetConfig';
import { CardNoteContext, CardRoomContext, useBodyBox, type CardRoom } from '../cardRoom';
import { WidgetSettingsDialog } from './WidgetSettingsDialog';

import { ICON } from '../../../components/shared/iconSize';

interface GridWidgetProps {
    def: DashboardWidgetDefinition;
    /**
     * This card's layout id. The same as the widget's own id for the first
     * copy; `picture.frame#2` and up for the rest. It is what the widget's own
     * settings are stored under.
     */
    instanceId: string;
    /** Absolute placement on the board. */
    style: CSSProperties;
    editing?: boolean;
    dragging?: boolean;
    /** Pointer handlers from `useGridDrag`. */
    dragProps?: Partial<React.ComponentProps<'div'>>;
    /** Just added from the list: marked for a moment so it can be found. */
    fresh?: boolean;
    /**
     * The card is following its content: the height it may not pass, and where
     * to say what it needs. Null for a card drawn at the height it was given.
     */
    fit?: { ceilingPx: number; onNeeded: (instanceId: string, px: number) => void } | null;
    /** Preset the widget is currently rendered at. */
    size: WidgetSize;
    /** Presets this widget offers, smallest first. */
    sizes: readonly WidgetSize[];
    onResize: (size: WidgetSize) => void;
    onRemove: () => void;
    /** Open the settings page of the module this widget is from, when it has one. */
    onModuleSettings?: () => void;
}

const stop = (e: React.PointerEvent) => e.stopPropagation();

/**
 * A single widget on the dashboard: its name in the planner's hand, a note
 * about the whole of it at the far end, and what it draws.
 *
 * The card is as tall as its content, up to the most the widget may take. Its
 * settings open over the board from the ⋯ in the head, or from a long press on
 * the head where there is no pointer to bring the ⋯ up.
 *
 * While the board is being arranged every card is the same short height, and
 * its head holds what can be done to it: its grip, its width, its settings and
 * the way off the board.
 */
export const GridWidget: FC<GridWidgetProps> = ({
    def,
    instanceId,
    style,
    editing = false,
    dragging = false,
    dragProps,
    fresh = false,
    fit = null,
    size,
    sizes,
    onResize,
    onRemove,
    onModuleSettings,
}) => {
    const t = useTranslation();
    const ready = useWidgetBodiesReady();
    const Body = def.component;
    // The user's own name for this card, when they gave it one. Only a card
    // that can be placed more than once can be named: one clock needs no name
    // to tell it from the others.
    const nameable = !!def.multiple;
    const ownName = useZenithStore((s) =>
        nameable ? cardNameOf(s.settings.widgetConfig, instanceId) : ''
    );
    const title = ownName || widgetLabel(def, t);
    const [setup, setSetup] = useState(false);
    const [note, setNote] = useState('');
    // A card without a head gets one when it has been given a name of its own.
    const headed = editing || !def.bare || !!ownName;

    /* A card that follows its content. What the widget draws sits in a wrapper
       nothing stretches, so the wrapper is exactly as tall as the content
       wants to be whatever height the card currently has — which is what makes
       this safe to feed back into the card's height: the number being read
       does not answer to the number being set. The card's own furniture (the
       head, the body's padding, the border) is added from the card as it
       stands, since all three follow the theme and the density setting.
       Before the first paint, so a board opens at its fitted heights rather
       than settling into them. */
    const cardEl = useRef<HTMLDivElement>(null);
    const fitEl = useRef<HTMLDivElement>(null);
    const [chromePx, setChromePx] = useState(0);
    const fitting = !!fit;
    const onNeeded = fit?.onNeeded;
    useLayoutEffect(() => {
        const card = cardEl.current;
        const inner = fitEl.current;
        if (!fitting || !onNeeded || !card || !inner) return;
        const read = () => {
            const body = inner.parentElement;
            // The head an arranged card wears is not the one it goes back to.
            if (!body || editing) return;
            const pad = getComputedStyle(body);
            const chrome =
                card.offsetHeight -
                body.offsetHeight +
                (parseFloat(pad.paddingTop) || 0) +
                (parseFloat(pad.paddingBottom) || 0);
            setChromePx((prev) => (Math.abs(prev - chrome) < 1 ? prev : chrome));
            // Nothing drawn yet is not "needs nothing": a widget that fills
            // in a moment later — a note being read, Markdown being drawn —
            // would have the card collapse to a line and spring back. Until
            // there is something to measure the card keeps its full height.
            const content = inner.offsetHeight;
            if (content > 0) onNeeded(instanceId, Math.ceil(chrome + content));
        };
        read();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(read);
        ro.observe(inner);
        return () => ro.disconnect();
    }, [fitting, onNeeded, instanceId, ready, editing, headed]);
    /* The room the widget lays itself out in. Its width is the body's own; its
       height is the body's too on a card held at its height, and on one that
       follows its content the ceiling — the body there is only as tall as
       what is drawn, which is the one number a widget cannot plan from. */
    const bodyEl = useRef<HTMLDivElement>(null);
    const bodyBox = useBodyBox(bodyEl, [ready]);
    const ceilingPx = fit?.ceilingPx ?? 0;
    const room = useMemo<CardRoom>(
        () => ({
            width: bodyBox.width,
            height: fitting
                ? chromePx > 0
                    ? Math.max(0, ceilingPx - chromePx)
                    : 0
                : bodyBox.height,
            fit: fitting,
            openBack: editing ? undefined : () => setSetup(true),
        }),
        [fitting, ceilingPx, chromePx, bodyBox.width, bodyBox.height, editing]
    );

    const headPress = useLongPress(
        () => setSetup(true),
        (e) => {
            e.preventDefault();
            setSetup(true);
        }
    );
    const settingsName = t('dashboard.widget.settings', { name: title });
    const more = !editing && (
        <button
            type="button"
            className="zenith-btn zenith-btn--fine zenith-widget-card__more"
            onClick={() => setSetup(true)}
            aria-label={settingsName}
            title={settingsName}
        >
            <MoreHorizontal size={ICON.md} />
        </button>
    );

    return (
        <div
            className={`zenith-grid__item ${editing ? 'is-editing' : ''} ${
                dragging ? 'is-dragging' : ''
            } ${fresh ? 'is-new' : ''}`}
            style={style}
            data-widget-id={def.id}
            data-instance-id={instanceId}
            {...dragProps}
        >
            <div className={`zenith-widget-card${headed ? '' : ' is-bare'}`} ref={cardEl}>
                {headed && (
                    <div
                        className="zenith-widget-card__header"
                        {...(editing
                            ? {}
                            : {
                                  onContextMenu: headPress.onContextMenu,
                                  onPointerDown: headPress.onPointerDown,
                                  onPointerMove: headPress.onPointerMove,
                                  onPointerUp: headPress.onPointerUp,
                                  onPointerCancel: headPress.onPointerCancel,
                              })}
                    >
                        {editing && (
                            <GripVertical
                                size={ICON.md}
                                className="zenith-widget-card__grip"
                                aria-hidden="true"
                            />
                        )}
                        <h2 className="zenith-widget-card__title">{title}</h2>
                        {editing ? (
                            <span className="zenith-widget-card__tools" onPointerDown={stop}>
                                {sizes.length > 1 &&
                                    sizes.map((s) => (
                                        <button
                                            key={s}
                                            type="button"
                                            className={`zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm${
                                                s === size ? ' zenith-btn--active' : ''
                                            }`}
                                            onClick={() => onResize(s)}
                                            aria-pressed={s === size}
                                            aria-label={t(`dashboard.widget.size.${s}`)}
                                            title={t(`dashboard.widget.size.${s}`)}
                                        >
                                            {s === 'sm' ? (
                                                <Square size={ICON.sm} />
                                            ) : (
                                                <RectangleHorizontal size={ICON.sm} />
                                            )}
                                        </button>
                                    ))}
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm"
                                    onClick={() => setSetup(true)}
                                    aria-label={settingsName}
                                    title={settingsName}
                                >
                                    <MoreHorizontal size={ICON.sm} />
                                </button>
                                {/* Removing only takes the widget off the board;
                                    it stays in the list, so there is nothing to
                                    confirm. */}
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm"
                                    onClick={onRemove}
                                    aria-label={t('dashboard.widget.removeFromDashboard')}
                                    title={t('dashboard.widget.removeFromDashboard')}
                                >
                                    <X size={ICON.sm} />
                                </button>
                            </span>
                        ) : (
                            <>
                                {note && <span className="zenith-widget-card__note">{note}</span>}
                                {more}
                            </>
                        )}
                    </div>
                )}
                {!headed && more}
                <div className={`zenith-widget-card__body${fit ? ' is-fit' : ''}`} ref={bodyEl}>
                    <CardRoomContext.Provider value={room}>
                        <CardNoteContext.Provider value={setNote}>
                            {fit ? (
                                <div className="zenith-widget-card__fit" ref={fitEl}>
                                    {ready && Body && <Body size={size} instanceId={instanceId} />}
                                </div>
                            ) : (
                                ready && Body && <Body size={size} instanceId={instanceId} />
                            )}
                        </CardNoteContext.Provider>
                    </CardRoomContext.Provider>
                </div>
            </div>
            {setup && (
                // In a dialog of its own, so a press there is not one on the card.
                <div onPointerDown={stop}>
                    <WidgetSettingsDialog
                        def={def}
                        instanceId={instanceId}
                        title={title}
                        size={size}
                        sizes={sizes}
                        onResize={onResize}
                        onRemove={onRemove}
                        onModuleSettings={onModuleSettings}
                        onClose={() => setSetup(false)}
                    />
                </div>
            )}
        </div>
    );
};
