import type ZenithPlugin from '../../main';
import { useZenithStore } from '../../store';
import { featureEnabled } from '../features';
import { ZENITH_ICON } from '../brandIcon';
import { translateNow } from '../i18n';
import { ZenithNotice } from '../zenithNotice';
import { openFeedbackModal } from './FeedbackModal';
import {
    completeFeedbackPrompt,
    evaluateFeedbackPrompt,
    snoozeFeedbackPrompt,
} from './feedbackState';

/**
 * Gentle, non-blocking invitation shown once after five days of using Zenith.
 *
 * Waits until the workspace and notes have settled, stays out of the way of
 * first-run onboarding, and uses a notice rather than a modal so it
 * never steals focus from a note being written.
 */

const PROMPT_DELAY_MS = 8500;

export function scheduleFeedbackPrompt(
    plugin: ZenithPlugin,
    delayMs = PROMPT_DELAY_MS
): () => void {
    let disposed = false;
    let activeNotice: ZenithNotice | null = null;
    let unsubscribeOnboarding: (() => void) | null = null;

    const runCheck = () => {
        if (disposed || activeNotice) return;
        const { settings, updateSettings } = useZenithStore.getState();
        const now = Date.now();
        const featureOn = featureEnabled(settings, 'core.feedbackPrompt');
        const decision = evaluateFeedbackPrompt(
            settings.feedbackPrompt,
            now,
            featureOn,
            settings.profilesOnboarded
        );

        if (decision.kind === 'seed') {
            updateSettings({ feedbackPrompt: decision.next });
            return;
        }
        if (decision.kind === 'ask') {
            activeNotice = showFeedbackNotice(
                plugin,
                () => disposed,
                () => {
                    activeNotice = null;
                }
            );
        }
    };

    const timer = window.setTimeout(() => {
        runCheck();
        // If first-run onboarding was still open at startup, seed `firstSeenAt`
        // as soon as it finishes instead of waiting until the next launch.
        if (!disposed && !useZenithStore.getState().settings.profilesOnboarded) {
            unsubscribeOnboarding = useZenithStore.subscribe(
                (state) => state.settings.profilesOnboarded,
                (onboarded) => {
                    if (!onboarded || disposed) return;
                    unsubscribeOnboarding?.();
                    unsubscribeOnboarding = null;
                    runCheck();
                }
            );
        }
    }, delayMs);

    return () => {
        disposed = true;
        window.clearTimeout(timer);
        unsubscribeOnboarding?.();
        unsubscribeOnboarding = null;
        activeNotice?.hide();
        activeNotice = null;
    };
}

function showFeedbackNotice(
    plugin: ZenithPlugin,
    isDisposed: () => boolean,
    onClosed: () => void
): ZenithNotice {
    const answer = (label: string, next: typeof snoozeFeedbackPrompt, then?: () => void) => ({
        label: translateNow(label),
        run: () => {
            onClosed();
            if (isDisposed()) return;
            const { settings, updateSettings } = useZenithStore.getState();
            updateSettings({ feedbackPrompt: next(settings.feedbackPrompt, Date.now()) });
            then?.();
        },
    });
    return new ZenithNotice({
        mark: { icon: ZENITH_ICON },
        title: translateNow('feedback.prompt.title'),
        body: translateNow('feedback.prompt.body'),
        answers: [
            // Snoozed at once, so closing the dialog without sending does not
            // bring the notice straight back on the next start; sending marks
            // it done.
            {
                ...answer('feedback.prompt.open', snoozeFeedbackPrompt, () =>
                    openFeedbackModal(plugin)
                ),
                primary: true,
            },
            answer('feedback.prompt.later', snoozeFeedbackPrompt),
            answer('feedback.prompt.dismiss', completeFeedbackPrompt),
        ],
        timeout: 0,
    });
}
