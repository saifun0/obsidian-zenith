import React, { Component, useState, type FC, type ReactNode } from 'react';
import { useApp } from '../../context/AppContext';
import { useTranslation } from '../../core/i18n';
import {
    formatDiagnosticsLine,
    collectFeedbackDiagnostics,
} from '../../core/feedback/feedbackService';

interface BoundaryProps {
    /** What the section is called, as its tab says it. */
    name: string;
    children?: ReactNode;
}

/**
 * Around every section: one that throws while it draws says so in its own
 * place, with a way to open it again. Without it React takes the whole tree
 * down, and what was left was an empty tab with nothing to press.
 */
export class SectionBoundary extends Component<BoundaryProps, { error: Error | null }> {
    state: { error: Error | null } = { error: null };

    static getDerivedStateFromError(error: unknown) {
        return { error: error instanceof Error ? error : new Error(String(error)) };
    }

    componentDidCatch(error: unknown) {
        console.error(`Zenith: "${this.props.name}" could not be drawn`, error);
    }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <SectionFailed
                name={this.props.name}
                error={this.state.error}
                onAgain={() => this.setState({ error: null })}
            />
        );
    }
}

const SectionFailed: FC<{ name: string; error: Error; onAgain: () => void }> = ({
    name,
    error,
    onAgain,
}) => {
    const t = useTranslation();
    const { plugin } = useApp();
    const [copied, setCopied] = useState(false);

    const copy = async () => {
        const about = formatDiagnosticsLine(collectFeedbackDiagnostics(plugin));
        try {
            await navigator.clipboard.writeText(
                [about, '', error.stack ?? error.message].join('\n')
            );
            setCopied(true);
        } catch (err) {
            console.error('Zenith: could not copy the error', err);
        }
    };

    return (
        <div className="zenith-section-fail" role="alert">
            <h1>{t('section.failed', { name })}</h1>
            <p>{t('section.failed.sub')}</p>
            <details>
                <summary>{t('section.failed.details')}</summary>
                <pre>{error.message}</pre>
            </details>
            <div>
                <button type="button" className="zenith-btn zenith-btn--cta" onClick={onAgain}>
                    {t('section.failed.again')}
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline"
                    onClick={() => void copy()}
                >
                    {t(copied ? 'settings.about.copiedDiag' : 'section.failed.copy')}
                </button>
            </div>
        </div>
    );
};
