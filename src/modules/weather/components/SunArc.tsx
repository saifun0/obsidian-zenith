import React, { type FC } from 'react';
import type { Translator } from '../../../core/i18n';
import { clockLabel, formatDuration, sunArc } from '../sun';
import type { WeatherData } from '../weatherTypes';

/** A parabola from horizon to horizon; the sun's place on it is read off it. */
const W = 560;
const H = 84;
const EDGE = 20;
const TOP = 12;
const at = (p: number) => ({
    x: EDGE + p * (W - 2 * EDGE),
    y: H - 1 - 4 * p * (1 - p) * (H - 1 - TOP),
});
const path = (to: number) =>
    Array.from({ length: 41 }, (_, i) => at((i / 40) * to))
        .map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`)
        .join('');

/** The day as the sun has it: how much of its way it has gone, and when it is up. */
export const SunArc: FC<{ data: WeatherData; nowMs: number; t: Translator }> = ({
    data,
    nowMs,
    t,
}) => {
    const today = data.daily[0];
    const arc = sunArc(data, nowMs);
    if (!today || !arc) return null;
    const hours = (sec: number) => formatDuration(sec, t('common.hourShort'), t('common.minShort'));
    const sun = arc.progress === null ? null : at(arc.progress);
    return (
        <div className="zenith-wx__sun">
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="zenith-wx-sun">
                <desc id="zenith-wx-sun">{t('weather.sunPath')}</desc>
                <line x1={0} x2={W} y1={H - 1} y2={H - 1} />
                <path d={path(1)} />
                {sun && arc.progress !== null && (
                    <>
                        <path className="is-gone" d={path(arc.progress)} pathLength={1} />
                        <circle cx={sun.x} cy={sun.y} r={6} />
                    </>
                )}
            </svg>
            <p>
                <span>{clockLabel(today.sunrise)}</span>
                <span>{t('weather.daylight', { time: hours(today.daylightSec) })}</span>
                <span>{clockLabel(today.sunset)}</span>
            </p>
        </div>
    );
};
