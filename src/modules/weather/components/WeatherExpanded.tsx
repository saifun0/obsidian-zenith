import React, { useState, type FC } from 'react';
import { Platform } from 'obsidian';
import { ChevronRight, RotateCw } from 'lucide-react';
import { Modal } from '../../../components/shared/Modal';
import { ICON } from '../../../components/shared/iconSize';
import { intlLocale, type Translator } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import type { WeatherUnit } from '../../../store/settingsSlice';
import { describeWeather } from '../weatherService';
import {
    compass,
    europeanAqiBand,
    measured,
    temperature,
    unitSystem,
    uvBand,
    wind as windOf,
} from '../weatherFormat';
import { clockLabel, locationNowMs } from '../sun';
import type { WeatherData } from '../weatherTypes';
import { AirPanel } from './AirPanel';
import { DailyForecastList } from './DailyForecastList';
import { HourCurve, rainAhead } from './HourCurve';
import { MetricGrid } from './MetricGrid';
import { MoonCard } from './MoonCard';
import { SunArc } from './SunArc';

interface Props {
    data: WeatherData;
    unit: WeatherUnit;
    forecastDays: number;
    showAir: boolean;
    loading: boolean;
    now: Date;
    t: Translator;
    onRefresh: () => void;
    onClose: () => void;
}

/** The place's own name, without the region and the country after it. */
export const cityOf = (data: WeatherData) => data.location.split(',')[0].trim();

/**
 * The weather in full, on one page: the days ahead first, then today by the
 * hour, the sun, and four figures about now. The rest — pressure, pollutants,
 * pollen, the moon — is behind "More".
 */
export const WeatherExpanded: FC<Props> = ({
    data,
    unit,
    forecastDays,
    showAir,
    loading,
    now,
    t,
    onRefresh,
    onClose,
}) => {
    const [more, setMore] = useState(false);
    const showHours = useFeature('weather.hourly');
    const showSun = useFeature('weather.sun');
    const look = describeWeather(data.code, data.isDay);
    const daily = data.daily.slice(0, Math.max(1, forecastDays || 7));
    const wet = rainAhead(data.hourly);
    const aqi = showAir ? data.air?.europeanAqi : null;
    const uv = uvBand(data.uvIndex);
    const low = (word: string) => word.toLocaleLowerCase(t.locale);

    const lead = (
        <div className="zenith-wx__lead">
            <b>{temperature(data.tempC, unit)}°</b>
            <div>
                <h2>{t(look.labelKey)}</h2>
                <p>
                    {t('weather.feels', {
                        place: cityOf(data),
                        temp: temperature(data.feelsLikeC, unit),
                    })}
                </p>
            </div>
        </div>
    );
    const facts: Array<[string, string]> = [
        [
            measured(windOf(data.windKmh, unitSystem(unit)), t),
            t('weather.facts.wind', { dir: t(`weather.wind.${compass(data.windDir)}`) }),
        ],
        [`${Math.round(data.humidity)}%`, t('weather.facts.humidity')],
        [
            String(Math.round(data.uvIndex)),
            t('weather.facts.uv', { band: low(t(`weather.uv.${uv}`)) }),
        ],
        ...(aqi !== null && aqi !== undefined
            ? [
                  [
                      String(Math.round(aqi)),
                      t('weather.facts.air', {
                          band: low(t(`weather.aqi.${europeanAqiBand(aqi)}`)),
                      }),
                  ] as [string, string],
              ]
            : []),
    ];

    return (
        <Modal
            title={t('widget.weather')}
            header={Platform.isPhone ? undefined : lead}
            size="md"
            className="zenith-wx-window"
            onClose={onClose}
        >
            {Platform.isPhone && lead}

            <section>
                <h3>{t(daily.length > 7 ? 'weather.week.long' : 'weather.week')}</h3>
                <DailyForecastList daily={daily} unit={unit} t={t} />
            </section>

            {showHours && data.hourly.length > 2 && (
                <section>
                    <h3>{t('weather.byHour')}</h3>
                    <HourCurve hourly={data.hourly} unit={unit} t={t} />
                    {wet && (
                        <p className="zenith-wx__wet">
                            {t('weather.rainFrom', {
                                time: clockLabel(wet.time),
                                pct: wet.precipProb,
                            })}
                        </p>
                    )}
                </section>
            )}

            {showSun && data.daily[0]?.sunrise && (
                <section>
                    <h3>{t('weather.tab.sun')}</h3>
                    <SunArc data={data} nowMs={locationNowMs(data, now)} t={t} />
                </section>
            )}

            <dl className="zenith-wfacts zenith-wx__facts">
                {facts.map(([value, label]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>

            <button
                type="button"
                className="zenith-btn zenith-btn--word zenith-wx__more"
                aria-expanded={more}
                onClick={() => setMore(!more)}
            >
                <ChevronRight size={ICON.sm} />
                {t('weather.more')}
            </button>
            {more && (
                <>
                    <MetricGrid data={data} unit={unit} t={t} />
                    {showAir && <AirPanel air={data.air} t={t} />}
                    {showSun && <MoonCard latitude={data.place.lat} t={t} />}
                </>
            )}

            <footer className="zenith-wx__foot">
                <span>
                    {t('weather.source', {
                        time: new Date(data.fetchedAt).toLocaleTimeString(intlLocale(t.locale), {
                            hour: '2-digit',
                            minute: '2-digit',
                        }),
                    })}
                </span>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                    aria-label={t('weather.refresh')}
                    title={t('weather.refresh')}
                    onClick={onRefresh}
                >
                    <RotateCw size={ICON.md} className={loading ? 'zenith-spin' : ''} />
                </button>
            </footer>
        </Modal>
    );
};
