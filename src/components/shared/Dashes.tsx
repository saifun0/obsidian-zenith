import React, { type CSSProperties, type FC } from 'react';

/** More than this and a dash is a dot: the row says a share instead of a count. */
const MAX_DASHES = 31;

/**
 * A count as a row of dashes, the first of them filled: eight books of twelve,
 * twenty-one days of twenty-eight. For what is counted in whole things; a
 * share of something is a bar.
 */
export const Dashes: FC<{ done: number; total: number; label?: string }> = ({
    done,
    total,
    label,
}) => {
    const shown = Math.max(1, Math.min(MAX_DASHES, Math.round(total)));
    const filled = Math.max(
        0,
        Math.min(shown, total > shown ? Math.round((done / total) * shown) : Math.floor(done))
    );
    return (
        <span
            className="zenith-dashes"
            role={label ? 'img' : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
        >
            {Array.from({ length: shown }, (_, i) => (
                <i
                    key={i}
                    className={i < filled ? 'is-on' : undefined}
                    style={{ '--at': i } as CSSProperties}
                />
            ))}
        </span>
    );
};
