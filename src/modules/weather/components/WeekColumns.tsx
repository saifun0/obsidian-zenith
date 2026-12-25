import React, { type CSSProperties, type FC } from 'react';
import { Cloud } from 'lucide-react';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import { intlLocale, type Translator } from '../../../core/i18n';
import type { WeatherUnit } from '../../../store/settingsSlice';
import { describeWeather } from '../weatherService';
import { temperature } from '../weatherFormat';
import type { DailyForecast } from '../weatherTypes';

/** "чт", "Thu": a forecast date's weekday, short. */
export function weekdayOf(date: string, t: Translator): string {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, (m ?? 1) - 1, d ?? 1)
        .toLocaleDateString(intlLocale(t.locale), { weekday: 'short' })
        .replace('.', '');
}

/**
 * The days ahead side by side, each a column from its coldest to its warmest.
 * The scale is one for the whole week, so a warm day stands higher than a cold
 * one and a changeable day is longer than a flat one.
 */
export const WeekColumns: FC<{ days: DailyForecast[]; unit: WeatherUnit; t: Translator }> = ({
    days,
    unit,
    t,
}) => {
    const low = Math.min(...days.map((d) => d.tempMinC));
    const span = Math.max(...days.map((d) => d.tempMaxC)) - low || 1;
    return (
        <span className="zenith-wx__days" style={{ '--days': days.length } as CSSProperties}>
            {days.map((d, i) => {
                const look = describeWeather(d.code, true);
                return (
                    <span
                        key={d.date}
                        className={`zenith-wx__day${i === 0 ? ' is-today' : ''}`}
                        title={t(look.labelKey)}
                    >
                        <span className="zenith-wx__name">{weekdayOf(d.date, t)}</span>
                        <DynamicIcon name={look.icon} fallback={Cloud} size={ICON.lg} />
                        <span
                            className="zenith-wx__range"
                            style={
                                {
                                    '--from': (d.tempMinC - low) / span,
                                    '--to': (d.tempMaxC - low) / span,
                                    '--at': i,
                                } as CSSProperties
                            }
                        >
                            <b>{temperature(d.tempMaxC, unit)}°</b>
                            <i aria-hidden="true" />
                            <small>{temperature(d.tempMinC, unit)}°</small>
                        </span>
                    </span>
                );
            })}
        </span>
    );
};
