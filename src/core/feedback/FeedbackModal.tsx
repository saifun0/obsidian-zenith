import React, { useMemo, useState } from 'react';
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
    buildFeedbackIssueUrl,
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
} from './feedbackService';

interface FeedbackModalProps {
    initialCategory?: FeedbackCategory;
    onClose: () => void;
}

const CATEGORY_ICONS: Record<FeedbackCategory, React.ReactNode> = {
    general: <MessageSquare size={14} />,
    praise: <Heart size={14} />,
    idea: <Lightbulb size={14} />,
    bug: <Bug size={14} />,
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

    const [rating, setRating] = useState<number>(0);
    const [hoverRating, setHoverRating] = useState<number>(0);
    const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
    const [message, setMessage] = useState('');
    const [contact, setContact] = useState('');
    const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [failedPayload, setFailedPayload] = useState<FeedbackPayload | null>(null);
    const [copied, setCopied] = useState(false);

    const diagnostics = useMemo(() => collectFeedbackDiagnostics(plugin), [plugin]);
    const diagnosticsLine = useMemo(() => formatDiagnosticsLine(diagnostics), [diagnostics]);

    const shownRating = hoverRating || rating;
    const canSend = message.trim().length > 0 && !sending;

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
        setFailedPayload(null);
        const result = await submitFeedback(payload);
        setSending(false);

        if (result.ok) {
            markCompleted();
            setSent(true);
            return;
        }
        setFailedPayload(payload);
    };

    const handleCopyFallback = async () => {
        if (!failedPayload) return;
        try {
            await navigator.clipboard.writeText(formatFeedbackMarkdown(failedPayload));
            setCopied(true);
            new Notice(t('feedback.fallback.copied'));
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            new Notice(t('feedback.fallback.copyFailed'));
        }
    };

    const handleOpenGithubFallback = () => {
        if (!failedPayload) return;
        markCompleted();
        window.open(buildFeedbackIssueUrl(failedPayload), '_blank', 'noopener,noreferrer');
        onClose();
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
            onClose={onClose}
            footer={
                <>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost"
                        onClick={onClose}
                        disabled={sending}
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--primary"
                        onClick={() => void handleSubmit()}
                        disabled={!canSend}
                    >
                        <Send size={14} />
                        {sending ? t('feedback.sending') : t('feedback.send')}
                    </button>
                </>
            }
        >
            <form className="zenith-form zenith-feedback" onSubmit={(e) => void handleSubmit(e)}>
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
                                    <Star size={22} />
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
                    <div className="zenith-feedback__categories" role="radiogroup">
                        {FEEDBACK_CATEGORIES.map((cat) => {
                            const active = category === cat;
                            return (
                                <button
                                    key={cat}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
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
                    <label className="zenith-field__label" htmlFor="zenith-feedback-message">
                        {t('feedback.message.label')}
                    </label>
                    <textarea
                        id="zenith-feedback-message"
                        className="zenith-input zenith-field__input zenith-field__textarea zenith-feedback__textarea"
                        rows={4}
                        maxLength={MAX_FEEDBACK_MESSAGE}
                        placeholder={t(`feedback.placeholder.${category}`)}
                        value={message}
                        onChange={(e) => {
                            setMessage(e.target.value);
                            if (failedPayload) setFailedPayload(null);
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

                {failedPayload && (
                    <div className="zenith-feedback__fallback" role="alert">
                        <div className="zenith-feedback__fallback-text">
                            {t('feedback.fallback.body')}
                        </div>
                        <div className="zenith-feedback__fallback-actions">
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost"
                                onClick={handleOpenGithubFallback}
                            >
                                <ExternalLink size={13} />
                                {t('feedback.fallback.github')}
                            </button>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost"
                                onClick={() => void handleCopyFallback()}
                            >
                                {copied ? <Check size={13} /> : <Copy size={13} />}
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
