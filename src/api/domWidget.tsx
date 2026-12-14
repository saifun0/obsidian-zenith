import React, { useEffect, useRef, type FC } from 'react';
import type { DashboardWidgetProps } from '../modules/dashboard/widgets';
import { resolveLocale, translate, type Locale } from '../core/i18n';
import { useZenithStore } from '../store';
import type { ZenithWidget, ZenithWidgetSize } from './types';

/**
 * Another plugin's widget, on Zenith's board.
 *
 * A companion does not share Zenith's copy of React — two copies of React in
 * one tree do not work — so it draws into a plain element instead, the way
 * Obsidian's own views do, and this is the React component that gives it one.
 * It draws again, after its cleanup, when the card's size or the language
 * changes, and once more when it is taken off the board.
 *
 * A widget that throws is the card's problem, not the board's: the reason is
 * shown in its place, and every other card goes on.
 */
export function domWidgetComponent(
    widget: Pick<ZenithWidget, 'render'>,
    owner: string
): FC<DashboardWidgetProps> {
    const DomWidget: FC<DashboardWidgetProps> = ({ size, instanceId }) => {
        const ref = useRef<HTMLDivElement>(null);
        const locale = useZenithStore((s) => resolveLocale(s.settings.language));
        const width: ZenithWidgetSize = size === 'sm' ? 'sm' : 'md';
        const id = instanceId ?? '';

        useEffect(() => {
            const el = ref.current;
            if (!el) return;
            let cleanup: (() => void) | void = undefined;
            try {
                cleanup = widget.render(el, { size: width, instanceId: id, locale });
            } catch (err) {
                showFailure(el, owner, locale, err);
            }
            return () => {
                try {
                    if (typeof cleanup === 'function') cleanup();
                } catch (err) {
                    console.error(`Zenith: widget of "${owner}" failed to clean up`, err);
                }
                el.empty();
            };
        }, [width, id, locale]);

        return <div ref={ref} className="zenith-api-widget" />;
    };
    DomWidget.displayName = `ZenithApiWidget(${owner})`;
    return DomWidget;
}

function showFailure(el: HTMLElement, owner: string, locale: Locale, err: unknown): void {
    console.error(`Zenith: widget of "${owner}" failed to draw`, err);
    el.empty();
    el.createDiv({
        cls: 'zenith-wempty zenith-api-widget__failed',
        text: translate(locale, 'api.widget.failed', {
            plugin: owner,
            reason: err instanceof Error ? err.message : String(err),
        }),
    });
}
