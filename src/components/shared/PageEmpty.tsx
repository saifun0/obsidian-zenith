import React, { type FC, type ReactNode } from 'react';

/**
 * What a page, a view or a dialog says when it has nothing to show: one line
 * in the planner's hand, under it what to do about it, and under that, where
 * there is one, the thing to press.
 *
 * There were nine of these — a pictogram in the middle of the pane here, a
 * grey sentence centred there, an icon over two sizes of type in a third —
 * so an empty list of tasks and an empty library did not read as the same
 * app saying the same thing. A card says it in its own, smaller way:
 * `WidgetEmpty`.
 */
export const PageEmpty: FC<{
    lead: ReactNode;
    hint?: ReactNode;
    className?: string;
    children?: ReactNode;
}> = ({ lead, hint, className = '', children }) => (
    <div className={`zenith-pempty ${className}`.trim()}>
        <p className="zenith-pempty__lead">{lead}</p>
        {hint && <p className="zenith-pempty__hint">{hint}</p>}
        {children && <div className="zenith-pempty__act">{children}</div>}
    </div>
);
