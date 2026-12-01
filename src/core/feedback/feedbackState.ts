/**
 * State and pure timing rules for the one-time feedback invitation.
 *
 * Asking on the first day asks someone who has only seen the empty board. Five
 * days later they know what fits their workflow and what gets in the way.
 * "Later" waits two weeks; submitting or dismissing sets `done`, after which
 * nothing asks again.
 */

export interface FeedbackPromptState {
    /** Epoch ms when Zenith first recorded an active session (0 = unseeded). */
    firstSeenAt: number;
    /** Epoch ms before which "Later" suppresses the prompt. */
    snoozedUntil: number;
    /** True once the user sent feedback or chose "Don't ask again". */
    done: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Wait five days from first use before asking. */
export const FEEDBACK_INITIAL_DELAY_MS = 5 * DAY_MS;

/** "Later" puts the invitation away for two weeks. */
export const FEEDBACK_SNOOZE_MS = 14 * DAY_MS;

export const DEFAULT_FEEDBACK_PROMPT: FeedbackPromptState = {
    firstSeenAt: 0,
    snoozedUntil: 0,
    done: false,
};

function finiteNonNegative(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

/** Validate untrusted JSON from `data.json`. */
export function normalizeFeedbackPrompt(raw: unknown): FeedbackPromptState {
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_FEEDBACK_PROMPT };
    const obj = raw as Record<string, unknown>;
    return {
        firstSeenAt: finiteNonNegative(obj.firstSeenAt),
        snoozedUntil: finiteNonNegative(obj.snoozedUntil),
        done: obj.done === true,
    };
}

export type FeedbackPromptDecision =
    | { kind: 'none' }
    | { kind: 'seed'; next: FeedbackPromptState }
    | { kind: 'ask' };

/**
 * Decide what startup should do with the feedback prompt.
 *
 * Never runs while the feature is switched off, after `done`, or before the
 * first-run profile choice has been settled (`onboarded`).
 */
export function evaluateFeedbackPrompt(
    state: FeedbackPromptState,
    now: number,
    featureOn: boolean,
    onboarded: boolean
): FeedbackPromptDecision {
    if (!featureOn || state.done || !onboarded) return { kind: 'none' };
    if (state.firstSeenAt <= 0) {
        return {
            kind: 'seed',
            next: { ...state, firstSeenAt: Math.max(1, Math.floor(now)) },
        };
    }
    if (now - state.firstSeenAt < FEEDBACK_INITIAL_DELAY_MS) return { kind: 'none' };
    if (state.snoozedUntil > now) return { kind: 'none' };
    return { kind: 'ask' };
}

export function snoozeFeedbackPrompt(
    state: FeedbackPromptState,
    now: number
): FeedbackPromptState {
    return {
        ...state,
        firstSeenAt: state.firstSeenAt > 0 ? state.firstSeenAt : Math.max(1, Math.floor(now)),
        snoozedUntil: Math.floor(now) + FEEDBACK_SNOOZE_MS,
    };
}

export function completeFeedbackPrompt(state: FeedbackPromptState): FeedbackPromptState {
    return {
        ...state,
        done: true,
    };
}
