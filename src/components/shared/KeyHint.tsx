import React, { type FC, type ReactNode } from 'react';

/**
 * A key and what it does, at the foot of a window: the key in a small frame,
 * its action in a word beside it. Not drawn on a phone, which has no keys.
 */
export const KeyHint: FC<{ keys: string; children: ReactNode }> = ({ keys, children }) => (
    <span className="zenith-keyhint" aria-hidden="true">
        <kbd>{keys}</kbd>
        {children}
    </span>
);
