import React, { useEffect, useRef, useState } from 'react';
import { Notice } from 'obsidian';
import { Check, RefreshCw } from 'lucide-react';
import type { ModuleManifest } from '../../core/IModule';
import { useApp } from '../../context/AppContext';
import { useTranslation } from '../../core/i18n';
import {
    AUTHOR_SITE_HOST,
    AUTHOR_SITE_URL,
    GITHUB_ISSUES_URL,
    GITHUB_REPO_URL,
} from '../../core/links';
import { TEST_VERSION } from '../../core/testBuild';
import { checkUpdateStatus, type ManualUpdateStatus } from '../../core/updateCheck';
import { openFeedbackModal } from '../../core/feedback/FeedbackModal';
import {
    collectFeedbackDiagnostics,
    formatDiagnosticsLine,
} from '../../core/feedback/feedbackService';
import { HorizonDots } from './HorizonDots';
import { MenuRow } from './MenuRow';
import { TestVaultReset } from './TestVaultReset';

import { ICON } from '../../components/shared/iconSize';

interface AboutPanelProps {
    availableModules: ModuleManifest[];
    activeModuleIds: string[];
    onOpenModules: () => void;
    onOpenDebug: () => void;
}

/** The author's page: what this is, which version, and where to write. */
export const AboutPanel: React.FC<AboutPanelProps> = ({
    availableModules,
    activeModuleIds,
    onOpenModules,
    onOpenDebug,
}) => {
    const { plugin } = useApp();
    const t = useTranslation();
    const m = plugin.manifest;
    const active = availableModules.filter((mod) => activeModuleIds.includes(mod.id));

    return (
        <div className="zenith-settings__content zenith-about">
            <div className="zenith-about__hero">
                <HorizonDots />
                <div className="zenith-about__words">
                    <h3 className="zenith-about__name">{m.name}</h3>
                    <span className="zenith-about__version">
                        {t('settings.about.version', { version: m.version })}
                    </span>
                    <p className="zenith-about__lead">{t('settings.about.tagline')}</p>
                    <a
                        className="zenith-about__sign"
                        href={AUTHOR_SITE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t('settings.about.byAuthor', { author: m.author || 'Saifun' })}
                    >
                        <b>saifun</b>
                        <i aria-hidden="true" />
                    </a>
                </div>
            </div>

            <div className="zenith-settings__menu">
                <UpdateRow id={m.id} version={m.version} />
                <MenuRow
                    title={t('settings.modules')}
                    value={
                        <>
                            <span className="zenith-about__modules" aria-hidden="true">
                                {availableModules.map((mod) => (
                                    <i
                                        key={mod.id}
                                        className={
                                            activeModuleIds.includes(mod.id) ? 'is-on' : undefined
                                        }
                                    />
                                ))}
                            </span>
                            {t('settings.about.modulesCount', {
                                active: active.length,
                                total: availableModules.length,
                            })}
                        </>
                    }
                    onClick={onOpenModules}
                />
            </div>

            <div className="zenith-settings__menu">
                <MenuRow
                    title={t('settings.about.feedback')}
                    onClick={() => openFeedbackModal(plugin)}
                />
                <MenuRow
                    title={t('settings.about.website')}
                    value={AUTHOR_SITE_HOST}
                    href={AUTHOR_SITE_URL}
                />
                <MenuRow title={t('settings.about.source')} value="GitHub" href={GITHUB_REPO_URL} />
                <MenuRow
                    title={t('settings.about.issues')}
                    value="GitHub Issues"
                    href={GITHUB_ISSUES_URL}
                />
            </div>

            <div className="zenith-about__foot">
                <span>{t('settings.about.license', { minApp: m.minAppVersion })}</span>
                <span className="zenith-about__foot-links">
                    <CopySystemInfo />
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link"
                        onClick={onOpenDebug}
                    >
                        {t('settings.about.debug')}
                    </button>
                </span>
            </div>
            {TEST_VERSION ? <TestVaultReset /> : null}
        </div>
    );
};

/** Asks GitHub for the latest version, when told to. */
const UpdateRow: React.FC<{ id: string; version: string }> = ({ id, version }) => {
    const t = useTranslation();
    const [checking, setChecking] = useState(false);
    const [state, setState] = useState<ManualUpdateStatus | null>(null);
    const gone = useRef(false);
    useEffect(() => {
        gone.current = false;
        return () => {
            gone.current = true;
        };
    }, []);

    const check = async () => {
        setChecking(true);
        const status = await checkUpdateStatus(version);
        if (gone.current) return;
        setChecking(false);
        setState(status);
    };

    const answer = () => {
        if (checking)
            return (
                <span className="zenith-about__status">
                    <RefreshCw size={ICON.sm} className="zenith-spin" />
                    {t('settings.about.checkingUpdates')}
                </span>
            );
        switch (state?.kind) {
            case 'available':
                return (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--cta"
                        onClick={() =>
                            window.open(`obsidian://show-plugin?id=${encodeURIComponent(id)}`)
                        }
                    >
                        {t('settings.about.install', { version: state.version })}
                    </button>
                );
            case 'up-to-date':
                return (
                    <span className="zenith-about__status is-ok">
                        <Check size={ICON.sm} />
                        {t('settings.about.upToDate')}
                    </span>
                );
            case 'needs-newer-app':
                return (
                    <span className="zenith-about__status">
                        {t('settings.about.needsNewerApp', {
                            version: state.version,
                            minApp: state.minAppVersion,
                        })}
                    </span>
                );
            case 'unreachable':
                return (
                    <>
                        <span className="zenith-about__status">
                            {t('settings.about.updateUnreachable')}
                        </span>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            onClick={() => void check()}
                        >
                            {t('settings.about.retry')}
                        </button>
                    </>
                );
            default:
                return (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline"
                        onClick={() => void check()}
                    >
                        {t('settings.about.checkUpdates')}
                    </button>
                );
        }
    };

    return (
        <div className="zenith-about__update">
            <span className="zenith-settings__menu-title">{t('settings.about.update')}</span>
            <span className="zenith-about__answer" aria-live="polite">
                {answer()}
            </span>
        </div>
    );
};

/** What a bug report needs — versions, platform, modules — on the clipboard. */
const CopySystemInfo: React.FC = () => {
    const { plugin } = useApp();
    const t = useTranslation();
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!copied) return;
        const timer = window.setTimeout(() => setCopied(false), 2000);
        return () => window.clearTimeout(timer);
    }, [copied]);

    const copy = async () => {
        const line = formatDiagnosticsLine(collectFeedbackDiagnostics(plugin));
        try {
            await navigator.clipboard.writeText(line);
            setCopied(true);
        } catch {
            // No clipboard: the line itself, to copy by hand.
            new Notice(line);
        }
    };

    return (
        <button
            type="button"
            className="zenith-btn zenith-btn--link"
            aria-live="polite"
            onClick={() => void copy()}
        >
            {t(copied ? 'settings.about.copiedDiag' : 'settings.about.copyDiag')}
        </button>
    );
};
