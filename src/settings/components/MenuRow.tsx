import React from 'react';
import { ArrowUpRight, ChevronRight } from 'lucide-react';

import { ICON } from '../../components/shared/iconSize';

interface MenuRowProps {
    icon?: React.ReactNode;
    title: string;
    desc?: string;
    /** What the page behind the row is set to now. */
    value?: React.ReactNode;
    /** Another button at the end of the row. */
    aside?: React.ReactNode;
    /** Where the row leads: a page of the settings, or an address on the web. */
    onClick?: () => void;
    href?: string;
}

/**
 * A row that opens something: its name on the left, what is there now on the
 * right. The settings menu, the About page and the profiles are lists of these.
 *
 * A real button or link, so Tab reaches it and Enter opens it.
 */
export const MenuRow: React.FC<MenuRowProps> = ({
    icon,
    title,
    desc,
    value,
    aside,
    onClick,
    href,
}) => {
    const inside = (
        <>
            {icon && <span className="zenith-settings__menu-icon">{icon}</span>}
            <span className={`zenith-settings__menu-text${desc ? ' is-described' : ''}`}>
                <span className="zenith-settings__menu-title">{title}</span>
                {desc && <span className="zenith-settings__menu-desc">{desc}</span>}
            </span>
            {value !== undefined && value !== '' && (
                <span className="zenith-settings__menu-value">{value}</span>
            )}
            {href ? (
                <ArrowUpRight size={ICON.md} className="zenith-settings__menu-chevron" />
            ) : (
                <ChevronRight size={ICON.md} className="zenith-settings__menu-chevron" />
            )}
        </>
    );
    const row = href ? (
        <a
            className="zenith-settings__menu-item"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
        >
            {inside}
        </a>
    ) : (
        <button type="button" className="zenith-settings__menu-item" onClick={onClick}>
            {inside}
        </button>
    );
    if (!aside) return row;
    return (
        <div className="zenith-settings__menu-pair">
            {row}
            {aside}
        </div>
    );
};
