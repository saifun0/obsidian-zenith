import { describe, expect, it } from 'vitest';
import {
    ROOM_GRAND,
    ROOM_MEDIUM,
    ROOM_WIDE,
    roomSpan,
} from '../src/modules/dashboard/cardRoom';
import { fieldRects, lifeField } from '../src/modules/dashboard/services/lifeWeeks';
import {
    DEFAULT_TIMER_SETTINGS,
    TIMER_CLEARED,
    normalizeTimerSettings,
    timerEvents,
    timerHold,
    timerResume,
    timerShare,
    timerStart,
    timerState,
} from '../src/modules/utilities/timer';

describe('the room a card gives its widget', () => {
    it('names four compositions by the body width', () => {
        expect(roomSpan(0)).toBe('narrow');
        expect(roomSpan(ROOM_MEDIUM - 1)).toBe('narrow');
        expect(roomSpan(ROOM_MEDIUM)).toBe('medium');
        expect(roomSpan(ROOM_WIDE)).toBe('wide');
        expect(roomSpan(ROOM_GRAND)).toBe('grand');
    });

    it('puts a phone column and a third of a six-column board in one column', () => {
        // 343px and 296px cards, less the body padding.
        expect(roomSpan(311)).toBe('narrow');
        expect(roomSpan(264)).toBe('narrow');
    });
});

describe('a life as a field of weeks', () => {
    const LIFE = 80 * 52;

    it('fills the width it has, whatever that is', () => {
        for (const width of [264, 311, 420, 888]) {
            const field = lifeField(LIFE, width);
            expect(field.cols * field.cell).toBeCloseTo(width);
            expect(field.cols * field.rows).toBeGreaterThanOrEqual(LIFE);
            expect(field.cell).toBeGreaterThanOrEqual(3);
        }
    });

    it('has a field before the card has been measured', () => {
        expect(lifeField(LIFE, 0).cols).toBe(1);
    });

    it('counts like a page: whole lines, and the one under way', () => {
        expect(fieldRects(25, 10)).toEqual([
            { x: 0, y: 0, w: 10, h: 2 },
            { x: 0, y: 2, w: 5, h: 1 },
        ]);
        expect(fieldRects(20, 10)).toEqual([{ x: 0, y: 0, w: 10, h: 2 }]);
        expect(fieldRects(3, 10)).toEqual([{ x: 0, y: 0, w: 3, h: 1 }]);
        expect(fieldRects(0, 10)).toEqual([]);
    });
});

describe('a timer put on hold', () => {
    const NOW = 1_800_000_000_000;

    it('keeps what was left, and has no end to ring at', () => {
        const running = { ...DEFAULT_TIMER_SETTINGS, ...timerStart(DEFAULT_TIMER_SETTINGS, NOW) };
        const held = { ...running, ...timerHold(running, NOW + 60_000) };
        expect(held.timerEndsAt).toBe(0);
        expect(held.timerHeld).toBe(24 * 60);
        expect(timerState(held, NOW + 999_999)).toEqual({ kind: 'held', left: 24 * 60 });
        expect(timerEvents({ 'picture.timer': held }, 0, Number.MAX_SAFE_INTEGER)).toEqual([]);
    });

    it('counts on from where it stopped when let go', () => {
        const held = { ...DEFAULT_TIMER_SETTINGS, timerHeld: 90 };
        const resumed = { ...held, ...timerResume(held, NOW) };
        expect(resumed.timerHeld).toBe(0);
        expect(timerState(resumed, NOW)).toEqual({ kind: 'running', left: 90 });
    });

    it('does nothing to a timer that is not in the state it acts on', () => {
        expect(timerHold(DEFAULT_TIMER_SETTINGS, NOW)).toEqual({});
        expect(timerResume(DEFAULT_TIMER_SETTINGS, NOW)).toEqual({});
    });

    it('is put away whole', () => {
        const held = { ...DEFAULT_TIMER_SETTINGS, timerHeld: 90, ...TIMER_CLEARED };
        expect(timerState(held, NOW)).toEqual({ kind: 'idle' });
    });

    it('reads a stored hold, and lets a stored end win over it', () => {
        expect(normalizeTimerSettings({ timerHeld: 42 }).timerHeld).toBe(42);
        expect(normalizeTimerSettings({ timerHeld: -1 }).timerHeld).toBe(0);
        expect(normalizeTimerSettings({ timerHeld: 'x' }).timerHeld).toBe(0);
        expect(normalizeTimerSettings({ timerHeld: 42, timerEndsAt: NOW }).timerHeld).toBe(0);
    });

    it('says how much of the run is still to go', () => {
        expect(timerShare(DEFAULT_TIMER_SETTINGS, 25 * 60)).toBe(1);
        expect(timerShare(DEFAULT_TIMER_SETTINGS, 0)).toBe(0);
        expect(timerShare(DEFAULT_TIMER_SETTINGS, 750)).toBeCloseTo(0.5);
        expect(timerShare(DEFAULT_TIMER_SETTINGS, 99_999)).toBe(1);
    });
});
