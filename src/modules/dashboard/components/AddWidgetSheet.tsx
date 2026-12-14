import React, { useMemo, useState, type FC } from 'react';
import { Plus, Check, LayoutGrid } from 'lucide-react';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { SearchField } from '../../../components/ui/fields';
import type { WidgetSize } from '../grid/gridTypes';
import { useTranslation, type Translator } from '../../../core/i18n';
import { moduleNameKey } from '../../../core/moduleLabels';

import { ICON } from '../../../components/shared/iconSize';
import { PageEmpty } from '../../../components/shared/PageEmpty';
export interface AddableWidget {
    id: string;
    label: string;
    icon?: string;
    /** One line on what the widget shows. */
    description?: string;
    defaultSize: WidgetSize;
    /** The heading to list it under, when no module of Zenith's owns it. */
    group?: string;
}

interface AddWidgetSheetProps {
    /** Registered widgets not currently on the grid. */
    widgets: AddableWidget[];
    /** Registered widgets already placed — shown as "added". */
    placed: AddableWidget[];
    onAdd: (id: string) => void;
    onRemove: (id: string) => void;
}

/** Show the search box once scanning the list stops being instant. */
const SEARCH_THRESHOLD = 6;

/**
 * The module a widget came from, taken from its namespaced id
 * (`content.overview` → `content`). Widgets without a namespace group together
 * under "Other".
 */
function moduleOf(id: string): string {
    const [head, ...rest] = id.split('.');
    return rest.length > 0 ? head : 'other';
}

function prettyModule(key: string): string {
    return key.charAt(0).toUpperCase() + key.slice(1).replace(/[-_]/g, ' ');
}

/**
 * What a group of the gallery is called: the module's own name, in the user's
 * language. The id made readable is the fallback, not the answer — a module
 * may be called something its id is not (the id `picture` is Utilities), and
 * a heading in English over a list in Russian is one list in two languages.
 */
function groupLabel(key: string, t: Translator): string {
    const nameKey = moduleNameKey(key);
    return t.has(nameKey) ? t(nameKey) : prettyModule(key);
}

/**
 * The widget gallery, a section of the arranging panel — the equivalent of the
 * picker you get from a long-press on a phone home screen.
 *
 * It lists the *whole* catalogue, not just what's missing: with everything
 * placed the panel used to collapse to a single sentence, which read as though
 * the dashboard had run out of widgets. Placed ones stay visible, marked as
 * added and clickable to take them off the grid again.
 */
export const AddWidgetSheet: FC<AddWidgetSheetProps> = ({ widgets, placed, onAdd, onRemove }) => {
    const t = useTranslation();
    const [query, setQuery] = useState('');

    const all = useMemo(
        () => [
            ...widgets.map((w) => ({ ...w, added: false })),
            ...placed.map((w) => ({ ...w, added: true })),
        ],
        [widgets, placed]
    );

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return all;
        return all.filter(
            (w) =>
                w.label.toLowerCase().includes(q) ||
                w.description?.toLowerCase().includes(q) ||
                w.id.toLowerCase().includes(q)
        );
    }, [all, query]);

    // Grouped by source module, available widgets first within each group.
    const groups = useMemo(() => {
        const map = new Map<string, typeof filtered>();
        for (const w of filtered) {
            // Another plugin's widgets are keyed by the name it gave, under a
            // prefix no module id can have: those never hold a colon.
            const key = w.group ? `group:${w.group}` : moduleOf(w.id);
            map.set(key, [...(map.get(key) ?? []), w]);
        }
        return [...map.entries()]
            .map(([key, items]) => ({
                key,
                label: items[0].group ?? groupLabel(key, t),
                items: [...items].sort(
                    (a, b) => Number(a.added) - Number(b.added) || a.label.localeCompare(b.label)
                ),
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [filtered, t]);

    const showSearch = all.length > SEARCH_THRESHOLD;

    return (
        <div className="zenith-add-sheet">
            <div className="zenith-add-sheet__head">
                {/* The count alone: the panel's tab is already the title. */}
                <div className="zenith-add-sheet__title">
                    <span className="zenith-add-sheet__count">
                        {widgets.length > 0
                            ? t('dashboard.widgets.available', { count: widgets.length })
                            : t('dashboard.widgets.allAdded')}
                    </span>
                </div>

                {showSearch && (
                    <SearchField
                        size="sm"
                        className="zenith-add-sheet__search"
                        value={query}
                        onChange={setQuery}
                        placeholder={t('dashboard.widgets.searchPlaceholder')}
                    />
                )}
            </div>

            {all.length === 0 ? (
                <PageEmpty
                    lead={t('dashboard.widgets.noneRegistered')}
                    hint={t('dashboard.widgets.enableModules')}
                />
            ) : filtered.length === 0 ? (
                <PageEmpty lead={t('dashboard.widgets.noMatch', { query: query.trim() })} />
            ) : (
                groups.map((group) => (
                    <section key={group.key} className="zenith-add-sheet__group">
                        {groups.length > 1 && (
                            <div className="zenith-add-sheet__group-label">{group.label}</div>
                        )}
                        <div className="zenith-add-sheet__list">
                            {group.items.map((w) => (
                                <button
                                    key={w.id}
                                    type="button"
                                    className={`zenith-add-sheet__item ${w.added ? 'is-added' : ''}`}
                                    onClick={() => (w.added ? onRemove(w.id) : onAdd(w.id))}
                                    title={
                                        w.added
                                            ? t('dashboard.widget.removeFromDashboard')
                                            : `${t('common.add')} — ${w.label}`
                                    }
                                >
                                    <span className="zenith-add-sheet__icon">
                                        <DynamicIcon
                                            name={w.icon}
                                            fallback={LayoutGrid}
                                            size={ICON.md}
                                        />
                                    </span>

                                    <span className="zenith-add-sheet__text">
                                        <span className="zenith-add-sheet__name">{w.label}</span>
                                        <span className="zenith-add-sheet__meta">
                                            {w.description ??
                                                t('dashboard.widgets.startsAt', {
                                                    size: t(
                                                        `dashboard.widget.size.${w.defaultSize}`
                                                    ).toLocaleLowerCase(t.locale),
                                                })}
                                        </span>
                                    </span>

                                    <span className="zenith-add-sheet__action">
                                        {w.added ? (
                                            <Check size={ICON.sm} />
                                        ) : (
                                            <Plus size={ICON.sm} />
                                        )}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </section>
                ))
            )}
        </div>
    );
};
