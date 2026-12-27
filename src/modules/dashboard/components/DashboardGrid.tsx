import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type FC,
} from 'react';
import { useZenithStore } from '../../../store';
import type { ZenithSettings } from '../../../store/settingsSlice';
import { useApp } from '../../../context/AppContext';
import { moduleHasSettings, openZenithSettings } from '../../../settings/openSettings';
import { useTranslation } from '../../../core/i18n';
import { widgetDescription, widgetLabel, useDashboardWidgets, widgetSizes } from '../widgets';
import { cardNameOf } from '../widgetConfig';
import {
    addItem,
    layoutsEqual,
    moveItem,
    reconcileLayout,
    relayInOrder,
    reorderIds,
    removeItem,
    resizeItem,
    sortItems,
    unpackBundles,
    type WidgetSizeInfo,
    flowCards,
} from '../grid/gridEngine';
import { useGridDrag } from '../grid/useGridDrag';
import { useElementWidth } from '../grid/useElementWidth';
import { GRID, dimsOf, shouldStack, pxHeight, type WidgetLayoutItem } from '../grid/gridTypes';
import { GridWidget } from './GridWidget';
import { WidgetList, type ListedWidget } from './WidgetList';
import { ArrangeList } from './ArrangeList';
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

/** How tall every card is while the board is being arranged. */
const EDIT_PX = 124;
/** A line of the phone's list, where the board is arranged as an order. */
const LINE_PX = 52;

interface DashboardGridProps {
    editing: boolean;
    onEditingChange: (editing: boolean) => void;
    /** How many cards stand on the board, for the page's head. */
    onCount: (count: number) => void;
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
 * rearranges the board: a phone and a desktop show one desk, not two. There
 * the board is arranged as a list of names, with the same drag code.
 *
 * A saved place is an order, not a position: which card is over which, and on
 * which side. Every card takes one row in it, is drawn one height while the
 * board is arranged, and as tall as its content the rest of the time.
 */
export const DashboardGrid: FC<DashboardGridProps> = ({ editing, onEditingChange, onCount }) => {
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

    const cfg = useMemo(() => ({ ...GRID, rowHeight: EDIT_PX }), []);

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

    /** Where each card's name leads, for the cards that lead somewhere. */
    const openById = useMemo(() => {
        const ways = new Map<string, () => void>();
        for (const [id, def] of defsById) {
            const to = def.opens;
            if (!to) continue;
            ways.set(id, () => {
                to.before?.();
                void plugin.moduleManager.get(to.module)?.activateView();
            });
        }
        return ways;
    }, [defsById, plugin]);

    /** Widths, the starting one and the height, per placed item. */
    const sizesById = useMemo(
        // One row each: see above.
        () => new Map([...defsById].map(([id, def]) => [id, { ...widgetSizes(def), rows: 1 }])),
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
            ...ordered.map((def) => ({ id: def.id, ...widgetSizes(def), rows: 1 })),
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

    /** Every widget there is, by name, and how many of each stand on the board. */
    const listed = useMemo<ListedWidget[]>(
        () =>
            registered
                .filter((def) => !def.retired)
                .map((def) => ({
                    id: def.id,
                    label: widgetLabel(def, t),
                    icon: def.icon,
                    description: widgetDescription(def, t),
                    multiple: !!def.multiple,
                    placed: layout.filter((i) => widgetIdOf(i.id) === def.id).length,
                }))
                .sort((a, b) => a.label.localeCompare(b.label, t.locale)),
        [registered, layout, t]
    );

    useEffect(() => onCount(layout.length), [layout.length, onCount]);

    // The one-column order — the board's reading order.
    const stackItems = useMemo(() => sortItems(layout), [layout]);

    const drag = useGridDrag({
        layout,
        stackItems,
        stackTops: stackItems.map((_, i) => i * LINE_PX),
        stackHeights: stackItems.map(() => LINE_PX),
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
    /** The most a card may take: its widget's rows, at the board's own row. */
    const ceilingPx = (id: string): number => {
        const def = defsById.get(id);
        return pxHeight(def ? widgetSizes(def).rows : 2);
    };
    /**
     * As tall as its content, or the whole height of one that has none to
     * measure. In one column there is no ceiling: the board is as wide as the
     * screen there, and a card that scrolled inside it would take the finger
     * meant for the page.
     */
    const heightPx = (item: WidgetLayoutItem): number => {
        const ceiling = ceilingPx(item.id);
        if (!defsById.get(item.id)?.autoHeight) return ceiling;
        const wants = needed.get(item.id) ?? ceiling;
        return stacked ? wants : Math.min(ceiling, wants);
    };
    // Outside arranging the board flows; while arranging it is a plain grid,
    // so what is dragged is what was saved.
    const flow = editing
        ? null
        : stacked
          ? flowCards(
                stackItems.map((item, y) => ({ ...item, x: 0, y })),
                heightPx,
                cfg.gap,
                1
            )
          : flowCards(layout, heightPx, cfg.gap, cfg.columns);

    const cellStyle = (item: WidgetLayoutItem): CSSProperties => {
        const { w, h } = dimsOf(item, cfg.columns);
        const across = stacked ? '100%' : w * colWidth + (w - 1) * cfg.gap;
        const x = stacked ? 0 : item.x * (colWidth + cfg.gap);
        const y = flow ? (flow.tops.get(item.id) ?? 0) : item.y * (cfg.rowHeight + cfg.gap);
        return {
            transform: `translate3d(${x}px, ${y}px, 0)`,
            width: across,
            height: flow ? heightPx(item) : pxHeight(h, cfg.rowHeight, cfg.gap),
        };
    };

    /** The dragged widget follows the pointer from where it actually sits. */
    const dragStyle = (item: WidgetLayoutItem): CSSProperties => {
        const committed = layout.find((i) => i.id === item.id) ?? item;
        return {
            ...cellStyle(committed),
            transform: `translate3d(${
                committed.x * (colWidth + cfg.gap) + drag.offset.dx
            }px, ${committed.y * (cfg.rowHeight + cfg.gap) + drag.offset.dy}px, 0)`,
        };
    };

    const dropTarget = drag.dragId ? effective.find((i) => i.id === drag.dragId) : undefined;
    const rendered = stacked ? stackItems : sortItems(effective);
    const rowsDown = Math.max(0, ...effective.map((i) => i.y + 1));

    /** On a phone the board is arranged as a list of names. */
    const asList = stacked && editing;
    // Nothing placed and not arranging: a word rather than a void.
    const empty = layout.length === 0 && !editing;

    return (
        <div className={`zenith-board${editing && !stacked ? ' is-arranging' : ''}`}>
            <div
                ref={containerRef}
                className={`zenith-grid ${stacked ? 'is-stacked' : ''} ${
                    editing && !stacked ? 'is-editing' : ''
                }`}
                style={
                    asList || empty
                        ? undefined
                        : {
                              height: flow
                                  ? flow.total
                                  : rowsDown > 0
                                    ? pxHeight(rowsDown, cfg.rowHeight, cfg.gap)
                                    : 0,
                          }
                }
            >
                {empty && (
                    <PageEmpty
                        className="zenith-dashboard__empty"
                        lead={t(listed.length > 0 ? 'dashboard.empty' : 'dashboard.noWidgets')}
                    />
                )}
                {asList && (
                    <ArrangeList
                        items={effectiveStack.flatMap((item) => {
                            const def = defsById.get(item.id);
                            if (!def) return [];
                            const label = cardNameOf(widgetConfig, item.id) || widgetLabel(def, t);
                            return [{ id: item.id, label, icon: def.icon }];
                        })}
                        off={listed.filter((w) => w.multiple || w.placed === 0)}
                        linePx={LINE_PX}
                        drag={drag}
                        homeOf={(id) => stackItems.findIndex((i) => i.id === id)}
                        onMove={(id, by) => {
                            const ids = stackItems.map((i) => i.id);
                            commitStackOrder(reorderIds(ids, id, ids.indexOf(id) + by));
                        }}
                        onAdd={addWidget}
                        onRemove={removeWidget}
                    />
                )}

                {/* Where the dragged widget will land. */}
                {dropTarget && (
                    <div className="zenith-grid__placeholder" style={cellStyle(dropTarget)} />
                )}

                {/* Wait for the first measure so widgets don't flash at x=0. */}
                {width > 0 &&
                    !asList &&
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
                                fresh={freshId === item.id}
                                fit={
                                    def.autoHeight
                                        ? {
                                              ceilingPx: ceilingPx(item.id),
                                              grows: stacked,
                                              onNeeded: reportNeeded,
                                          }
                                        : null
                                }
                                dragProps={{
                                    ...drag.getItemProps(item.id),
                                    // Focusable only while arranging, so tab order
                                    // stays clean during normal use.
                                    tabIndex: editing ? 0 : undefined,
                                    onKeyDown: editing
                                        ? (e: React.KeyboardEvent) => handleItemKey(e, item)
                                        : undefined,
                                    'aria-label': editing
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
                                onOpen={openById.get(item.id)}
                                onModuleSettings={moduleSettingsOf(item.id)}
                            />
                        );
                    })}
            </div>

            {editing && !stacked && (
                <WidgetList widgets={listed} onAdd={addWidget} onRemove={removeWidget} />
            )}
        </div>
    );
};
