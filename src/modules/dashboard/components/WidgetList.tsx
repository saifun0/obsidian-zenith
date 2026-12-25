import React, { useState, type FC } from 'react';
import { Plus } from 'lucide-react';
import { SearchField } from '../../../components/ui/fields';
import { ICON } from '../../../components/shared/iconSize';
import { useTranslation } from '../../../core/i18n';

/** A widget as the list of all of them has it. */
export interface ListedWidget {
    id: string;
    label: string;
    icon?: string;
    /** One line on what the widget shows. */
    description?: string;
    /** May stand on the board more than once. */
    multiple: boolean;
    /** How many of it stand there now. */
    placed: number;
}

interface WidgetListProps {
    widgets: readonly ListedWidget[];
    onAdd: (id: string) => void;
    onRemove: (id: string) => void;
}

/** Names before the list is long enough to be searched rather than read. */
const SEARCH_FROM = 24;

/**
 * Every widget there is, beside the board being arranged: a press puts one on
 * the board, or takes it off again. The whole list, not only what is missing —
 * with everything placed it would otherwise read as having run out.
 */
export const WidgetList: FC<WidgetListProps> = ({ widgets, onAdd, onRemove }) => {
    const t = useTranslation();
    const [query, setQuery] = useState('');
    const q = query.trim().toLocaleLowerCase(t.locale);
    const shown = q
        ? widgets.filter((w) =>
              `${w.label} ${w.description ?? ''}`.toLocaleLowerCase(t.locale).includes(q)
          )
        : widgets;
    return (
        <aside className="zenith-wall" aria-label={t('dashboard.widgets')}>
            <header className="zenith-wall__head">
                <h2>{t('dashboard.widgets')}</h2>
                <span>{t('dashboard.widgets.total', { count: widgets.length })}</span>
            </header>
            {widgets.length >= SEARCH_FROM && (
                <SearchField
                    size="sm"
                    value={query}
                    onChange={setQuery}
                    placeholder={t('dashboard.widgets.searchPlaceholder')}
                />
            )}
            {widgets.length === 0 && (
                <p className="zenith-wempty">{t('dashboard.widgets.enableModules')}</p>
            )}
            <ul className="zenith-wlist">
                {shown.map((w) => {
                    const off = w.placed > 0 && !w.multiple;
                    return (
                        <li key={w.id}>
                            <button
                                type="button"
                                className="zenith-wline"
                                title={w.description}
                                aria-pressed={w.multiple ? undefined : off}
                                onClick={() => (off ? onRemove(w.id) : onAdd(w.id))}
                            >
                                <span className="zenith-wline__name">{w.label}</span>
                                {w.placed > 0 && (
                                    <span className="zenith-wline__end">
                                        {t('dashboard.widgets.onBoard')}
                                    </span>
                                )}
                                {!off && <Plus size={ICON.sm} className="zenith-wline__icon" />}
                            </button>
                        </li>
                    );
                })}
            </ul>
        </aside>
    );
};
