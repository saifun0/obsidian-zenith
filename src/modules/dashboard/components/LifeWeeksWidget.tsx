import React, { useId, type FC } from 'react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useNow } from '../../../core/useNow';
import { toLocalIsoDate } from '../../../core/dateUtils';
import { useZenithStore } from '../../../store';
import { useCardNote, useCardRoom } from '../cardRoom';
import type { DashboardWidgetProps } from '../widgets';
import { fieldRects, lifeField, lifeWeeks } from '../services/lifeWeeks';
import { WidgetEmpty } from './WidgetEmpty';

/** One mark's square in the field's own units, and the dot in it. */
const CELL = 10;
const DOT = 6;

/**
 * A life as a field of dots, one a week, read like a page: what is lived is
 * filled in, and the week under way is in the accent.
 *
 * A few rectangles, not four thousand dots: each region is filled with a
 * one-dot pattern, so the card costs what a clock costs.
 */
export const LifeWeeksWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const birth = useZenithStore((s) => s.settings.dashboardBirthDate);
    const years = useZenithStore((s) => s.settings.dashboardLifeYears);
    const today = toLocalIsoDate(useNow(60 * 60_000));
    const id = useId().replace(/:/g, '');
    const { width } = useCardRoom();

    const life = lifeWeeks(birth, years, today);
    const locale = intlLocale(t.locale);
    useCardNote(
        life &&
            t('lifeWeeks.of', {
                lived: life.lived.toLocaleString(locale),
                total: life.total.toLocaleString(locale),
            })
    );
    if (!life) return <WidgetEmpty>{t('lifeWeeks.empty')}</WidgetEmpty>;
    // The card has not been measured yet: a guess would be drawn, then redrawn.
    if (width <= 0) return null;

    const { cols, rows, cell } = lifeField(life.total, width);
    const now = life.lived - 1;
    const dot = (name: string) => (
        <pattern id={`${id}-${name}`} width={CELL} height={CELL} patternUnits="userSpaceOnUse">
            <circle className={`zenith-life__${name}`} cx={CELL / 2} cy={CELL / 2} r={DOT / 2} />
        </pattern>
    );
    const field = (count: number, name: string) =>
        fieldRects(count, cols).map((r) => (
            <rect
                key={r.y}
                x={r.x * CELL}
                y={r.y * CELL}
                width={r.w * CELL}
                height={r.h * CELL}
                fill={`url(#${id}-${name})`}
            />
        ));

    return (
        <svg
            className="zenith-life"
            width={cols * cell}
            height={rows * cell}
            viewBox={`0 0 ${cols * CELL} ${rows * CELL}`}
            role="img"
            // Named by an element, never by `aria-label`: Obsidian shows a
            // tooltip for anything carrying that, and throws on an <svg>.
            aria-labelledby={`${id}-name`}
        >
            <desc id={`${id}-name`}>
                {t('lifeWeeks.aria', { lived: life.lived, total: life.total })}
            </desc>
            <defs>
                {dot('lived')}
                {dot('left')}
                <clipPath id={`${id}-wipe`}>
                    <rect className="zenith-life__wipe" width={cols * CELL} height={rows * CELL} />
                </clipPath>
            </defs>
            {field(life.total, 'left')}
            <g clipPath={`url(#${id}-wipe)`}>{field(now, 'lived')}</g>
            {life.lived < life.total && (
                <circle
                    className="zenith-life__now"
                    cx={((now % cols) + 0.5) * CELL}
                    cy={(Math.floor(now / cols) + 0.5) * CELL}
                    r={CELL / 2}
                />
            )}
        </svg>
    );
};
