import React, { type FC, type ReactNode } from 'react';
import { useTranslation } from '../../../core/i18n';
import { useCardRoom } from '../cardRoom';

/**
 * The line under a card's list: "3 more". It goes where the card's name goes,
 * so a card has one place it leads to and two ways to it — never a third.
 *
 * `children` for a line that says something else about the same place: the
 * prayer card asking for a method to be chosen.
 */
export const CardMore: FC<{ count?: number; children?: ReactNode }> = ({ count = 0, children }) => {
    const t = useTranslation();
    const { open } = useCardRoom();
    if (!children && count <= 0) return null;
    const said = children ?? t('tasks.lines.more', { count });
    if (!open) return <span className="zenith-wmore is-still">{said}</span>;
    return (
        <button type="button" className="zenith-btn zenith-btn--word zenith-wmore" onClick={open}>
            {said}
        </button>
    );
};
