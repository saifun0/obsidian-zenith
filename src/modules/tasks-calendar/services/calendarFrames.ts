import type { CalendarFrame } from '../../../store/settingsSlice';
import { isoToDate } from '../../../core/calendarDates';
import { minutesOfDay } from './calendarTime';

/** A frame on one day, as the hour grid draws it. */
export interface FrameBlock {
    key: string;
    title: string;
    /** Minutes from midnight. */
    start: number;
    end: number;
}

/**
 * Each date's frames: those on its weekday, with a start before their end.
 * A frame with no title or no day is still being written, and is left out.
 */
export function framesOn(
    frames: readonly CalendarFrame[],
    dates: readonly string[]
): Map<string, FrameBlock[]> {
    const out = new Map<string, FrameBlock[]>();
    if (frames.length === 0) return out;
    for (const date of dates) {
        const weekday = isoToDate(date).getDay();
        const list: FrameBlock[] = [];
        for (const frame of frames) {
            if (!frame.title.trim() || !frame.days.includes(weekday)) continue;
            const start = minutesOfDay(frame.start);
            const end = minutesOfDay(frame.end);
            if (start === undefined || end === undefined || end <= start) continue;
            list.push({ key: `${frame.id}:${date}`, title: frame.title.trim(), start, end });
        }
        if (list.length)
            out.set(
                date,
                list.sort((a, b) => a.start - b.start)
            );
    }
    return out;
}
