import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Notice } from 'obsidian';
import {
    ArrowUpRight,
    Bug,
    Check,
    ChevronRight,
    Code2,
    Copy,
    Globe,
    LayoutGrid,
    LifeBuoy,
    MessageSquarePlus,
    RefreshCw,
    ShieldCheck,
} from 'lucide-react';
import type { ModuleManifest } from '../../core/IModule';
import { useApp } from '../../context/AppContext';
import { useTranslation } from '../../core/i18n';
import {
    AUTHOR_SITE_HOST,
    AUTHOR_SITE_URL,
    GITHUB_ISSUES_URL,
    GITHUB_REPO,
    GITHUB_REPO_URL,
} from '../../core/links';
import { checkUpdateStatus, type ManualUpdateStatus } from '../../core/updateCheck';
import { openFeedbackModal } from '../../core/feedback/FeedbackModal';
import {
    collectFeedbackDiagnostics,
    formatDiagnosticsLine,
} from '../../core/feedback/feedbackService';
import { DynamicIcon } from '../../components/shared/DynamicIcon';

/** Zenith's 24-unit line mark — matches `core/brandIcon.ts`. */
export const ZenithMark: React.FC<{ size?: number; className?: string }> = ({
    size = 20,
    className,
}) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
    >
        <path d="M8.74 2.54A10 10 0 1 0 15.26 2.54" />
        <circle cx="12" cy="2.2" r="1.4" fill="currentColor" stroke="none" />
        <path d="M8.5 8.5h7l-7 7h7" />
    </svg>
);

/** Dawn-sky emblem from `docs/images/logo.svg`, clipped by `.zenith-about__logo`. */
const ZenithLogoTile: React.FC = () => {
    const uid = useId();
    const skyId = `${uid}-sky`;
    const dawnId = `${uid}-dawn`;
    const glowId = `${uid}-glow`;
    return (
        <svg viewBox="0 0 512 512" width="56" height="56" aria-hidden="true">
            <defs>
                <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#090a1f" />
                    <stop offset=".3" stopColor="#17134a" />
                    <stop offset=".55" stopColor="#3d2377" />
                    <stop offset=".74" stopColor="#7e3a8d" />
                    <stop offset=".88" stopColor="#cf6079" />
                    <stop offset="1" stopColor="#ffb783" />
                </linearGradient>
                <radialGradient id={dawnId} cx=".6" cy="1.02" r=".62">
                    <stop offset="0" stopColor="#ffd9a6" stopOpacity=".95" />
                    <stop offset=".3" stopColor="#ff9a72" stopOpacity=".5" />
                    <stop offset=".65" stopColor="#b9539a" stopOpacity=".14" />
                    <stop offset="1" stopColor="#5a2f9a" stopOpacity="0" />
                </radialGradient>
                <radialGradient id={glowId} cx=".5" cy=".5" r=".5">
                    <stop offset="0" stopColor="#fff" stopOpacity=".9" />
                    <stop offset=".25" stopColor="#e9e3ff" stopOpacity=".42" />
                    <stop offset="1" stopColor="#cfc4ff" stopOpacity="0" />
                </radialGradient>
            </defs>
            <rect width="512" height="512" fill={`url(#${skyId})`} />
            <rect width="512" height="512" fill={`url(#${dawnId})`} />
            <g fill="#fff">
                <circle cx="74" cy="92" r="3" opacity=".7" />
                <circle cx="132" cy="48" r="2.2" opacity=".55" />
                <circle cx="402" cy="70" r="2.6" opacity=".65" />
                <circle cx="452" cy="148" r="2" opacity=".5" />
                <circle cx="58" cy="206" r="2" opacity=".45" />
                <circle cx="346" cy="38" r="1.8" opacity=".5" />
            </g>
            <path
                d="M0 438c70-26 132-30 196-12s118 22 174 4 96-22 142-10v92H0z"
                fill="#3a2167"
                opacity=".9"
            />
            <path d="M0 468c84-24 150-20 222-4s132 14 290-16v64H0z" fill="#190f38" />
            <g
                transform="translate(88 82) scale(14)"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <circle cx="12" cy="2.2" r="4.4" fill={`url(#${glowId})`} stroke="none" />
                <g stroke="#fff" strokeWidth="2.1">
                    <path d="M8.74 2.54A10 10 0 1 0 15.26 2.54" />
                    <path d="M8.5 8.5h7l-7 7h7" />
                </g>
                <circle cx="12" cy="2.2" r="1.4" fill="#fff" stroke="none" />
            </g>
        </svg>
    );
};

interface AboutPanelProps {
    availableModules: ModuleManifest[];
    activeModuleIds: string[];
    onOpenModules: () => void;
    onOpenModuleSettings: (moduleId: string) => void;
    onOpenDebug: () => void;
}

export const AboutPanel: React.FC<AboutPanelProps> = ({
    availableModules,
    activeModuleIds,
    onOpenModules,
    onOpenModuleSettings,
    onOpenDebug,
}) => {
    const { plugin } = useApp();
    const t = useTranslation();

    const [checking, setChecking] = useState(false);
    const [updateState, setUpdateState] = useState<ManualUpdateStatus | null>(null);
    const [copiedDiag, setCopiedDiag] = useState(false);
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

    const m = plugin.manifest;
    const activeSet = useMemo(() => new Set(activeModuleIds), [activeModuleIds]);
    const activeCount = useMemo(
        () => availableModules.filter((mod) => activeSet.has(mod.id)).length,
        [availableModules, activeSet]
    );

    const handleCheckUpdates = async () => {
        if (checking) return;
        setChecking(true);
        const status = await checkUpdateStatus(m.version);
        if (!mountedRef.current) return;
        setChecking(false);
        setUpdateState(status);
    };

    const handleCopyDiagnostics = async () => {
        const line = formatDiagnosticsLine(collectFeedbackDiagnostics(plugin));
        try {
            await navigator.clipboard.writeText(line);
            if (!mountedRef.current) return;
            setCopiedDiag(true);
            new Notice(t('settings.about.copiedDiag'));
            if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
            copiedTimerRef.current = window.setTimeout(() => {
                if (mountedRef.current) setCopiedDiag(false);
            }, 2000);
        } catch {
            new Notice(line);
        }
    };

    const renderUpdateControl = () => {
        if (checking) {
            return (
                <span className="zenith-about__status-pill">
                    <RefreshCw size={12} className="zenith-about__spin" />
                    {t('settings.about.checkingUpdates')}
                </span>
            );
        }
        if (updateState?.kind === 'available') {
            return (
                <button
                    type="button"
                    className="zenith-settings__inline-btn zenith-settings__inline-btn--cta"
                    onClick={() =>
                        window.open(
                            `obsidian://show-plugin?id=${encodeURIComponent(m.id)}`
                        )
                    }
                >
                    <ArrowUpRight size={13} />
                    {t('update.available', { version: updateState.version })}
                </button>
            );
        }
        if (updateState?.kind === 'up-to-date') {
            return (
                <span className="zenith-about__status-pill is-ok">
                    <Check size={12} />
                    {t('settings.about.upToDate')}
                </span>
            );
        }
        if (updateState?.kind === 'needs-newer-app') {
            return (
                <span className="zenith-about__status-pill">
                    {t('settings.about.needsNewerApp', {
                        version: updateState.version,
                        minApp: updateState.minAppVersion,
                    })}
                </span>
            );
        }
        if (updateState?.kind === 'unreachable') {
            return (
                <button
                    type="button"
                    className="zenith-settings__inline-btn"
                    onClick={() => void handleCheckUpdates()}
                >
                    <RefreshCw size={12} />
                    {t('settings.about.updateUnreachable')}
                </button>
            );
        }
        return (
            <button
                type="button"
                className="zenith-settings__inline-btn"
                onClick={() => void handleCheckUpdates()}
            >
                <RefreshCw size={12} />
                {t('settings.about.checkUpdates')}
            </button>
        );
    };

    return (
        <div className="zenith-settings__content zenith-about">
            {/* ── Hero card ── */}
            <div className="zenith-about__hero-card">
                <div className="zenith-about__hero">
                    <div className="zenith-about__logo">
                        <ZenithLogoTile />
                    </div>
                    <div className="zenith-about__heading">
                        <div className="zenith-about__title-row">
                            <span className="zenith-about__name">{m.name}</span>
                            <span className="zenith-about__version-badge">v{m.version}</span>
                        </div>
                        <div className="zenith-about__byline">
                            <span>{t('settings.about.byAuthor', { author: m.author || 'Saifun' })}</span>
                            <span className="zenith-about__dot" aria-hidden="true">·</span>
                            <a
                                href={AUTHOR_SITE_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="zenith-about__author-link"
                            >
                                {AUTHOR_SITE_HOST}
                                <ArrowUpRight size={12} />
                            </a>
                        </div>
                    </div>
                    <div className="zenith-about__hero-action">{renderUpdateControl()}</div>
                </div>

                <p className="zenith-about__desc">{t('settings.about.tagline')}</p>

                <div className="zenith-about__trust">
                    <ShieldCheck size={15} className="zenith-about__trust-icon" />
                    <span>{t('settings.about.note')}</span>
                </div>
            </div>

            {/* ── Quick links & feedback ── */}
            <div className="zenith-about__links">
                <a
                    href={AUTHOR_SITE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="zenith-about__link-card is-featured"
                >
                    <div className="zenith-about__link-icon">
                        <Globe size={18} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.website')}
                        </span>
                        <span className="zenith-about__link-desc">
                            {AUTHOR_SITE_HOST} — {t('settings.about.website.desc')}
                        </span>
                    </div>
                    <ArrowUpRight size={15} className="zenith-about__link-trail" />
                </a>

                <button
                    type="button"
                    className="zenith-about__link-card is-accent"
                    onClick={() => openFeedbackModal(plugin)}
                >
                    <div className="zenith-about__link-icon">
                        <MessageSquarePlus size={18} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.feedback')}
                        </span>
                        <span className="zenith-about__link-desc">
                            {t('settings.about.feedback.desc')}
                        </span>
                    </div>
                    <ChevronRight size={15} className="zenith-about__link-trail" />
                </button>

                <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="zenith-about__link-card"
                >
                    <div className="zenith-about__link-icon">
                        <Code2 size={18} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.source')}
                        </span>
                        <span className="zenith-about__link-desc">{GITHUB_REPO}</span>
                    </div>
                    <ArrowUpRight size={15} className="zenith-about__link-trail" />
                </a>

                <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="zenith-about__link-card"
                >
                    <div className="zenith-about__link-icon">
                        <LifeBuoy size={18} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.issues')}
                        </span>
                        <span className="zenith-about__link-desc">
                            {t('settings.about.issues.desc')}
                        </span>
                    </div>
                    <ArrowUpRight size={15} className="zenith-about__link-trail" />
                </a>
            </div>

            {/* ── Modules overview ── */}
            <div className="zenith-about__section-card">
                <div className="zenith-about__section-head">
                    <span className="zenith-about__section-title">
                        {t('settings.about.modules')}
                    </span>
                    <button
                        type="button"
                        className="zenith-about__section-link"
                        onClick={onOpenModules}
                    >
                        <span>
                            {t('settings.about.modulesCount', {
                                active: activeCount,
                                total: availableModules.length,
                            })}
                        </span>
                        <ChevronRight size={13} />
                    </button>
                </div>
                <div className="zenith-about__chips">
                    {availableModules.map((mod) => {
                        const on = activeSet.has(mod.id);
                        return (
                            <button
                                key={mod.id}
                                type="button"
                                className={`zenith-about__chip${on ? ' is-active' : ''}`}
                                title={mod.description}
                                onClick={() => onOpenModuleSettings(mod.id)}
                            >
                                <DynamicIcon
                                    name={mod.icon ?? ''}
                                    fallback={LayoutGrid}
                                    size={13}
                                />
                                <span>{mod.name}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* ── Facts & Diagnostics ── */}
            <div className="zenith-about__facts">
                <div className="zenith-about__fact">
                    <span className="zenith-about__fact-key">{t('settings.about.author')}</span>
                    <span className="zenith-about__fact-val">
                        <a
                            href={AUTHOR_SITE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="zenith-about__fact-link"
                        >
                            {m.author || 'Saifun'} ({AUTHOR_SITE_HOST})
                            <ArrowUpRight size={12} />
                        </a>
                    </span>
                </div>
                <div className="zenith-about__fact">
                    <span className="zenith-about__fact-key">{t('settings.about.version')}</span>
                    <span className="zenith-about__fact-val">{m.version}</span>
                </div>
                <div className="zenith-about__fact">
                    <span className="zenith-about__fact-key">{t('settings.about.minApp')}</span>
                    <span className="zenith-about__fact-val">{m.minAppVersion}</span>
                </div>
                <div className="zenith-about__fact">
                    <span className="zenith-about__fact-key">{t('settings.about.license')}</span>
                    <span className="zenith-about__fact-val">MIT</span>
                </div>
            </div>

            <div className="zenith-about__actions">
                <button
                    type="button"
                    className="zenith-settings__inline-btn"
                    onClick={() => void handleCopyDiagnostics()}
                >
                    {copiedDiag ? <Check size={13} /> : <Copy size={13} />}
                    {t('settings.about.copyDiag')}
                </button>
                <button
                    type="button"
                    className="zenith-settings__inline-btn"
                    onClick={onOpenDebug}
                >
                    <Bug size={13} />
                    {t('settings.about.debug')}
                </button>
            </div>
        </div>
    );
};
