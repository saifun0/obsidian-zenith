import React, { type FC } from 'react';
import { Platform } from 'obsidian';
import { ChevronLeft, ChevronRight, CloudDownload, CloudOff } from 'lucide-react';
import { PageHead, PageHeadButton } from '../../../components/shared';
import { useTranslation } from '../../../core/i18n';
import { commaList } from '../../../core/commaList';
import { getTodayString } from '../../../core/dateUtils';
import { useApp } from '../../../context/AppContext';
import { openZenithSettings } from '../../../settings/openSettings';
import type { PrayerDay } from '../prayerStats';
import { formatClock, type NextPrayer, type PrayerTimeId } from '../prayerTimes';
import { useCountdownText } from './useCountdownText';
import { PrayerTimeline } from './PrayerTimeline';
import type { TimesSource } from '../usePrayer';
import { Rolling } from '../../../components/shared/Rolling';
import { ICON } from '../../../components/shared/iconSize';

interface PrayerDayHeadProps {
    dateLabel: string;
    /** Hijri date, already rendered — null where the conversion has no answer. */
    hijriLabel: string | null;
    placeLabel: string;
    methodLabel: string;
    /**
     * The published table was asked for and is not what is shown: still on its
     * way, or unreachable. Said in words, because a time that looks exactly
     * like the table's but is the calculation is the one mistake a tracker
     * must not make silently.
     */
    source?: TimesSource | null;
    isToday: boolean;
    times: Record<PrayerTimeId, number>;
    record: PrayerDay;
    nowMinutes?: number;
    onShiftDay: (delta: number) => void;
    onToday: () => void;
    onOpenNote: () => void;
}

/**
 * The top of the page: the day with its arrows, what the day is — its Hijri
 * date, the place and the method — and the line of the day under them.
 */
export const PrayerDayHead: FC<PrayerDayHeadProps> = ({
    dateLabel,
    hijriLabel,
    placeLabel,
    methodLabel,
    source,
    isToday,
    times,
    record,
    nowMinutes,
    onShiftDay,
    onToday,
    onOpenNote,
}) => {
    const t = useTranslation();
    const { plugin } = useApp();

    return (
        <div className="zenith-prayer-view__top">
            <PageHead
                title={dateLabel}
                beside={
                    <>
                        <PageHeadButton
                            icon={ChevronLeft}
                            label={t('prayer.prevDay')}
                            onClick={() => onShiftDay(-1)}
                        />
                        <PageHeadButton
                            icon={ChevronRight}
                            label={t('prayer.nextDay')}
                            onClick={() => onShiftDay(1)}
                        />
                    </>
                }
                lead={commaList(t, [
                    hijriLabel,
                    placeLabel,
                    t('prayer.lead.method', { method: methodLabel }),
                ])}
                tally={
                    source
                        ? [
                              <span
                                  key="source"
                                  className="zenith-prayer__offline"
                                  title={t(
                                      source.pending
                                          ? 'prayer.table.pendingHint'
                                          : 'prayer.api.fallback'
                                  )}
                              >
                                  {source.pending ? (
                                      <CloudDownload size={ICON.xs} />
                                  ) : (
                                      <CloudOff size={ICON.xs} />
                                  )}
                                  {t(
                                      source.origin === 'missing'
                                          ? source.pending
                                              ? 'prayer.table.pending'
                                              : 'prayer.table.unavailable'
                                          : source.pending
                                            ? 'prayer.table.calcPending'
                                            : 'prayer.table.calcFailed'
                                  )}
                              </span>,
                          ]
                        : undefined
                }
                main={
                    isToday ? undefined : (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            onClick={onToday}
                        >
                            {t('prayer.today')}
                        </button>
                    )
                }
                more={t('prayer.menu')}
                menu={[
                    {
                        id: 'day',
                        actions: [
                            Platform.isPhone &&
                                !isToday && {
                                    id: 'today',
                                    title: t('prayer.today'),
                                    icon: 'calendar-check',
                                    run: onToday,
                                },
                            {
                                id: 'note',
                                title: isToday ? t('prayer.openNote') : t('prayer.openDayNote'),
                                icon: 'pen-line',
                                run: onOpenNote,
                            },
                            {
                                id: 'settings',
                                title: t('prayer.settings'),
                                icon: 'settings-2',
                                run: () => openZenithSettings(plugin, 'prayer'),
                            },
                        ].filter((x) => !!x),
                    },
                ]}
            />
            <PrayerTimeline times={times} record={record} nowMinutes={nowMinutes} />
        </div>
    );
};

/** What comes next: its name, the time at the size of a figure, how long until it. */
export const PrayerNext: FC<{ next: NextPrayer }> = ({ next }) => {
    const t = useTranslation();
    const countdownText = useCountdownText(getTodayString());
    return (
        <div className="zenith-prayer__next">
            <p>
                {t('prayer.next')}
                {next.tomorrow && ` ${t('prayer.tomorrow').toLocaleLowerCase()}`},{' '}
                <b>{t(`prayer.${next.id}`)}</b>
            </p>
            <div>
                <Rolling
                    className="zenith-prayer__next-time"
                    value={formatClock(next.at, t.locale)}
                />
                <Rolling className="zenith-prayer__countdown" value={countdownText(next)} />
            </div>
        </div>
    );
};
