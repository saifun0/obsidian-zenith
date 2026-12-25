import React, { type FC } from 'react';
import { GripVertical, LayoutGrid, Plus } from 'lucide-react';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { Switch } from '../../../components/shared/Switch';
import { ICON } from '../../../components/shared/iconSize';
import { useTranslation } from '../../../core/i18n';
import type { GridDragApi } from '../grid/useGridDrag';
import type { ListedWidget } from './WidgetList';

interface ArrangeListProps {
    /** The cards on the board, in the order they are drawn right now. */
    items: ReadonlyArray<{ id: string; label: string; icon?: string }>;
    /** What can be put on it. */
    off: readonly ListedWidget[];
    /** The height of a line, which the drag measures by. */
    linePx: number;
    drag: GridDragApi;
    /** Where a card stood before it was picked up. */
    homeOf: (id: string) => number;
    /** Move a card up or down the order, from the keyboard. */
    onMove: (id: string, by: number) => void;
    onAdd: (id: string) => void;
    onRemove: (id: string) => void;
}

/**
 * The board on a narrow pane, while it is being arranged: its cards as lines
 * in their order from top to bottom, each with a grip and a switch.
 */
export const ArrangeList: FC<ArrangeListProps> = ({
    items,
    off,
    linePx,
    drag,
    homeOf,
    onMove,
    onAdd,
    onRemove,
}) => {
    const t = useTranslation();
    return (
        <div className="zenith-order">
            <p className="zenith-order__say">{t('dashboard.order')}</p>
            <ul className="zenith-order__list" style={{ height: items.length * linePx }}>
                {items.map((item, i) => {
                    const held = drag.dragId === item.id;
                    const y = held ? homeOf(item.id) * linePx + drag.offset.dy : i * linePx;
                    return (
                        <li
                            key={item.id}
                            className={held ? 'is-held' : undefined}
                            style={{ height: linePx, transform: `translate3d(0, ${y}px, 0)` }}
                        >
                            <span
                                className="zenith-order__grip"
                                role="button"
                                tabIndex={0}
                                aria-label={t('dashboard.widget.arrangeHint', { name: item.label })}
                                onKeyDown={(e) => {
                                    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
                                    if (!by) return;
                                    e.preventDefault();
                                    onMove(item.id, by);
                                }}
                                {...drag.getItemProps(item.id)}
                            >
                                <GripVertical size={ICON.md} />
                            </span>
                            <DynamicIcon name={item.icon} fallback={LayoutGrid} size={ICON.lg} />
                            <span className="zenith-order__name">{item.label}</span>
                            <Switch checked label={item.label} onChange={() => onRemove(item.id)} />
                        </li>
                    );
                })}
            </ul>
            {off.length > 0 && (
                <ul className="zenith-order__off">
                    {off.map((w) => (
                        <li key={w.id} style={{ height: linePx }}>
                            <DynamicIcon name={w.icon} fallback={LayoutGrid} size={ICON.lg} />
                            <span className="zenith-order__name">{w.label}</span>
                            {w.multiple ? (
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                                    aria-label={`${t('common.add')}: ${w.label}`}
                                    onClick={() => onAdd(w.id)}
                                >
                                    <Plus size={ICON.md} />
                                </button>
                            ) : (
                                <Switch
                                    checked={false}
                                    label={w.label}
                                    onChange={() => onAdd(w.id)}
                                />
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
