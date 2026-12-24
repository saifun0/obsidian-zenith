import React, { type FC } from 'react';
import {
    CalendarCheck,
    ChevronLeft,
    ChevronRight,
    CloudDownload,
    CloudOff,
    MapPin,
    PenLine,
} from 'lucide-react';
import { PageHead, PageHeadButton } from '../../../components/shared';
import { useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import type { PrayerDay } from '../prayerStats';
import { formatClock, type NextPrayer, type PrayerTimeId } from '../prayerTimes';
import { useCountdownText } from './useCountdownText';
import { PrayerTimeline } from './PrayerTimeline';
import type { TimesSource } from '../usePrayer';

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
 * The top of the page: the day as the page's title, with its arrows after it,
 * and what the day is — its Hijri date, the place and the method — as the
 * quiet line under it, the way every other page carries its figures. The
 * day's shape runs under the two as the rule the head stands on.
 *
 * It was a card with an accent rail and the next prayer inside it, from the
 * time the tracker was a modal; on a page among pages it was the one head
 * drawn differently. The next prayer is the day's own block now
 * ({@link PrayerNext}).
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
                tally={[
                    hijriLabel,
                    <span key="place" className="zenith-prayer__place">
                        <MapPin size={ICON.xs} />
                        {placeLabel}
                    </span>,
                    methodLabel,
                    source && (
                        <span
                            key="source"
                            className="zenith-prayer__offline"
                            title={t(
                                source.pending ? 'prayer.table.pendingHint' : 'prayer.api.fallback'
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
                        </span>
                    ),
                ]}
                tools={[
                    {
                        id: 'today',
                        icon: CalendarCheck,
                        glyph: 'calendar-check',
                        label: t('prayer.today'),
                        onClick: onToday,
                    },
                    {
                        id: 'note',
                        icon: PenLine,
                        glyph: 'pen-line',
                        label: isToday ? t('prayer.openNote') : t('prayer.openDayNote'),
                        onClick: onOpenNote,
                    },
                ]}
            />
            <PrayerTimeline times={times} record={record} nowMinutes={nowMinutes} />
        </div>
    );
};

/**
 * What comes next, as the first thing on the day's side: the time in the
 * page's hand at the size of a figure, its name over it, and how long until it
 * beside it. Only today has one.
 */
export const PrayerNext: FC<{ next: NextPrayer }> = ({ next }) => {
    const t = useTranslation();
    const countdownText = useCountdownText(getTodayString());
    return (
        <div className="zenith-prayer__next">
            <span className="zenith-prayer__next-label">
                {t('prayer.next')}
                {next.tomorrow && ` · ${t('prayer.tomorrow')}`}
                <b className="zenith-prayer__next-name">{t(`prayer.${next.id}`)}</b>
            </span>
            <span className="zenith-prayer__next-figure">
                <span className="zenith-prayer__next-time">{formatClock(next.at, t.locale)}</span>
                <span className="zenith-prayer__countdown">{countdownText(next)}</span>
            </span>
        </div>
    );
};
