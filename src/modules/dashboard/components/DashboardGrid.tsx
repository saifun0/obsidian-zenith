import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type FC,
} from 'react';
import { createPortal } from 'react-dom';
import { useZenithStore } from '../../../store';
import type { ZenithSettings } from '../../../store/settingsSlice';
import { useApp } from '../../../context/AppContext';
import { moduleHasSettings, openZenithSettings } from '../../../settings/openSettings';
import { useTranslation } from '../../../core/i18n';
import { widgetDescription, widgetLabel, useDashboardWidgets, widgetSizes } from '../widgets';
import {
    addItem,
    bottomOf,
    layoutsEqual,
    moveItem,
    reconcileLayout,
    relayInOrder,
    removeItem,
    resizeItem,
    sortItems,
    unpackBundles,
    type WidgetSizeInfo,
    fitLayout,
} from '../grid/gridEngine';
import { useGridDrag } from '../grid/useGridDrag';
import {
    GRID,
    dimsOf,
    shouldStack,
    pxHeight,
    type GridConfig,
    type WidgetLayoutItem,
} from '../grid/gridTypes';
import { GridWidget } from './GridWidget';
import { AddWidgetSheet, type AddableWidget } from './AddWidgetSheet';
import { ArrangePanel } from './ArrangePanel';
import { isCopyId, newCopyId, widgetIdOf } from '../grid/widgetInstances';
import { withoutWidgetConfig } from '../widgetConfig';
import { featureEnabled } from '../../../core/features';

import { PageEmpty } from '../../../components/shared/PageEmpty';

/** Where the keyboard is typing — its keys are the field's, not the board's. */
const isTypingTarget = (el: EventTarget | null) =>
    el instanceof HTMLElement &&
    (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * Arrow keys nudge the focused widget one cell — the keyboard equivalent of
 * dragging, so arranging doesn't require a pointer at all.
 */
const ARROW_DELTA: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
};

/** Track an element's content width (0 until first measure). */
function useElementWidth<T extends HTMLElement>(ref: React.RefObject<T>): number {
    const [width, setWidth] = useState(0);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        setWidth(el.getBoundingClientRect().width);
        const ro = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width ?? 0;
            setWidth((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [ref]);

    return width;
}

/**
 * Running pixel tops for a one-column stack of the given items.
 *
 * `needed` is what the cards that follow their content want, in px. In one
 * column there is nothing beside a card to line up with, so such a card is
 * exactly as tall as its content — no rounding up to a row — and never taller
 * than the height it was given.
 */
function stackGeometry(
    items: WidgetLayoutItem[],
    cfg: GridConfig,
    needed?: ReadonlyMap<string, number>
): { tops: number[]; heights: number[]; total: number } {
    const heights = items.map((i) => {
        const ceiling = pxHeight(dimsOf(i, cfg.columns).h, cfg.rowHeight, cfg.gap);
        const px = needed?.get(i.id);
        return px === undefined ? ceiling : Math.min(ceiling, Math.max(px, 1));
    });
    const tops: number[] = [];
    let y = 0;
    for (const h of heights) {
        tops.push(y);
        y += h + cfg.gap;
    }
    return { tops, heights, total: Math.max(0, y - cfg.gap) };
}

/** The arranging panel, when it is open: where to draw it. */
export interface ArrangePanelSlot {
    host: HTMLElement;
    onClose: () => void;
}

interface DashboardGridProps {
    editing: boolean;
    onEditingChange: (editing: boolean) => void;
    panel: ArrangePanelSlot | null;
}

/**
 * DashboardGrid — renders the widget grid from the saved layout.
 *
 * The saved layout is reconciled against what's actually registered on every
 * render (see `reconcileLayout`): newly registered widgets get auto-placed,
 * widgets from unloaded modules drop out, and the repaired result is written
 * back so the two never drift apart.
 *
 * Below `GRID_STACK_BREAKPOINT` the grid becomes a single column, read in the
 * board's own order — top to bottom, left to right. Rearranging there
 * rearranges the board: a phone and a desktop show one desk, not two. Both
 * views position their cards absolutely, which lets the same drag code serve
 * each of them.
 */
export const DashboardGrid: FC<DashboardGridProps> = ({ editing, onEditingChange, panel }) => {
    /* One card at a time: two open settings faces would be two panels
       competing for the same attention, and the whole point of putting them
       on the card is that there is only ever one. */
    const [flippedId, setFlippedId] = useState<string | null>(null);
    /* The card the gallery has just put on the board. It is added wherever
       there is room, which on a long board is often off screen — so it is
       brought into view and marked for a moment, rather than left for the
       user to go and look for. */
    const [freshId, setFreshId] = useState<string | null>(null);
    /* What each card that follows its content has said it needs, in px. The
       cards report it (see `GridWidget`); this is only where it is kept. */
    const [needed, setNeeded] = useState<ReadonlyMap<string, number>>(() => new Map());
    const reportNeeded = useCallback((id: string, px: number) => {
        setNeeded((prev) => (prev.get(id) === px ? prev : new Map(prev).set(id, px)));
    }, []);

    const t = useTranslation();
    const { plugin } = useApp();
    const allRegistered = useDashboardWidgets();
    // A widget whose feature is off is gone the same way a disabled module's
    // widget is. The selector returns a string so a settings write that does
    // not flip any of these features does not re-render the board.
    const switchedOff = useZenithStore((s) =>
        allRegistered
            .filter((def) => def.feature && !featureEnabled(s.settings, def.feature))
            .map((def) => def.id)
            .join('\n')
    );
    const registered = useMemo(() => {
        const off = new Set(switchedOff.split('\n'));
        return allRegistered.filter((def) => !off.has(def.id));
    }, [allRegistered, switchedOff]);
    const savedLayout = useZenithStore((s) => s.settings.dashboardLayout);
    const savedBundles = useZenithStore((s) => s.settings.dashboardBundles);
    const hiddenWidgetIds = useZenithStore((s) => s.settings.hiddenWidgetIds);
    const widgetOrder = useZenithStore((s) => s.settings.widgetOrder);
    // Read here only so a deleted copy can take its bucket with it; the cards
    // themselves subscribe to their own bucket and to nothing else.
    const widgetConfig = useZenithStore((s) => s.settings.widgetConfig);
    const updateSettings = useZenithStore((s) => s.updateSettings);

    const cfg = GRID;

    const containerRef = useRef<HTMLDivElement>(null);
    const width = useElementWidth(containerRef);
    const stacked = shouldStack(width);

    /**
     * The saved board, with the bundles a board from before stage 11 had laid
     * out as the cards they held, where the bundle stood. Once written back the
     * board has none left to lay out; the bundles themselves stay in the file,
     * unread, for a downgrade.
     */
    const board = useMemo(
        () => unpackBundles(savedLayout, savedBundles),
        [savedLayout, savedBundles]
    );

    /**
     * What the board keeps for widgets that are switched off right now.
     *
     * Turning a module or a feature off takes its widgets out of the registry,
     * and everything below is worked out from the registry — so every write
     * from here used to save a board without them: their places and their `#2`
     * copies, gone for good the moment the board was open while they were off.
     * They are parked instead: not drawn, not in the way, written back with
     * every save, and found where they were when the widget comes back.
     */
    const registeredIds = useMemo(() => new Set(registered.map((d) => d.id)), [registered]);
    const parkedLayout = useMemo(
        () => board.filter((item) => !registeredIds.has(widgetIdOf(item.id))),
        [board, registeredIds]
    );
    const withParked = useCallback(
        (next: WidgetLayoutItem[]) => {
            const ids = new Set(next.map((i) => i.id));
            return [...next, ...parkedLayout.filter((i) => !ids.has(i.id))];
        },
        [parkedLayout]
    );
    /** `updateSettings`, with the parked board written back alongside. */
    const save = useCallback(
        (patch: Partial<ZenithSettings>) => {
            const next = { ...patch };
            if (patch.dashboardLayout) next.dashboardLayout = withParked(patch.dashboardLayout);
            updateSettings(next);
        },
        [updateSettings, withParked]
    );

    /**
     * Copies beyond the first, wherever they are standing.
     *
     * They come from the saved board rather than from the registry, because
     * that is the only record that they exist: the registry knows the widget
     * may be copied, not how many times the user did it.
     */
    const copyIds = useMemo(() => new Set(board.map((item) => item.id).filter(isCopyId)), [board]);

    /**
     * Everything the grid can be asked about, keyed by *layout* id.
     *
     * A copy answers to the definition it was copied from, so it is entered
     * here under its own id. That is what lets the rest of this component — and
     * the drag — go on doing a plain map lookup instead of each learning to
     * strip a copy number.
     */
    const defsById = useMemo(() => {
        const map = new Map(registered.map((def) => [def.id, def]));
        for (const id of copyIds) {
            const def = map.get(widgetIdOf(id));
            if (def) map.set(id, def);
        }
        return map;
    }, [registered, copyIds]);

    /**
     * The way from a card to its module's settings page, when there is one.
     *
     * Most of what a card shows is decided there rather than on its back — a
     * back holds what differs between two copies of one widget, and a card
     * there can only be one of has nothing of the kind. The module is the
     * widget id's namespace, as in the gallery (`weather.now` → `weather`).
     */
    const moduleSettingsOf = useCallback(
        (id: string): (() => void) | undefined => {
            const def = defsById.get(id);
            const [moduleId, ...rest] = (def?.id ?? '').split('.');
            if (rest.length === 0 || !moduleHasSettings(plugin, moduleId)) return undefined;
            return () => openZenithSettings(plugin, moduleId);
        },
        [defsById, plugin]
    );

    /** Widths, the starting one and the height, per placed item. */
    const sizesById = useMemo(
        () => new Map([...defsById].map(([id, def]) => [id, widgetSizes(def)])),
        [defsById]
    );

    /**
     * Widgets available for placement, in the user's preferred order. Widgets
     * listed in `widgetOrder` come first; the rest keep registration order
     * (which the registry already sorts by each widget's `order`).
     */
    const available = useMemo<WidgetSizeInfo[]>(() => {
        const rank = new Map(widgetOrder.map((id, i) => [id, i]));
        // A retired widget goes on working where it stands, and is never put
        // on a board that does not have it: another card does its work there.
        const onBoard = new Set(board.map((item) => item.id));
        const ordered = registered
            .filter((def) => !def.retired || onBoard.has(def.id))
            .sort((a, b) => {
                const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
                const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
                return ra - rb;
            });
        return [
            ...ordered.map((def) => ({ id: def.id, ...widgetSizes(def) })),
            // Copies are never auto-placed — they exist only because someone
            // asked for them — so they enter the list from the board they are
            // already on rather than from the registry.
            ...[...copyIds]
                .map((id): WidgetSizeInfo | null => {
                    const info = sizesById.get(id);
                    return info ? { id, ...info } : null;
                })
                .filter((info): info is WidgetSizeInfo => !!info),
        ];
    }, [registered, board, widgetOrder, copyIds, sizesById]);

    const layout = useMemo(
        () => reconcileLayout(board, available, hiddenWidgetIds, cfg.columns),
        [board, available, hiddenWidgetIds, cfg.columns]
    );

    // Persist the repaired layout so settings and reality stay in sync. Guarded
    // by an equality check so this can't loop.
    useEffect(() => {
        // Compared with the parked widgets put back, as `save` writes them —
        // without them the two never matched, and this would write for ever.
        if (!layoutsEqual(withParked(layout), savedLayout)) {
            save({ dashboardLayout: layout });
        }
    }, [layout, savedLayout, save, withParked]);

    useEffect(() => {
        if (!freshId) return;
        const card = containerRef.current?.querySelector<HTMLElement>(
            `[data-instance-id="${CSS.escape(freshId)}"]`
        );
        card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        const timer = window.setTimeout(() => setFreshId(null), 1500);
        return () => window.clearTimeout(timer);
        // The layout is named so the scroll waits for the card to be on the board.
    }, [freshId, layout]);

    const colWidth = width > 0 ? (width - (cfg.columns - 1) * cfg.gap) / cfg.columns : 0;

    const commitLayout = useCallback(
        (next: WidgetLayoutItem[]) => save({ dashboardLayout: next }),
        [save]
    );
    /* The one-column view has no order of its own: a card moved there is
       moved on the board, which is then read in the new order. */
    const commitStackOrder = useCallback(
        (ids: string[]) => commitLayout(relayInOrder(layout, ids, cfg.columns)),
        [commitLayout, layout, cfg.columns]
    );
    const enterEditing = useCallback(() => onEditingChange(true), [onEditingChange]);

    /**
     * Removal has to record the widget in `hiddenWidgetIds` as well — otherwise
     * `reconcileLayout` would treat it as newly registered and put it straight
     * back on the next render.
     */
    const removeWidget = useCallback(
        (id: string) => {
            // A further copy has nowhere to be put back to — it is not in the
            // registry and the add panel offers the widget, not this one of it
            // — so taking it off the board deletes it, settings and all. Hiding
            // it instead would leave a bucket behind for whichever copy was
            // next given the same number to inherit.
            if (isCopyId(id)) {
                save({
                    dashboardLayout: removeItem(layout, id, cfg.columns),
                    widgetConfig: withoutWidgetConfig(widgetConfig, id),
                });
                return;
            }
            save({
                hiddenWidgetIds: hiddenWidgetIds.includes(id)
                    ? hiddenWidgetIds
                    : [...hiddenWidgetIds, id],
                dashboardLayout: removeItem(layout, id, cfg.columns),
            });
        },
        [hiddenWidgetIds, layout, save, cfg.columns, widgetConfig]
    );

    const addWidget = useCallback(
        (id: string) => {
            // Asking again for a widget that is already standing there means one
            // more of it, not "put it back" — and only for the widgets that say
            // they can be copied. For everything else the id is already free,
            // because the panel only offers what is off the board.
            const onBoard = layout.some((i) => i.id === id);
            const target =
                defsById.get(id)?.multiple && onBoard
                    ? newCopyId(
                          id,
                          layout.map((i) => i.id)
                      )
                    : id;
            const info = sizesById.get(id);
            save({
                hiddenWidgetIds: hiddenWidgetIds.filter((h) => h !== target),
                dashboardLayout: addItem(
                    layout,
                    target,
                    info?.defaultSize ?? 'sm',
                    cfg.columns,
                    info?.rows
                ),
            });
            setFreshId(target);
        },
        [hiddenWidgetIds, layout, defsById, sizesById, save, cfg.columns]
    );

    const handleItemKey = useCallback(
        (e: React.KeyboardEvent, item: WidgetLayoutItem) => {
            const delta = ARROW_DELTA[e.key];
            if (!delta) return;
            // Only the card itself moves the card: an arrow in a field on it
            // moves the caret, and used to move the whole card as well.
            if (isTypingTarget(e.target)) return;
            e.preventDefault();
            commitLayout(
                moveItem(layout, item.id, item.x + delta[0], item.y + delta[1], cfg.columns)
            );
        },
        [commitLayout, layout, cfg.columns]
    );

    const describe = useCallback(
        (def: (typeof registered)[number]): AddableWidget => ({
            id: def.id,
            label: widgetLabel(def, t),
            icon: def.icon,
            description: widgetDescription(def, t),
            defaultSize: widgetSizes(def).defaultSize,
            group: def.group,
        }),
        // `widgetLabel` reads the translator, so an empty list froze every
        // widget name in the language the dashboard first rendered in.
        [t]
    );

    /** Registered widgets that aren't currently on the grid. */
    const addable = useMemo<AddableWidget[]>(() => {
        const placed = new Set(layout.map((i) => i.id));
        // A widget that can be copied never leaves the offer: its button means
        // "one more", and there is no state in which that stops making sense.
        return registered
            .filter((def) => !def.retired && (def.multiple || !placed.has(def.id)))
            .map(describe);
    }, [registered, layout, describe]);

    /** Widgets already on the grid — listed as "added" so the sheet shows the
        whole catalogue rather than looking empty once everything is placed. */
    const placedWidgets = useMemo<AddableWidget[]>(() => {
        const placed = new Set(layout.map((i) => i.id));
        // Copyable widgets are left out: a tick that removes "the" picture says
        // nothing about which of three, and the card's own × does say it.
        return registered.filter((def) => !def.multiple && placed.has(def.id)).map(describe);
    }, [registered, layout, describe]);

    // The one-column order — the board's reading order — and its geometry
    // (what a drag measures against).
    const stackItems = useMemo(() => sortItems(layout), [layout]);
    const committedStack = useMemo(() => stackGeometry(stackItems, cfg), [stackItems, cfg]);

    useEffect(() => {
        // Leaving arrange mode puts every card face up again: whatever was
        // being set up there is done with.
        if (!editing) setFlippedId(null);
    }, [editing]);

    // Esc turns a card back, the way it leaves arrange mode.
    useEffect(() => {
        if (!flippedId) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setFlippedId(null);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [flippedId]);

    const drag = useGridDrag({
        layout,
        stackItems,
        stackTops: committedStack.tops,
        stackHeights: committedStack.heights,
        colWidth,
        cols: cfg.columns,
        rowHeight: cfg.rowHeight,
        gap: cfg.gap,
        editing,
        stacked,
        containerRef,
        onCommitLayout: commitLayout,
        onCommitStackOrder: commitStackOrder,
        onLongPress: enterEditing,
    });

    const effective = drag.preview ?? layout;
    const effectiveStack = useMemo(() => {
        if (!drag.stackPreview) return stackItems;
        const byId = new Map(stackItems.map((i) => [i.id, i]));
        return drag.stackPreview
            .map((id) => byId.get(id))
            .filter((i): i is WidgetLayoutItem => !!i);
    }, [drag.stackPreview, stackItems]);
    /* Which cards follow their content right now. Not while arranging: there
       every card is its saved cell, so what is dragged is what was saved, and
       the ceilings can be seen for what they are. */
    const follows = useCallback(
        (item: WidgetLayoutItem) => !editing && !!defsById.get(item.id)?.autoHeight,
        [editing, defsById]
    );
    const neededNow = useMemo(() => {
        const map = new Map<string, number>();
        for (const item of effective) {
            // A card turned over stands at the height it was given, not at its
            // content's: its back is a form, which a card fitted to one line
            // of text has no room for.
            if (item.id === flippedId) continue;
            const px = needed.get(item.id);
            if (px !== undefined && follows(item)) map.set(item.id, px);
        }
        return map;
    }, [effective, needed, follows, flippedId]);

    /** The grid as it is drawn: fitted cards at the rows they need, the rest floated up. */
    const shown = useMemo(
        () => fitLayout(effective, neededNow, cfg.rowHeight, cfg.gap, cfg.columns),
        [effective, neededNow, cfg.rowHeight, cfg.gap, cfg.columns]
    );
    const liveStack = useMemo(
        () => stackGeometry(effectiveStack, cfg, neededNow),
        [effectiveStack, cfg, neededNow]
    );
    const stackIndexById = useMemo(
        () => new Map(effectiveStack.map((i, idx) => [i.id, idx])),
        [effectiveStack]
    );

    // Nothing placed and not arranging: nudge the user rather than show a void.
    // While arranging, fall through so the add panel below is reachable.
    if (layout.length === 0 && !editing) {
        return (
            <PageEmpty
                className="zenith-dashboard__empty"
                lead={t(addable.length > 0 ? 'dashboard.empty' : 'dashboard.noWidgets')}
            />
        );
    }

    const cellStyle = (item: WidgetLayoutItem): CSSProperties => {
        const { w, h } = dimsOf(item, cfg.columns);
        if (stacked) {
            const idx = stackIndexById.get(item.id) ?? 0;
            return {
                transform: `translate3d(0, ${liveStack.tops[idx] ?? 0}px, 0)`,
                width: '100%',
                height: liveStack.heights[idx] ?? pxHeight(h, cfg.rowHeight, cfg.gap),
            };
        }
        return {
            transform: `translate3d(${item.x * (colWidth + cfg.gap)}px, ${
                item.y * (cfg.rowHeight + cfg.gap)
            }px, 0)`,
            width: w * colWidth + (w - 1) * cfg.gap,
            height: pxHeight(h, cfg.rowHeight, cfg.gap),
        };
    };

    /** The dragged widget follows the pointer from where it actually sits. */
    const dragStyle = (item: WidgetLayoutItem): CSSProperties => {
        const committed = layout.find((i) => i.id === item.id) ?? item;
        const { w, h } = dimsOf(committed, cfg.columns);
        if (stacked) {
            const idx = stackItems.findIndex((i) => i.id === item.id);
            const top = (committedStack.tops[idx] ?? 0) + drag.offset.dy;
            return {
                transform: `translate3d(0, ${top}px, 0)`,
                width: '100%',
                height: pxHeight(h, cfg.rowHeight, cfg.gap),
            };
        }
        return {
            transform: `translate3d(${
                committed.x * (colWidth + cfg.gap) + drag.offset.dx
            }px, ${committed.y * (cfg.rowHeight + cfg.gap) + drag.offset.dy}px, 0)`,
            width: w * colWidth + (w - 1) * cfg.gap,
            height: pxHeight(h, cfg.rowHeight, cfg.gap),
        };
    };

    const dropTarget = drag.dragId
        ? (stacked ? effectiveStack : effective).find((i) => i.id === drag.dragId)
        : undefined;

    const rendered = stacked ? effectiveStack : sortItems(shown);
    /** The height a card was given — its ceiling, when it follows its content. */
    const ceilingPx = (id: string): number => {
        const saved = layout.find((i) => i.id === id);
        return saved ? pxHeight(dimsOf(saved, cfg.columns).h, cfg.rowHeight, cfg.gap) : 0;
    };

    return (
        <>
            <div
                ref={containerRef}
                className={`zenith-grid ${stacked ? 'is-stacked' : ''} ${
                    editing ? 'is-editing' : ''
                } ${drag.dragId ? 'is-dragging-any' : ''} ${flippedId ? 'has-flipped' : ''}`}
                style={{
                    height: stacked
                        ? liveStack.total
                        : pxHeight(bottomOf(shown, cfg.columns), cfg.rowHeight, cfg.gap),
                }}
            >
                {/* Where the dragged widget will land. */}
                {dropTarget && (
                    <div className="zenith-grid__placeholder" style={cellStyle(dropTarget)} />
                )}

                {/* Wait for the first measure so widgets don't flash at x=0. */}
                {width > 0 &&
                    rendered.map((item) => {
                        const def = defsById.get(item.id);
                        if (!def) return null;
                        const isDragging = drag.dragId === item.id;
                        return (
                            <GridWidget
                                key={item.id}
                                def={def}
                                instanceId={item.id}
                                style={isDragging ? dragStyle(item) : cellStyle(item)}
                                editing={editing}
                                dragging={isDragging}
                                flipped={flippedId === item.id}
                                fresh={freshId === item.id}
                                fit={
                                    follows(item)
                                        ? { ceilingPx: ceilingPx(item.id), onNeeded: reportNeeded }
                                        : null
                                }
                                onFlip={(on) => setFlippedId(on ? item.id : null)}
                                dragProps={{
                                    ...drag.getItemProps(item.id),
                                    // Focusable only while arranging, so tab order
                                    // stays clean during normal use.
                                    tabIndex: editing && !stacked ? 0 : undefined,
                                    onKeyDown:
                                        editing && !stacked
                                            ? (e: React.KeyboardEvent) => handleItemKey(e, item)
                                            : undefined,
                                    'aria-label':
                                        editing && !stacked
                                            ? t('dashboard.widget.arrangeHint', {
                                                  name: widgetLabel(def, t),
                                              })
                                            : undefined,
                                }}
                                size={item.size}
                                sizes={sizesById.get(item.id)?.sizes ?? [item.size]}
                                onResize={(next) =>
                                    commitLayout(resizeItem(layout, item.id, next, cfg.columns))
                                }
                                onRemove={() => removeWidget(item.id)}
                                onModuleSettings={moduleSettingsOf(item.id)}
                            />
                        );
                    })}
            </div>

            {/* The gallery, in the panel beside the board. */}
            {editing &&
                panel &&
                createPortal(
                    <ArrangePanel onClose={panel.onClose}>
                        <AddWidgetSheet
                            widgets={addable}
                            placed={placedWidgets}
                            onAdd={addWidget}
                            onRemove={removeWidget}
                        />
                    </ArrangePanel>,
                    panel.host
                )}
        </>
    );
};
