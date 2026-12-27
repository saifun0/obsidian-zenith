import React, { useCallback, useEffect, useState, type FC } from 'react';
import { CloudOff, WifiOff } from 'lucide-react';
import { useZenithStore } from '../../store';
import { intlLocale, resolveLocale, useTranslation, type Translator } from '../../core/i18n';
import { useNow } from '../../core/useNow';
import { useFeature } from '../../core/useFeature';
import { useApp } from '../../context/AppContext';
import { Segmented } from '../../components/shared/Segmented';
import { ICON } from '../../components/shared/iconSize';
import { openZenithSettings } from '../../settings/openSettings';
import { preferredPlace, searchPlaces } from '../../services/geocode';
import { useCardOpen } from '../dashboard/cardRoom';
import type { DashboardWidgetProps, WidgetSettingsProps } from '../dashboard/widgets';
import { useWidgetConfig } from '../dashboard/widgetConfig';
import { WidgetEmpty } from '../dashboard/components/WidgetEmpty';
import {
    describeWeather,
    getCachedWeather,
    getWeather,
    isStale,
    type WeatherData,
} from './weatherService';
import { measured, temperature, unitSystem, wind as windOf } from './weatherFormat';
import { HourCurve } from './components/HourCurve';
import { WeekColumns } from './components/WeekColumns';
import { WeatherExpanded, cityOf } from './components/WeatherExpanded';

/** How often the card re-reads the clock, for "now" markers and countdowns. */
const TICK_MS = 60_000;

/** What the card draws under the figure. */
const SHOWS = ['week', 'hours', 'now'] as const;
type Shows = (typeof SHOWS)[number];

interface WeatherCardConfig extends Record<string, unknown> {
    shows: Shows;
}

function normalizeWeatherCard(raw: Record<string, unknown> | undefined): WeatherCardConfig {
    return { shows: SHOWS.find((id) => id === raw?.shows) ?? 'week' };
}

/** At this chance of rain tomorrow, the card says so instead of the day's range. */
const LIKELY = 50;

/** The one line under the weather: the place, and what to know before going out. */
function aboutDay(data: WeatherData, unit: 'c' | 'f', t: Translator): string {
    const place = cityOf(data);
    const [today, tomorrow] = data.daily;
    if (tomorrow && tomorrow.precipProb >= LIKELY && today && today.precipProb < LIKELY) {
        return t('weather.card.rainTomorrow', { place });
    }
    return today
        ? t('weather.card.range', {
              place,
              high: temperature(today.tempMaxC, unit),
              low: temperature(today.tempMinC, unit),
          })
        : place;
}

/** The card's own shape while it waits, so the board does not jump. */
const WeatherSkeleton: FC<{ label: string }> = ({ label }) => (
    <div className="zenith-wx is-loading" role="status" aria-busy="true" aria-label={label}>
        <span className="zenith-skeleton" />
        <span className="zenith-skeleton" />
    </div>
);

/**
 * The weather: now as a figure, and the week as seven columns — or the hours,
 * or nothing but now, as the card's settings say. A press opens all of it.
 */
export const WeatherWidget: FC<DashboardWidgetProps> = ({ instanceId = 'weather.forecast' }) => {
    const [{ shows }] = useWidgetConfig(instanceId, normalizeWeatherCard);
    const t = useTranslation();
    const { plugin } = useApp();
    const override = useZenithStore((s) => s.settings.weatherPlace);
    const location = useZenithStore((s) => s.settings.location);
    const place = preferredPlace(override, location);
    const legacyCity = useZenithStore((s) => s.settings.weatherCity);
    const allowIpLookup = useZenithStore((s) => s.settings.weatherAllowIpLookup);
    const includeAir = useZenithStore((s) => s.settings.weatherShowAir);
    const language = useZenithStore((s) => s.settings.language);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const unit = useZenithStore((s) => s.settings.weatherUnit);
    const hoursOn = useFeature('weather.hourly');
    const forecastDays = useZenithStore((s) => s.settings.weatherForecastDays);
    const lang = resolveLocale(language);

    const now = useNow(TICK_MS);
    const [data, setData] = useState<WeatherData | null>(() => getCachedWeather(place));
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [expanded, setExpanded] = useState(false);
    // The forecast in full is a window of this card's, not a view.
    useCardOpen(() => setExpanded(true), data !== null);

    const load = useCallback(
        async (force = false) => {
            setLoading(true);
            setFailed(false);
            try {
                const result = await getWeather({ place, allowIpLookup, lang, includeAir, force });
                setData(result);
                // An old forecast is given back when a new one cannot be had.
                setFailed(result === null || isStale(result));
            } finally {
                setLoading(false);
            }
        },
        [place, allowIpLookup, lang, includeAir]
    );

    // Reload (and repaint from the right cache) whenever the place changes.
    useEffect(() => {
        setData(getCachedWeather(place));
        void load(false);
    }, [place, load]);

    // One-time upgrade from the old free-text city field: geocode what the user
    // typed, store real coordinates, and clear the legacy key so this never runs
    // again. Failing to match simply leaves it for the next attempt.
    //
    // It lands in the plugin-wide location rather than the weather override:
    // the old field was the only place anyone ever named, so it is the answer
    // to "where are you", not to "where do you want the forecast instead".
    useEffect(() => {
        if (place || !legacyCity.trim()) return;
        let cancelled = false;
        void searchPlaces(legacyCity, lang).then((hits) => {
            if (!cancelled && hits?.[0]) {
                updateSettings({ location: hits[0].place, weatherCity: '' });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [place, legacyCity, lang, updateSettings]);

    // ── Loading takeover ─────────────────────────────
    // On the first load with no cache. Suppressed while the window is open, so
    // a refresh from inside it doesn't yank the card out.
    if (!data && loading) {
        return <WeatherSkeleton label={t('weather.loading')} />;
    }

    if (!data) {
        return (
            <div className="zenith-wx">
                {failed ? (
                    <NoForecast
                        // Nothing broke when nobody has said where to look.
                        about={place ? 'none' : 'noPlace'}
                        onAct={() =>
                            place ? void load(true) : openZenithSettings(plugin, 'weather')
                        }
                    />
                ) : (
                    <WidgetEmpty icon={<CloudOff size={ICON.sm} />}>
                        {t('weather.loading')}
                    </WidgetEmpty>
                )}
            </div>
        );
    }

    const look = describeWeather(data.code, data.isDay);
    const days = data.daily.slice(0, Math.min(7, forecastDays));

    return (
        <>
            <button
                type="button"
                className={`zenith-wx${failed && !loading ? ' is-stale' : ''}`}
                aria-label={t('weather.openDetails')}
                onClick={() => setExpanded(true)}
            >
                <span className="zenith-wx__now">
                    <b>{temperature(data.tempC, unit)}°</b>
                    <span>
                        <span>{t(look.labelKey)}</span>
                        <small>{aboutDay(data, unit, t)}</small>
                    </span>
                </span>
                {shows === 'week' && days.length > 1 && (
                    <WeekColumns days={days} unit={unit} t={t} />
                )}
                {shows === 'hours' && hoursOn && (
                    <HourCurve hourly={data.hourly} unit={unit} t={t} />
                )}
                {shows === 'now' && (
                    <span className="zenith-wx__about">
                        {[
                            `${t('weather.feelsLike')} ${temperature(data.feelsLikeC, unit)}°`,
                            `${t('weather.humidity')} ${Math.round(data.humidity)}%`,
                            `${t('weather.wind')} ${measured(windOf(data.windKmh, unitSystem(unit)), t)}`,
                        ].map((said) => (
                            <span key={said}>{said}</span>
                        ))}
                    </span>
                )}
            </button>
            {failed && !loading && (
                <p className="zenith-wx__stale" role="status">
                    <WifiOff size={ICON.sm} aria-hidden="true" />
                    <span>{t('weather.stale', { time: fetchedWhen(data.fetchedAt, t) })}</span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link"
                        onClick={() => void load(true)}
                    >
                        {t('common.tryAgain')}
                    </button>
                </p>
            )}
            {expanded && (
                <WeatherExpanded
                    data={data}
                    unit={unit}
                    forecastDays={forecastDays}
                    showAir={includeAir}
                    loading={loading}
                    now={now}
                    t={t}
                    onRefresh={() => void load(true)}
                    onClose={() => setExpanded(false)}
                />
            )}
        </>
    );
};

/** "9:12" today, "24 Sept" before it. */
function fetchedWhen(at: number, t: Translator): string {
    const date = new Date(at);
    return new Date().toDateString() === date.toDateString()
        ? date.toLocaleTimeString(intlLocale(t.locale), { hour: 'numeric', minute: '2-digit' })
        : date.toLocaleDateString(intlLocale(t.locale), { day: 'numeric', month: 'short' });
}

/** The heights of the week that is not there: a hint of the card, not a forecast. */
const GHOST = [28, 14, 14, 20, 34, 30, 24];
const GHOST_FROM = [14, 18, 8, 12, 10, 22, 18];

/** No forecast to show: the outline of one, what is missing and the way to it. */
const NoForecast: FC<{ about: 'none' | 'noPlace'; onAct: () => void }> = ({ about, onAct }) => {
    const t = useTranslation();
    return (
        <div className="zenith-wx__none" role={about === 'none' ? 'alert' : undefined}>
            <span className="zenith-wx__ghost" aria-hidden="true">
                {GHOST.map((height, i) => (
                    <i key={i} style={{ height, marginBottom: GHOST_FROM[i] }} />
                ))}
            </span>
            <b>{t(`weather.${about}`)}</b>
            <span>{t(`weather.${about}.sub`)}</span>
            <button
                type="button"
                className={`zenith-btn zenith-btn--${about === 'none' ? 'outline' : 'cta'}`}
                onClick={onAct}
            >
                {t(about === 'none' ? 'common.tryAgain' : 'weather.noPlace.choose')}
            </button>
        </div>
    );
};

/** What the card shows under the figure, for the card's settings. */
export const WeatherCardSettings: FC<WidgetSettingsProps> = ({ instanceId }) => {
    const t = useTranslation();
    const [{ shows }, setConfig] = useWidgetConfig(instanceId, normalizeWeatherCard);
    return (
        <div className="zenith-widget-settings__row">
            <span className="zenith-widget-settings__label">{t('weather.card.shows')}</span>
            <Segmented
                label={t('weather.card.shows')}
                value={shows}
                onChange={(id) => setConfig({ shows: id })}
                options={SHOWS.map((id) => ({ id, label: t(`weather.card.shows.${id}`) }))}
            />
        </div>
    );
};
