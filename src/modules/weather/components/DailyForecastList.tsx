import React, { type CSSProperties, type FC } from 'react';
import { Cloud } from 'lucide-react';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import type { Translator } from '../../../core/i18n';
import type { WeatherUnit } from '../../../store/settingsSlice';
import { describeWeather } from '../weatherService';
import { temperature } from '../weatherFormat';
import type { DailyForecast } from '../weatherTypes';
import { weekdayOf } from './WeekColumns';

/** Under this a day reads as dry. */
const WET = 30;

/**
 * The days ahead as lines: the weather, the chance of rain where there is one,
 * and the day's range on a scale shared by the whole list.
 */
export const DailyForecastList: FC<{ daily: DailyForecast[]; unit: WeatherUnit; t: Translator }> = ({
    daily,
    unit,
    t,
}) => {
    const low = Math.min(...daily.map((d) => d.tempMinC));
    const span = Math.max(...daily.map((d) => d.tempMaxC)) - low || 1;
    return (
        <ul className="zenith-wx__list">
            {daily.map((d, i) => {
                const look = describeWeather(d.code, true);
                const name = i === 0 ? t('weather.today') : weekdayOf(d.date, t);
                return (
                    <li key={d.date} title={t(look.labelKey)}>
                        <span className="zenith-wx__list-name">
                            {name.charAt(0).toLocaleUpperCase(t.locale) + name.slice(1)}
                        </span>
                        <DynamicIcon name={look.icon} fallback={Cloud} size={ICON.lg} />
                        <span className="zenith-wx__list-wet">
                            {d.precipProb >= WET ? `${d.precipProb}%` : ''}
                        </span>
                        <span className="zenith-wx__list-low">{temperature(d.tempMinC, unit)}°</span>
                        <span
                            className="zenith-wx__scale"
                            style={
                                {
                                    '--from': `${((d.tempMinC - low) / span) * 100}%`,
                                    '--to': `${((d.tempMaxC - low) / span) * 100}%`,
                                    '--at': i,
                                } as CSSProperties
                            }
                            aria-hidden="true"
                        >
                            <i />
                        </span>
                        <span className="zenith-wx__list-high">
                            {temperature(d.tempMaxC, unit)}°
                        </span>
                    </li>
                );
            })}
        </ul>
    );
};
