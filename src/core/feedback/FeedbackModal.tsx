import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Notice } from 'obsidian';
import {
    Bug,
    Check,
    CheckCircle2,
    Copy,
    ExternalLink,
    Heart,
    Lightbulb,
    MessageSquare,
    Send,
    Star,
} from 'lucide-react';
import { Modal } from '../../components/shared/Modal';
import { useApp } from '../../context/AppContext';
import { useTranslation } from '../i18n';
import { GITHUB_ISSUES_URL } from '../links';
import { openDialog } from '../openDialog';
import { useZenithStore } from '../../store';
import type ZenithPlugin from '../../main';
import { completeFeedbackPrompt } from './feedbackState';
import {
    buildFeedbackIssueLink,
    buildFeedbackPayload,
    collectFeedbackDiagnostics,
    FEEDBACK_CATEGORIES,
    formatDiagnosticsLine,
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

const CATEGORY_ICONS: Record<FeedbackCategory, React.ReactNode> = {
    general: <MessageSquare size={ICON.sm} />,
    praise: <Heart size={ICON.sm} />,
    idea: <Lightbulb size={ICON.sm} />,
    bug: <Bug size={ICON.sm} />,
};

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
    initialCategory = 'general',
    onClose,
}) => {
    const { plugin } = useApp();
    const t = useTranslation();
    const formId = useId();

    const [rating, setRating] = useState<number>(0);
    const [hoverRating, setHoverRating] = useState<number>(0);
    const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
    const [message, setMessage] = useState('');
    const [contact, setContact] = useState('');
    const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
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
    const diagnosticsLine = useMemo(() => formatDiagnosticsLine(diagnostics), [diagnostics]);

    const shownRating = hoverRating || rating;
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
            { rating, category, message, contact, includeDiagnostics },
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
        buildFeedbackPayload({ rating, category, message, contact, includeDiagnostics }, diagnostics);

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
                title={t('feedback.title')}
                size="sm"
                onClose={onClose}
                footer={
                    <button type="button" className="zenith-btn zenith-btn--primary" onClick={onClose}>
                        {t('common.done')}
                    </button>
                }
            >
                <div className="zenith-feedback__thanks">
                    <div className="zenith-feedback__thanks-icon">
                        <CheckCircle2 size={28} />
                    </div>
                    <h4 className="zenith-feedback__thanks-title">{t('feedback.thanks.title')}</h4>
                    <p className="zenith-feedback__thanks-body">{t('feedback.thanks.body')}</p>
                </div>
            </Modal>
        );
    }

    return (
        <Modal
            title={t('feedback.title')}
            size="md"
            onClose={handleClose}
            footer={
                <>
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
                        className="zenith-btn zenith-btn--primary"
                        disabled={!canSend}
                    >
                        <Send size={ICON.sm} />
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
                <p className="zenith-feedback__lead">{t('feedback.lead')}</p>

                <div className="zenith-field">
                    <span className="zenith-field__label">{t('feedback.rating.label')}</span>
                    <div
                        className="zenith-feedback__stars"
                        onMouseLeave={() => setHoverRating(0)}
                    >
                        {[1, 2, 3, 4, 5].map((star) => {
                            const filled = star <= shownRating;
                            return (
                                <button
                                    key={star}
                                    type="button"
                                    className={`zenith-feedback__star${filled ? ' is-filled' : ''}`}
                                    aria-label={`${star} / 5`}
                                    aria-pressed={rating === star}
                                    onMouseEnter={() => setHoverRating(star)}
                                    onClick={() => setRating(rating === star ? 0 : star)}
                                >
                                    <Star size={ICON.lg} />
                                </button>
                            );
                        })}
                        <span className="zenith-feedback__rating-caption">
                            {shownRating > 0
                                ? t(`feedback.rating.${shownRating}`)
                                : t('feedback.rating.optional')}
                        </span>
                    </div>
                </div>

                <div className="zenith-field">
                    <span className="zenith-field__label">{t('feedback.category.label')}</span>
                    <div
                        className="zenith-feedback__categories"
                        role="group"
                        aria-label={t('feedback.category.label')}
                    >
                        {FEEDBACK_CATEGORIES.map((cat) => {
                            const active = category === cat;
                            return (
                                <button
                                    key={cat}
                                    type="button"
                                    aria-pressed={active}
                                    className={`zenith-feedback__cat${active ? ' is-active' : ''}`}
                                    onClick={() => setCategory(cat)}
                                >
                                    {CATEGORY_ICONS[cat]}
                                    <span>{t(`feedback.category.${cat}`)}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="zenith-field">
                    <div className="zenith-feedback__field-head">
                        <label className="zenith-field__label" htmlFor="zenith-feedback-message">
                            {t('feedback.message.label')}
                        </label>
                        {showCounter && (
                            <span
                                className={`zenith-feedback__counter${nearLimit ? ' is-near-limit' : ''}`}
                            >
                                {message.length} / {MAX_FEEDBACK_MESSAGE}
                            </span>
                        )}
                    </div>
                    <textarea
                        id="zenith-feedback-message"
                        className="zenith-input zenith-field__input zenith-field__textarea zenith-feedback__textarea"
                        rows={4}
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
                </div>

                <div className="zenith-field">
                    <label className="zenith-field__label" htmlFor="zenith-feedback-contact">
                        {t('feedback.contact.label')}
                    </label>
                    <input
                        id="zenith-feedback-contact"
                        type="text"
                        className="zenith-input zenith-field__input"
                        maxLength={MAX_FEEDBACK_CONTACT}
                        placeholder={t('feedback.contact.placeholder')}
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                    />
                </div>

                <label className="zenith-feedback__diag">
                    <input
                        type="checkbox"
                        checked={includeDiagnostics}
                        onChange={(e) => setIncludeDiagnostics(e.target.checked)}
                    />
                    <span className="zenith-feedback__diag-text">
                        <span className="zenith-feedback__diag-title">
                            {t('feedback.diagnostics.label')}
                        </span>
                        <code className="zenith-feedback__diag-code">{diagnosticsLine}</code>
                    </span>
                </label>

                {failedState && (
                    <div className="zenith-feedback__fallback" role="alert">
                        <div className="zenith-feedback__fallback-text">
                            {failedState.result.reason === 'server' &&
                            failedState.result.status === 429
                                ? t('feedback.fallback.rateLimited')
                                : t('feedback.fallback.body')}
                        </div>
                        <div className="zenith-feedback__fallback-actions">
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost"
                                onClick={() => void handleOpenGithubFallback()}
                            >
                                <ExternalLink size={ICON.sm} />
                                {t('feedback.fallback.github')}
                            </button>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost"
                                onClick={() => void handleCopyFallback()}
                            >
                                {copied ? <Check size={ICON.sm} /> : <Copy size={ICON.sm} />}
                                {t('feedback.fallback.copy')}
                            </button>
                        </div>
                    </div>
                )}

                <div className="zenith-feedback__github-hint">
                    <span>{t('feedback.githubHint')} </span>
                    <a
                        href={GITHUB_ISSUES_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="zenith-feedback__github-link"
                    >
                        GitHub Issues
                    </a>
                </div>
            </form>
        </Modal>
    );
};
