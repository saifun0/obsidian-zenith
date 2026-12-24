import React from 'react';
import { ICON_LINE_HEIGHT, ICON_LINES, ICON_SUN } from '../../core/brandIcon';

/** Zenith's mark as the ribbon shows it — the shapes of `core/brandIcon.ts`. */
export const ZenithMark: React.FC<{ size?: number; className?: string }> = ({
    size = 20,
    className,
}) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        stroke="none"
        className={className}
        aria-hidden="true"
    >
        <path d={ICON_SUN} />
        {ICON_LINES.map((l) => (
            <rect
                key={l.y}
                x={l.x}
                y={l.y}
                width={l.width}
                height={ICON_LINE_HEIGHT}
                rx={ICON_LINE_HEIGHT / 2}
                fillOpacity={l.opacity}
            />
        ))}
    </svg>
);
