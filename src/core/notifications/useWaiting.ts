import { useMemo } from 'react';
import { useZenithStore } from '../../store';
import type { NotificationCenter } from './NotificationCenter';
import { visibleRecords, type NotificationRecord } from './notificationState';

/**
 * What still waits for something: neither over nor settled elsewhere — a task
 * ticked in its note, a prayer marked on its card. The bell and the list both
 * ask here, so the bell is never lit by something the list does not show.
 */
export function useWaiting(center: NotificationCenter, now: number): NotificationRecord[] {
    const state = useZenithStore((s) => s.notifications);
    // What the sources judge by: changed, the question is asked again.
    const tasks = useZenithStore((s) => s.tasks);
    const entries = useZenithStore((s) => s.journalEntries);
    return useMemo(
        () => visibleRecords(state, now).filter((r) => !center.settled(r)),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `tasks` and `entries` are read by the sources, from the store.
        [state, now, center, tasks, entries]
    );
}
