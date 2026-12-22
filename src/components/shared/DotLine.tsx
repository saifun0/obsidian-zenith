import React, { type FC, type ReactNode } from 'react';

interface DotLineProps {
    /** One fact each. Null, undefined and false are left out. */
    items: ReactNode[];
    className?: string;
}

/**
 * A quiet line of facts with a dot between them: "27 of 30 · streak 5".
 *
 * Every fact has a dot before it, the first one too, and the row is set back
 * by the width of one inside a box that clips. Whatever begins a line — the
 * first, or the one that wrapped — has its dot outside the edge, so a dot is
 * only ever seen between two facts. Put after the fact it ended a wrapped line
 * on a dot, and before it, it began the next one with it.
 */
export const DotLine: FC<DotLineProps> = ({ items, className }) => {
    const facts = items.filter((item) => item !== null && item !== undefined && item !== false);
    if (facts.length === 0) return null;
    return (
        <div className={`zenith-dots${className ? ` ${className}` : ''}`}>
            <div className="zenith-dots__row">
                {facts.map((item, i) => (
                    <span className="zenith-dots__fact" key={i}>
                        <span className="zenith-dots__dot" aria-hidden="true">
                            ·
                        </span>
                        {item}
                    </span>
                ))}
            </div>
        </div>
    );
};
