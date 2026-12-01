import { Notice } from 'obsidian';
import type ZenithPlugin from '../../main';
import { useZenithStore } from '../../store';
import { featureEnabled } from '../features';
import { translateNow } from '../i18n';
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
 * first-run onboarding, and uses an Obsidian Notice rather than a modal so it
 * never steals focus from a note being written.
 */

const PROMPT_DELAY_MS = 8500;

export function scheduleFeedbackPrompt(plugin: ZenithPlugin): () => void {
    const timer = window.setTimeout(() => runFeedbackPromptCheck(plugin), PROMPT_DELAY_MS);
    return () => window.clearTimeout(timer);
}

function runFeedbackPromptCheck(plugin: ZenithPlugin): void {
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
        showFeedbackNotice(plugin);
    }
}

function showFeedbackNotice(plugin: ZenithPlugin): void {
    const fragment = createFragment();
    const root = fragment.createDiv({ cls: 'zenith-feedback-notice' });
    root.createDiv({
        cls: 'zenith-feedback-notice__title',
        text: translateNow('feedback.prompt.title'),
    });
    root.createDiv({
        cls: 'zenith-feedback-notice__body',
        text: translateNow('feedback.prompt.body'),
    });

    const actions = root.createDiv({ cls: 'zenith-feedback-notice__actions' });
    const openBtn = actions.createEl('button', {
        cls: 'zenith-feedback-notice__btn zenith-feedback-notice__btn--primary',
        text: translateNow('feedback.prompt.open'),
        attr: { type: 'button' },
    });
    const laterBtn = actions.createEl('button', {
        cls: 'zenith-feedback-notice__btn',
        text: translateNow('feedback.prompt.later'),
        attr: { type: 'button' },
    });
    const dismissBtn = actions.createEl('button', {
        cls: 'zenith-feedback-notice__btn zenith-feedback-notice__btn--muted',
        text: translateNow('feedback.prompt.dismiss'),
        attr: { type: 'button' },
    });

    const notice = new Notice(fragment, 0);
    notice.containerEl.addClass('zenith-notice');

    openBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const current = useZenithStore.getState().settings.feedbackPrompt;
        // Snooze immediately so closing the dialog without sending does not
        // bring the notice straight back on the next start; sending marks done.
        useZenithStore.getState().updateSettings({
            feedbackPrompt: snoozeFeedbackPrompt(current, Date.now()),
        });
        notice.hide();
        openFeedbackModal(plugin);
    });

    laterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const current = useZenithStore.getState().settings.feedbackPrompt;
        useZenithStore.getState().updateSettings({
            feedbackPrompt: snoozeFeedbackPrompt(current, Date.now()),
        });
        notice.hide();
    });

    dismissBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const current = useZenithStore.getState().settings.feedbackPrompt;
        useZenithStore.getState().updateSettings({
            feedbackPrompt: completeFeedbackPrompt(current),
        });
        notice.hide();
    });
}
