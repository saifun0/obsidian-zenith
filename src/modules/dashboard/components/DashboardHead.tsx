import React, { useMemo, type FC, type ReactNode } from 'react';
import { DayLine, type DayLinePart } from '../../../components/shared/DayLine';
import { PageHead, PageHeadButton, type PageTool } from '../../../components/shared/PageHead';
import type { ViewActionGroup } from '../../../core/viewMenu';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { dayTitle } from '../../../core/calendarDates';
import { toLocalIsoDate } from '../../../core/dateUtils';
import { useFeature } from '../../../core/useFeature';
import { useNow } from '../../../core/useNow';
import { useZenithStore } from '../../../store';
import { useListedTasks } from '../../tasks/components/useListedTasks';
import { plainTitle } from '../../tasks/services/titleLinks';
import { formatMinutes } from '../../tasks-calendar/services/calendarTime';
import { dayPlan, planParts } from '../../journal/services/dayPlan';
import { todaysTasks } from '../../journal/services/rituals';
import { useDayClasses } from '../../journal/components/useDayClasses';
import { dayWords, greetingKey } from '../services/dayWords';

interface DashboardHeadProps {
    tools: PageTool[];
    menu?: ViewActionGroup[];
    main?: ReactNode;
    /** What the sentence says instead, once the evening has come. */
    evening?: string | null;
    /** A pane one column wide: the small line, and what is on now as two rows. */
    narrow: boolean;
}

/**
 * The top of the dashboard: what day it is, what is on, when there is time,
 * and the day itself as a line.
 */
export const DashboardHead: FC<DashboardHeadProps> = ({ tools, menu, main, evening, narrow }) => {
    const t = useTranslation();
    const heading = useZenithStore((s) => s.settings.dashboardHeading);
    const headingText = useZenithStore((s) => s.settings.dashboardHeadingText);
    const on = useFeature('dashboard.day');
    const clock = useNow();
    const today = toLocalIsoDate(clock);
    const now = clock.getHours() * 60 + clock.getMinutes();
    const listed = useListedTasks();
    const classes = useDayClasses(today);

    const parts = useMemo<DayLinePart[]>(() => {
        if (!on) return [];
        return planParts(dayPlan(todaysTasks(listed, today), classes), now).map((part) => ({
            ...part,
            title: plainTitle(part.title ?? ''),
            label: plainTitle(part.title ?? ''),
        }));
    }, [on, listed, today, classes, now]);
    const words = dayWords(parts, now);

    const own = heading === 'custom' ? headingText.trim() : '';
    if (!on && !own && heading !== 'greeting') {
        // No head: the marks alone, where they would have stood in it.
        return tools.length > 0 || main ? (
            <div className="zenith-dashboard__marks">
                {tools.map((tool) => (
                    <PageHeadButton
                        key={tool.id}
                        icon={tool.icon}
                        label={tool.label}
                        pressed={tool.pressed}
                        onClick={tool.onClick}
                    />
                ))}
                {main}
            </div>
        ) : null;
    }

    const date = dayTitle(today, intlLocale(t.locale));
    const hello = t(greetingKey(clock.getHours()));
    const title = own || (heading === 'greeting' ? hello : date);
    const free =
        words.free &&
        (words.free.start <= now
            ? t('dashboard.freeUntil', { to: formatMinutes(words.free.end) })
            : t('dashboard.free', {
                  from: formatMinutes(words.free.start),
                  to: formatMinutes(words.free.end),
              }));
    const said = on
        ? [
              title === date ? (narrow || evening ? null : `${hello}.`) : `${date}.`,
              ...(evening
                  ? [evening]
                  : [
                        narrow
                            ? null
                            : words.now
                              ? t('dashboard.now', {
                                    title: words.now.title ?? '',
                                    to: formatMinutes(words.now.end),
                                })
                              : words.next &&
                                t('dashboard.next', {
                                    title: words.next.title ?? '',
                                    at: formatMinutes(words.next.start),
                                }),
                        free,
                    ]),
          ]
              .filter(Boolean)
              .join(' ')
        : undefined;

    return (
        <div className="zenith-dashboard__head">
            <PageHead
                title={title}
                lead={said || undefined}
                tools={tools}
                menu={menu}
                main={main}
            />
            {on && parts.length > 0 && (
                <DayLine
                    parts={parts}
                    now={now}
                    size={narrow ? 'small' : 'full'}
                    freeLabel={(m) => t('dashboard.freeHours', { hours: Math.floor(m / 60) })}
                    label={[date, ...parts.map((p) => `${formatMinutes(p.start)} ${p.title}`)].join(
                        ', '
                    )}
                />
            )}
            {on && narrow && !evening && (words.now || words.next) && (
                <dl className="zenith-dashboard__now">
                    {words.now && (
                        <div className="is-on">
                            <dt>{t('dashboard.row.now')}</dt>
                            <dd>{words.now.title}</dd>
                            <dd>{t('dashboard.until', { to: formatMinutes(words.now.end) })}</dd>
                        </div>
                    )}
                    {words.next && (
                        <div>
                            <dt>{t('dashboard.row.next')}</dt>
                            <dd>{words.next.title}</dd>
                            <dd>{formatMinutes(words.next.start)}</dd>
                        </div>
                    )}
                </dl>
            )}
        </div>
    );
};
