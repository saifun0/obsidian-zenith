import React, { type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import type { WeatherUnit } from '../../../store/settingsSlice';
import { temperature } from '../weatherFormat';
import type { HourlyForecast } from '../weatherTypes';

const HOURS = 12;
/** The drawing's own units; it is stretched to the width it gets. */
const W = 480;
const H = 72;
const TOP = 20;

/** The first hour from now on that is likely wet, for the line under the curve. */
export function rainAhead(hourly: readonly HourlyForecast[]): HourlyForecast | undefined {
    return hourly.slice(0, HOURS).find((h) => h.precipProb >= 50);
}

/**
 * The hours ahead as one line: where it starts, how high it gets, and every
 * third hour named under it.
 */
export const HourCurve: FC<{ hourly: HourlyForecast[]; unit: WeatherUnit; t: Translator }> = ({
    hourly,
    unit,
    t,
}) => {
    const hours = hourly.slice(0, HOURS);
    if (hours.length < 3) return null;
    const temps = hours.map((h) => h.tempC);
    const low = Math.min(...temps);
    const span = Math.max(...temps) - low || 1;
    const x = (i: number) => (i / (hours.length - 1)) * W;
    const y = (c: number) => TOP + (1 - (c - low) / span) * (H - TOP - 6);
    const peak = temps.indexOf(Math.max(...temps));
    const label = (i: number) =>
        i === 0
            ? t('weather.now').toLocaleLowerCase(t.locale)
            : String(Number(hours[i].time.slice(11, 13)));
    const left = (i: number) => ({ insetInlineStart: `${(x(i) / W) * 100}%` });
    const edge = (i: number) => (i === 0 ? ' is-first' : i === hours.length - 1 ? ' is-last' : '');

    return (
        <span
            className="zenith-wx__curve"
            role="img"
            aria-label={t('weather.spark.aria', {
                hours: hours.length,
                low: temperature(low, unit),
                high: temperature(low + span, unit),
            })}
        >
            <span className="zenith-wx__plot">
                <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                    <polyline
                        points={temps
                            .map((c, i) => `${x(i).toFixed(1)},${y(c).toFixed(1)}`)
                            .join(' ')}
                        pathLength={1}
                    />
                </svg>
                <i className="zenith-wx__here" style={{ top: `${(y(temps[0]) / H) * 100}%` }} />
                <b
                    className={edge(peak).trim()}
                    style={{ ...left(peak), top: `${(y(temps[peak]) / H) * 100}%` }}
                >
                    {temperature(temps[peak], unit)}°
                </b>
            </span>
            <span className="zenith-wx__hours" aria-hidden="true">
                {hours.map(
                    (h, i) =>
                        (i === 0 || (i >= 2 && Number(h.time.slice(11, 13)) % 3 === 0)) && (
                            <span key={h.time} className={edge(i).trim()} style={left(i)}>
                                {label(i)}
                            </span>
                        )
                )}
            </span>
        </span>
    );
};
