import { describe, expect, it } from 'vitest';
import { framesOn } from '../src/modules/tasks-calendar/services/calendarFrames';

describe('framesOn', () => {
    const frames = [
        { id: 'a', title: 'Deep work', days: [1, 2, 3, 4, 5], start: '09:00', end: '11:30' },
        { id: 'b', title: 'Calls', days: [4], start: '14:00', end: '15:00' },
        { id: 'c', title: '', days: [4], start: '08:00', end: '09:00' },
        { id: 'd', title: 'Backwards', days: [4], start: '12:00', end: '11:00' },
    ];

    it('gives each day its weekday frames, in order, and drops the unfinished', () => {
        // 2026-09-24 is a Thursday, the 26th a Saturday.
        const out = framesOn(frames, ['2026-09-24', '2026-09-26']);
        expect(out.get('2026-09-24')?.map((f) => [f.title, f.start, f.end])).toEqual([
            ['Deep work', 540, 690],
            ['Calls', 840, 900],
        ]);
        expect(out.has('2026-09-26')).toBe(false);
    });
});
