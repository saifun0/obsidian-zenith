import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Notice } from 'obsidian';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { FailLine } from '../../components/shared/FailLine';
import { Modal } from '../../components/shared/Modal';
import { Segmented } from '../../components/shared/Segmented';
import { Switch } from '../../components/shared/Switch';
import { useApp } from '../../context/AppContext';
import { useTranslation } from '../i18n';
import { openDialog } from '../openDialog';
import { useZenithStore } from '../../store';
import type ZenithPlugin from '../../main';
import { completeFeedbackPrompt } from './feedbackState';
import {
    buildFeedbackIssueLink,
    buildFeedbackPayload,
    collectFeedbackDiagnostics,
    formatFeedbackMarkdown,
    MAX_FEEDBACK_CONTACT,
    MAX_FEEDBACK_MESSAGE,
    submitFeedback,
    type FeedbackCategory,
    type FeedbackPayload,
    type FeedbackSendResult,
} from './feedbackService';

import { ICON } from '../../components/shared/iconSize';
interface FeedbackModalProps {
    initialCategory?: FeedbackCategory;
    onClose: () => void;
}

/** As they are offered: what is written most often first. */
const TOPICS: readonly FeedbackCategory[] = ['idea', 'bug', 'praise', 'general'];

/** Open the feedback dialog from anywhere in the plugin. */
export function openFeedbackModal(
    plugin: ZenithPlugin,
    initialCategory?: FeedbackCategory
): void {
    openDialog(plugin, (close) => (
        <FeedbackModal initialCategory={initialCategory} onClose={close} />
    ));
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
    initialCategory = 'idea',
    onClose,
}) => {
    const { plugin } = useApp();
    const t = useTranslation();
    const formId = useId();

    const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
    const [message, setMessage] = useState('');
    const [contact, setContact] = useState('');
    const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
    const [showSent, setShowSent] = useState(false);
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [failedState, setFailedState] = useState<{
        payload: FeedbackPayload;
        result: Extract<FeedbackSendResult, { ok: false }>;
    } | null>(null);
    const [copied, setCopied] = useState(false);

    const mountedRef = useRef(true);
    const copiedTimerRef = useRef<number | null>(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (copiedTimerRef.current !== null) {
                window.clearTimeout(copiedTimerRef.current);
                copiedTimerRef.current = null;
            }
        };
    }, []);

    const diagnostics = useMemo(() => collectFeedbackDiagnostics(plugin), [plugin]);

    const canSend = message.trim().length > 0 && !sending;
    const showCounter = message.length >= Math.floor(MAX_FEEDBACK_MESSAGE * 0.65);
    const nearLimit = message.length >= Math.floor(MAX_FEEDBACK_MESSAGE * 0.9);

    const handleClose = () => {
        if (!sending) onClose();
    };

    const markCompleted = () => {
        const current = useZenithStore.getState().settings.feedbackPrompt;
        useZenithStore.getState().updateSettings({
            feedbackPrompt: completeFeedbackPrompt(current),
        });
    };

    const handleSubmit = async (e?: React.FormEvent) => {
        e?.preventDefault();
        const payload = buildFeedbackPayload(
            { rating: 0, category, message, contact, includeDiagnostics },
            diagnostics
        );
        if (!payload || sending) return;

        setSending(true);
        setFailedState(null);
        const result = await submitFeedback(payload);

        if (result.ok) {
            markCompleted();
            if (mountedRef.current) {
                setSending(false);
                setSent(true);
            }
            return;
        }
        if (mountedRef.current) {
            setSending(false);
            setFailedState({ payload, result });
        }
    };

    /**
     * The submission as the form stands NOW. After a failed send the user may
     * still edit — clear the contact, untick the diagnostics — and the
     * fallbacks must carry that, not what was in the form when sending failed.
     */
    const currentPayload = () =>
        buildFeedbackPayload({ rating: 0, category, message, contact, includeDiagnostics }, diagnostics);

    const handleCopyFallback = async () => {
        if (!failedState) return;
        const payload = currentPayload();
        if (!payload) return;
        try {
            await navigator.clipboard.writeText(formatFeedbackMarkdown(payload));
            if (!mountedRef.current) return;
            setCopied(true);
            new Notice(t('feedback.fallback.copied'));
            if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
            copiedTimerRef.current = window.setTimeout(() => {
                if (mountedRef.current) setCopied(false);
            }, 2000);
        } catch {
            new Notice(t('feedback.fallback.copyFailed'));
        }
    };

    const handleOpenGithubFallback = async () => {
        if (!failedState) return;
        const payload = currentPayload();
        if (!payload) return;
        const { url, truncated } = buildFeedbackIssueLink(payload);
        if (truncated) {
            try {
                await navigator.clipboard.writeText(formatFeedbackMarkdown(payload));
                new Notice(t('feedback.fallback.githubCopied'));
            } catch {
                // Still open the shortened issue link even if clipboard is unavailable.
            }
        }
        markCompleted();
        window.open(url, '_blank', 'noopener,noreferrer');
        if (mountedRef.current) onClose();
    };

    if (sent) {
        return (
            <Modal
                title={t('feedback.thanks.title')}
                size="sm"
                onClose={onClose}
                footer={
                    <button type="button" className="zenith-btn zenith-btn--cta" onClick={onClose}>
                        {t('common.done')}
                    </button>
                }
            >
                <p className="zenith-dialog__sub">{t('feedback.thanks.body')}</p>
            </Modal>
        );
    }

    // What would leave this device, word for word, for whoever wants to read it first.
    const outgoing = currentPayload();

    return (
        <Modal
            title={t('feedback.title')}
            size="md"
            onClose={handleClose}
            footer={
                <>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word zenith-dialog__aside"
                        aria-expanded={showSent}
                        disabled={!outgoing}
                        onClick={() => setShowSent((v) => !v)}
                    >
                        {t('feedback.outgoing')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost"
                        onClick={handleClose}
                        disabled={sending}
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="submit"
                        form={formId}
                        className="zenith-btn zenith-btn--cta"
                        disabled={!canSend}
                    >
                        {sending ? t('feedback.sending') : t('feedback.send')}
                    </button>
                </>
            }
        >
            <form
                id={formId}
                className="zenith-form zenith-feedback"
                onSubmit={(e) => void handleSubmit(e)}
            >
                <Segmented
                    label={t('feedback.category.label')}
                    value={category}
                    onChange={setCategory}
                    options={TOPICS.map((id) => ({ id, label: t(`feedback.category.${id}`) }))}
                />

                <div className="zenith-field">
                    <textarea
                        className="zenith-input zenith-field__input zenith-field__textarea zenith-feedback__textarea"
                        aria-label={t('feedback.message.label')}
                        rows={5}
                        maxLength={MAX_FEEDBACK_MESSAGE}
                        placeholder={t(`feedback.placeholder.${category}`)}
                        value={message}
                        onChange={(e) => {
                            setMessage(e.target.value);
                            if (failedState) setFailedState(null);
                        }}
                        onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canSend) {
                                e.preventDefault();
                                void handleSubmit();
                            }
                        }}
                    />
                    {showCounter && (
                        <span
                            className={`zenith-feedback__counter${nearLimit ? ' is-near-limit' : ''}`}
                        >
                            {message.length} / {MAX_FEEDBACK_MESSAGE}
                        </span>
                    )}
                </div>

                <input
                    type="text"
                    className="zenith-input zenith-field__input"
                    aria-label={t('feedback.contact.placeholder')}
                    maxLength={MAX_FEEDBACK_CONTACT}
                    placeholder={t('feedback.contact.placeholder')}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                />

                <div className="zenith-dialog__switchrow">
                    <span>
                        {t('feedback.diagnostics.label')}
                        <small>{t('feedback.diagnostics.desc')}</small>
                    </span>
                    <Switch
                        checked={includeDiagnostics}
                        onChange={setIncludeDiagnostics}
                        label={t('feedback.diagnostics.label')}
                    />
                </div>

                {showSent && outgoing && (
                    <pre className="zenith-feedback__outgoing">
                        {formatFeedbackMarkdown(outgoing)}
                    </pre>
                )}

                {failedState && (
                    <div className="zenith-feedback__fallback" role="alert">
                        <FailLine>
                            {failedState.result.reason === 'server' &&
                            failedState.result.status === 429
                                ? t('feedback.fallback.rateLimited')
                                : t('feedback.fallback.body')}
                        </FailLine>
                        <div className="zenith-feedback__fallback-actions">
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--outline"
                                onClick={() => void handleOpenGithubFallback()}
                            >
                                <ExternalLink size={ICON.sm} />
                                {t('feedback.fallback.github')}
                            </button>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--outline"
                                onClick={() => void handleCopyFallback()}
                            >
                                {copied ? <Check size={ICON.sm} /> : <Copy size={ICON.sm} />}
                                {t('feedback.fallback.copy')}
                            </button>
                        </div>
                    </div>
                )}
            </form>
        </Modal>
    );
};
