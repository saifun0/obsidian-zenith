import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { isoToDate } from '../../../core/calendarDates';
import { PRAYERS, type PrayerId } from '../../prayer/prayerConfig';
import { subscribeTables, tablesRevision } from '../../prayer/prayerTable';
import { dayTimesFor, ensurePrayerDay } from '../../prayer/prayerSource';
import { usePrayerPlace, usePrayerSourceSettings } from '../../prayer/usePrayer';

/** A prayer as the hour grid draws it: a line across the day at its time. */
export interface PrayerLine {
    id: PrayerId;
    /** Minutes from midnight. */
    minutes: number;
}

export type PrayerTimesOn = (date: string) => Partial<Record<PrayerId, number>> | null;

/**
 * The five prayers' times over `dates`, from the prayer module's own source —
 * the published table or the arithmetic, as chosen there — and a way to ask
 * for any one day's, which is what reading "after asr" needs.
 *
 * `null` lines, and a reader that knows nothing, while it is off or there is
 * nowhere to compute for.
 */
export function useCalendarPrayers(
    dates: readonly string[],
    enabled: boolean
): { lines: Map<string, PrayerLine[]> | null; timesOn: PrayerTimesOn | undefined } {
    const place = usePrayerPlace();
    const settings = usePrayerSourceSettings();
    const revision = useSyncExternalStore(subscribeTables, tablesRevision, tablesRevision);
    const key = dates.join('|');
    const on = enabled && !!place;

    useEffect(() => {
        if (!on) return;
        for (const date of key ? key.split('|') : [])
            ensurePrayerDay(place, isoToDate(date), settings);
    }, [on, place, key, settings]);

    const timesOn = useCallback<PrayerTimesOn>(
        (date) => {
            if (!place) return null;
            const { times } = dayTimesFor(place, isoToDate(date), settings);
            const out: Partial<Record<PrayerId, number>> = {};
            for (const id of PRAYERS) if (Number.isFinite(times[id])) out[id] = times[id];
            return out;
        },
        // `revision`: a year's table landing changes the answer.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `revision` invalidates rather than being read.
        [place, settings, revision]
    );

    const lines = useMemo(() => {
        if (!on) return null;
        const out = new Map<string, PrayerLine[]>();
        for (const date of key ? key.split('|') : []) {
            const times = timesOn(date);
            if (!times) continue;
            out.set(
                date,
                PRAYERS.flatMap((id) =>
                    times[id] !== undefined ? [{ id, minutes: Math.round(times[id]) }] : []
                )
            );
        }
        return out;
    }, [on, key, timesOn]);

    return { lines, timesOn: on ? timesOn : undefined };
}
