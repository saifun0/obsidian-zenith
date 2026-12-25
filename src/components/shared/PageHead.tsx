import React, { type FC, type ReactNode } from 'react';
import { Menu } from 'obsidian';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';

import { useViewActions } from '../../context/useViewActions';
import { showMenuAt } from '../../core/menuAt';
import { fillMenu, type ViewActionGroup } from '../../core/viewMenu';
import { DotLine } from './DotLine';
import { ICON } from './iconSize';

interface PageHeadProps {
    /**
     * What the page is of — a month, a day, a shelf — not the view's name: the
     * tab above already says "Journal".
     */
    title: ReactNode;
    /**
     * The figures that describe the page, as one quiet line: "27 of the last 30
     * days · streak 5". Each is one fact; the dots between them are put here.
     */
    tally?: ReactNode[];
    /** What the page holds, in a sentence, where a line of figures would do less. */
    lead?: ReactNode;
    /**
     * Marks that belong to the title, right beside it: the arrows that step a
     * month's page to the month before or after.
     */
    beside?: ReactNode;
    /** The marks at the far end — on a phone, lines of the view's "…" menu. */
    tools?: PageTool[];
    /** Marks that need more than a press, beside the tools; the menu gets `menu` for them. */
    children?: ReactNode;
    /** What stands in the "…" menu for `children`. */
    menu?: ViewActionGroup[];
    /**
     * The name of a "…" button that opens `menu` on the page itself, where
     * there is no menu of Obsidian's to put it in.
     */
    more?: string;
    /** What stays on the page wherever the marks went: its one main button. */
    main?: ReactNode;
    /** The page's own tabs, under the sentence. */
    tabs?: ReactNode;
}

/** One mark at the end of a {@link PageHead}. */
export interface PageTool {
    id: string;
    icon: LucideIcon;
    /** The same icon by name, for Obsidian's menu. */
    glyph: string;
    label: string;
    /** The tooltip, where it says more than the label: a key. */
    hint?: string;
    onClick: () => void;
    disabled?: boolean;
    /** For a mark that is a switch: whether it is on. */
    pressed?: boolean;
    /** How many things wait behind it, in its corner; nothing at zero. */
    count?: number;
}

/**
 * The top of a view, as the top of a page: a title in the planner's hand, one
 * line of figures under it, and a few quiet marks at the far end.
 *
 * It is the head the Tasks view has, for the views that had a glyph, the
 * module's name in bold and a row of bordered buttons.
 */
export const PageHead: FC<PageHeadProps> = ({
    title,
    tally,
    beside,
    tools = [],
    children,
    menu = [],
    lead,
    more,
    main,
    tabs,
}) => {
    const inMenu = useViewActions([
        {
            id: 'page',
            actions: tools.map((tool) => ({
                id: tool.id,
                title: tool.label,
                icon: tool.glyph,
                checked: tool.pressed,
                disabled: tool.disabled,
                run: tool.onClick,
            })),
        },
        ...menu,
    ]);
    const marks = !inMenu && (tools.length > 0 || !!children || !!more || !!main);
    const openMenu = (e: React.MouseEvent) => {
        const all = new Menu();
        fillMenu(all, menu);
        showMenuAt(all, e);
    };
    return (
        <header className="zenith-phead">
            <div className="zenith-phead__top">
                {beside ? (
                    <div className="zenith-phead__titled">
                        <h1 className="zenith-phead__title">{title}</h1>
                        <div className="zenith-phead__beside">{beside}</div>
                    </div>
                ) : (
                    <h1 className="zenith-phead__title">{title}</h1>
                )}
                {marks && (
                    <div className="zenith-phead__actions">
                        {tools.map((tool) => (
                            <PageHeadButton
                                key={tool.id}
                                icon={tool.icon}
                                label={tool.label}
                                hint={tool.hint}
                                pressed={tool.pressed}
                                disabled={tool.disabled}
                                count={tool.count}
                                onClick={tool.onClick}
                            />
                        ))}
                        {more && menu.some((group) => group.actions.length > 0) && (
                            <button
                                type="button"
                                className="zenith-phead__btn"
                                aria-label={more}
                                title={more}
                                onClick={openMenu}
                            >
                                <MoreHorizontal size={ICON.lg} />
                            </button>
                        )}
                        {children}
                        {main && <div className="zenith-phead__main">{main}</div>}
                    </div>
                )}
            </div>
            {lead && <p className="zenith-phead__lead">{lead}</p>}
            <DotLine className="zenith-phead__tally" items={tally ?? []} />
            {tabs && <div className="zenith-phead__tabs">{tabs}</div>}
        </header>
    );
};

interface PageHeadButtonProps {
    icon: LucideIcon;
    /** What it does — its tooltip and its name for a screen reader. */
    label: string;
    /** The tooltip, where it says more than the label. */
    hint?: string;
    onClick: () => void;
    disabled?: boolean;
    /** For a mark that is a switch: whether it is on. */
    pressed?: boolean;
    count?: number;
}

/** One of the marks at the end of a {@link PageHead}. */
export const PageHeadButton: FC<PageHeadButtonProps> = ({
    icon: Icon,
    label,
    hint,
    onClick,
    disabled,
    pressed,
    count = 0,
}) => (
    <button
        type="button"
        className={`zenith-phead__btn${pressed ? ' is-on' : ''}`}
        aria-label={label}
        title={hint ?? label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
    >
        <Icon size={ICON.md} />
        {count > 0 && (
            <span className="zenith-phead__count" aria-hidden="true">
                {count > 99 ? '99+' : count}
            </span>
        )}
    </button>
);
