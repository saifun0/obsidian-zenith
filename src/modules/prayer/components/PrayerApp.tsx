import React, { useMemo, useState, type FC } from 'react';
import { Platform } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString, toLocalIsoDate } from '../../../core/dateUtils';
import { openDailyNote } from '../../journal/services/journalActions';
import { dayTitle } from '../../../core/calendarDates';
import { isoToDate } from '../../journal/services/journalDates';
import { EXTRA_PRAYERS, PRAYERS, isPerformed, type PrayerId } from '../prayerConfig';
import { setExtraPrayer, setPrayerStatus, statusForTap } from '../prayerActions';
import { dayOf, prayerStats } from '../prayerStats';
import { hasEntered, nextPrayer, type PrayerTimeId } from '../prayerTimes';
import { hijriMonthKey } from '../hijri';
import { useFeature } from '../../../core/useFeature';
import {
    useDayTimes,
    useTimesSource,
    useHijri,
    useNowMinutes,
    usePrayerDays,
    usePrayerExtras,
    usePrayerPlace,
} from '../usePrayer';
import { Rolling } from '../../../components/shared/Rolling';
import { PrayerNoPlace } from './PrayerNoPlace';
import { PrayerMethodPrompt } from './PrayerMethodPrompt';
import { FastingPanel } from './FastingPanel';
import { PrayerDayHead, PrayerNext } from './PrayerDayHead';
import { PrayerStatsPanel } from './PrayerStatsPanel';
import { PrayerRow, PrayerMarkerRow } from './PrayerRow';
import { ExtraButton } from './PrayerWidget';

/** Window the statistics summarise. A month is the shortest honest habit view. */
const STATS_WINDOW = 30;

/**
 * PrayerApp — the full view.
 *
 * The widget answers "what's next"; this answers "how am I doing", and is where
 * a day missed at the time gets filled in. Every prayer of a past day is
 * editable with no gesture to discover.
 *
 * The head says which day, the list is where the day is answered, the strip
 * is the month or the year.
 */
export const PrayerApp: FC = () => {
    const t = useTranslation();
    const { app } = useApp();
    const settings = useZenithStore((s) => s.settings);
    const journalEntries = useZenithStore((s) => s.journalEntries);

    const today = getTodayString();
    const [selected, setSelected] = useState(today);

    const place = usePrayerPlace();
    const day = useDayTimes(selected);
    const source = useTimesSource(selected);
    const days = usePrayerDays();
    const extras = usePrayerExtras();
    const nowMinutes = useNowMinutes();
    const hijriOn = useFeature('prayer.hijri');
    const statsOn = useFeature('prayer.stats');
    const fastingOn = useFeature('prayer.fasting');
    const hijri = useHijri(selected);

    const stats = useMemo(
        () => prayerStats(journalEntries, today, STATS_WINDOW),
        [journalEntries, today]
    );

    const locale = intlLocale(t.locale);
    // The title with its arrows has 400px on a phone, and a long weekday broke
    // it over two lines.
    const dateLabel = Platform.isPhone
        ? isoToDate(selected).toLocaleDateString(locale, { day: 'numeric', month: 'long' })
        : dayTitle(selected, locale);

    if (!place || !day) {
        return (
            <div className="zenith-prayer zenith-prayer-view">
                <PrayerNoPlace />
            </div>
        );
    }

    const { times } = day;
    const record = dayOf(days, selected);
    const isToday = selected === today;
    const isFuture = selected > today;
    const next = isToday ? nextPrayer(times, nowMinutes) : null;
    const done = PRAYERS.filter((id) => isPerformed(record.statuses[id])).length;
    const enabledExtras = EXTRA_PRAYERS.filter((id) => extras.includes(id));
    const showNight = enabledExtras.includes('tahajjud');

    const shiftDay = (delta: number) => {
        const d = isoToDate(selected);
        d.setDate(d.getDate() + delta);
        setSelected(toLocalIsoDate(d));
    };

    const rows: PrayerTimeId[] = [
        'fajr',
        ...(settings.prayerShowSunrise ? (['sunrise'] as PrayerTimeId[]) : []),
        'dhuhr',
        'asr',
        'maghrib',
        'isha',
        ...(showNight ? (['midnight', 'lastThird'] as PrayerTimeId[]) : []),
    ];

    const markerNote: Partial<Record<PrayerTimeId, string>> = {
        sunrise: 'prayer.sunriseEnds',
        midnight: 'prayer.midnightNote',
        lastThird: 'prayer.lastThirdNote',
    };

    return (
        <div className="zenith-prayer zenith-prayer-view">
            {!settings.prayerMethodChosen && <PrayerMethodPrompt />}
            <PrayerDayHead
                dateLabel={dateLabel}
                hijriLabel={
                    hijriOn && hijri
                        ? `${hijri.day} ${t(hijriMonthKey(hijri.month))} ${hijri.year}`
                        : null
                }
                placeLabel={place.name}
                methodLabel={t(`prayer.method.${settings.prayerMethod}`)}
                source={source}
                isToday={isToday}
                times={times}
                record={record}
                nowMinutes={isToday ? nowMinutes : undefined}
                onShiftDay={shiftDay}
                onToday={() => setSelected(today)}
                onOpenNote={() => void openDailyNote(app, settings, selected)}
            />

            {/* The day on one side — what's next and the five to answer — and
                the month and the fast on the other. One column of 760px in a
                1200px page was the modal's shape left standing in a tab. */}
            <div className="zenith-prayer-view__body">
                <div className="zenith-prayer-view__day">
                    {next && <PrayerNext next={next} />}

                    <section className="zenith-prayer__list">
                        <div className="zenith-prayer__list-head">
                            <h2 className="zenith-prayer__section-title">
                                {t(isToday ? 'prayer.today' : 'prayer.listTitle')}{' '}
                                <small>
                                    <Rolling
                                        value={t('prayer.done', { done, total: PRAYERS.length })}
                                    />
                                </small>
                            </h2>
                            {enabledExtras.map((id) => (
                                <ExtraButton
                                    key={id}
                                    extra={id}
                                    compact
                                    done={!!record.extras[id]}
                                    disabled={isFuture}
                                    onToggle={() =>
                                        void setExtraPrayer(
                                            app,
                                            settings,
                                            selected,
                                            id,
                                            !record.extras[id]
                                        )
                                    }
                                />
                            ))}
                        </div>

                        {rows.map((id) => {
                            const note = markerNote[id];
                            if (note)
                                return (
                                    <PrayerMarkerRow
                                        key={id}
                                        id={id}
                                        at={times[id]}
                                        noteKey={note}
                                    />
                                );
                            const prayer = id as PrayerId;
                            return (
                                <PrayerRow
                                    key={id}
                                    prayer={prayer}
                                    at={times[prayer]}
                                    status={record.statuses[prayer]}
                                    // A past day is entirely editable; today stops at
                                    // the prayer whose time hasn't come in.
                                    entered={!isToday || hasEntered(times, prayer, nowMinutes)}
                                    isNext={next?.id === prayer && !next.tomorrow}
                                    locked={isFuture}
                                    tapStatus={statusForTap(
                                        times,
                                        prayer,
                                        isToday ? nowMinutes : 1440
                                    )}
                                    onSet={(target, status) =>
                                        void setPrayerStatus(
                                            app,
                                            settings,
                                            selected,
                                            target,
                                            status
                                        )
                                    }
                                />
                            );
                        })}

                        {source?.origin === 'missing' ? (
                            <p className="zenith-prayer__note">
                                {t(
                                    source.pending
                                        ? 'prayer.table.pendingHint'
                                        : 'prayer.table.unavailableHint'
                                )}
                            </p>
                        ) : (
                            day.invalid.length > 0 && (
                                <p className="zenith-prayer__note">
                                    {t('prayer.noTimes')} {t('prayer.noTimesHint')}
                                </p>
                            )
                        )}
                    </section>
                </div>

                {(statsOn || fastingOn) && (
                    <div className="zenith-prayer-view__month">
                        {statsOn && (
                            <PrayerStatsPanel
                                stats={stats}
                                days={days}
                                today={today}
                                selected={selected}
                                onSelect={setSelected}
                            />
                        )}
                        {fastingOn && <FastingPanel date={selected} locked={isFuture} />}
                    </div>
                )}
            </div>
        </div>
    );
};
