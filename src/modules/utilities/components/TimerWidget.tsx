import React, { useState, type FC } from 'react';
import { RotateCcw } from 'lucide-react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useNow } from '../../../core/useNow';
import { useWidgetConfig } from '../../dashboard/widgetConfig';
import type { DashboardWidgetProps, WidgetSettingsProps } from '../../dashboard/widgets';
import {
    TIMER_CLEARED,
    TIMER_MAX_MINUTES,
    TIMER_MIN_MINUTES,
    TIMER_PRESETS,
    clampMinutes,
    formatClock,
    normalizeTimerSettings,
    timerHold,
    timerResume,
    timerShare,
    timerStart,
    timerState,
} from '../timer';

import { ICON } from '../../../components/shared/iconSize';
/** The ring's radius in its own hundred units, and its length. */
const RING = 46;
const AROUND = 2 * Math.PI * RING;

/**
 * A timer: pick the minutes, start it, and be told when they are up.
 *
 * The time stands in a ring that empties as it runs, with the next thing to do
 * beside it: start, hold, go on. What ends a timer is the moment stored in the
 * card's settings, so it keeps time with the board closed; its notice comes
 * through the notification centre either way. A held timer stores what was
 * left instead, and has no end until it is let go.
 */
export const TimerWidget: FC<DashboardWidgetProps> = ({ instanceId = 'picture.timer' }) => {
    const t = useTranslation();
    const [config, setConfig] = useWidgetConfig(instanceId, normalizeTimerSettings);
    // By the second while it runs; a stopped timer has nothing to redraw. The
    // tick only asks for the redraw — the time is read as the card is drawn,
    // so a start shows its full length at once rather than a second later.
    // By its STATE, not by whether an end is stored: the end stays stored once
    // the timer has rung, and the card went on redrawing every second for good.
    const now = Date.now();
    const state = timerState(config, now);
    useNow(state.kind === 'running' || state.kind === 'done' ? 1000 : 60_000);

    const counting = state.kind === 'running' || state.kind === 'held';
    const left = counting ? state.left : config.timerMinutes * 60;
    // How much of the ring is gone.
    const share = state.kind === 'idle' ? 0 : state.kind === 'done' ? 1 : timerShare(config, left);

    const until =
        state.kind === 'running'
            ? new Date(config.timerEndsAt).toLocaleTimeString(intlLocale(t.locale), {
                  hour: '2-digit',
                  minute: '2-digit',
              })
            : '';

    const act = (id: 'start' | 'pause' | 'resume', patch: () => Partial<typeof config>) => (
        <button
            type="button"
            className="zenith-btn zenith-btn--outline"
            onClick={() => setConfig(patch())}
        >
            {t(`utilities.timer.${id}`)}
        </button>
    );

    return (
        <div className={`zenith-utimer is-${state.kind}`}>
            <span className="zenith-utimer__ring">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx={50} cy={50} r={RING} />
                    <circle
                        className="zenith-utimer__left"
                        cx={50}
                        cy={50}
                        r={RING}
                        strokeDasharray={AROUND}
                        strokeDashoffset={AROUND * share}
                    />
                </svg>
                <span className="zenith-utimer__clock" role="timer">
                    {formatClock(state.kind === 'done' ? 0 : left)}
                </span>
            </span>
            <div className="zenith-utimer__side">
                <span className="zenith-utimer__say">
                    {state.kind === 'running'
                        ? t('utilities.timer.until', { time: until })
                        : t(
                              state.kind === 'held'
                                  ? 'utilities.timer.held'
                                  : state.kind === 'done'
                                    ? 'utilities.timer.done'
                                    : 'utilities.timer.focus'
                          )}
                </span>
                {state.kind === 'idle' && (
                    <span
                        className="zenith-wpick"
                        role="group"
                        aria-label={t('utilities.timer.minutes')}
                    >
                        {TIMER_PRESETS.map((minutes) => (
                            <button
                                key={minutes}
                                type="button"
                                className={`zenith-wpick__item${minutes === config.timerMinutes ? ' is-active' : ''}`}
                                aria-pressed={minutes === config.timerMinutes}
                                onClick={() => setConfig({ timerMinutes: minutes })}
                            >
                                {minutes}
                            </button>
                        ))}
                    </span>
                )}
                <span className="zenith-utimer__acts">
                    {state.kind === 'idle' &&
                        act('start', () => timerStart(config, Date.now()))}
                    {state.kind === 'running' &&
                        act('pause', () => timerHold(config, Date.now()))}
                    {state.kind === 'held' &&
                        act('resume', () => timerResume(config, Date.now()))}
                    {/* Offered once it has stopped moving: no way to lose the
                        count by a slip. */}
                    {(state.kind === 'held' || state.kind === 'done') && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                            aria-label={t('utilities.timer.reset')}
                            title={t('utilities.timer.reset')}
                            onClick={() => setConfig(TIMER_CLEARED)}
                        >
                            <RotateCcw size={ICON.md} />
                        </button>
                    )}
                </span>
            </div>
        </div>
    );
};

/** A field on the back of a card, which must not start a drag or a flip. */
const stop = (e: React.PointerEvent) => e.stopPropagation();

/** A length the four on the card do not offer. */
export const TimerSettings: FC<WidgetSettingsProps> = ({ instanceId }) => {
    const t = useTranslation();
    const [config, setConfig] = useWidgetConfig(instanceId, normalizeTimerSettings);
    // What is being typed, while it is: `4` on the way to `45` is not yet a length.
    const [draft, setDraft] = useState<string | null>(null);
    // The length a running or held timer was started at is the length its
    // bar is measured against; changed under it, the bar jumped.
    const kind = timerState(config, Date.now()).kind;
    const locked = kind === 'running' || kind === 'held';

    return (
        <div className="zenith-widget-settings__row">
            <span className="zenith-widget-settings__label">{t('utilities.timer.minutes')}</span>
            {/* Zenith's own field, typed into: a number field's arrows are the
                browser's, and step a minute at a time through six hundred. */}
            <input
                type="text"
                inputMode="numeric"
                className="zenith-input zenith-input--sm zenith-utimer__minutes"
                value={draft ?? String(config.timerMinutes)}
                aria-label={t('utilities.timer.minutes')}
                disabled={locked}
                onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                    setDraft(digits);
                    // An emptied field is someone still typing, not a request
                    // for the default.
                    const n = Number(digits);
                    if (digits !== '' && n >= TIMER_MIN_MINUTES && n <= TIMER_MAX_MINUTES)
                        setConfig({ timerMinutes: clampMinutes(n) });
                }}
                onBlur={() => setDraft(null)}
                onPointerDown={stop}
            />
        </div>
    );
};
