import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { TEST_VERSION } from '../../core/testBuild';
import { checkUpdateStatus, type ManualUpdateStatus } from '../../core/updateCheck';
import { openFeedbackModal } from '../../core/feedback/FeedbackModal';
import {
    collectFeedbackDiagnostics,
    formatDiagnosticsLine,
} from '../../core/feedback/feedbackService';
import { DynamicIcon } from '../../components/shared/DynamicIcon';
import { TestVaultReset } from './TestVaultReset';
import { LOGO_PATHS, LOGO_TILE } from '../../core/brandPixels';
import { ICON_BALL, ICON_FACET, ICON_STONE } from '../../core/brandIcon';

import { ICON } from '../../components/shared/iconSize';
/** Zenith's mark as the ribbon shows it — the shapes of `core/brandIcon.ts`. */
export const ZenithMark: React.FC<{ size?: number; className?: string }> = ({
    size = 20,
    className,
}) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        stroke="none"
        className={className}
        aria-hidden="true"
    >
        <circle cx={ICON_BALL.cx} cy={ICON_BALL.cy} r={ICON_BALL.r} />
        <path fillOpacity={0.5} d={ICON_STONE} />
        <path d={ICON_FACET} />
    </svg>
);

/**
 * Zenith's logo in pixels, lit like the author's avatar — the same picture as
 * `docs/images/logo.svg`, its cells kept in core/brandPixels.ts.
 */
const ZenithLogoTile: React.FC = () => (
    <svg viewBox="0 0 32 32" width="56" height="56" shapeRendering="crispEdges" aria-hidden="true">
        <rect width="32" height="32" fill={LOGO_TILE} />
        {LOGO_PATHS.map(([fill, d]) => (
            <path key={fill} fill={fill} d={d} />
        ))}
    </svg>
);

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
                    <RefreshCw size={ICON.xs} className="zenith-about__spin" />
                    {t('settings.about.checkingUpdates')}
                </span>
            );
        }
        if (updateState?.kind === 'available') {
            return (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--cta"
                    onClick={() =>
                        window.open(`obsidian://show-plugin?id=${encodeURIComponent(m.id)}`)
                    }
                >
                    <ArrowUpRight size={ICON.sm} />
                    {t('update.available', { version: updateState.version })}
                </button>
            );
        }
        if (updateState?.kind === 'up-to-date') {
            return (
                <span className="zenith-about__status-pill is-ok">
                    <Check size={ICON.xs} />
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
                    className="zenith-btn zenith-btn--outline"
                    onClick={() => void handleCheckUpdates()}
                >
                    <RefreshCw size={ICON.xs} />
                    {t('settings.about.updateUnreachable')}
                </button>
            );
        }
        return (
            <button
                type="button"
                className="zenith-btn zenith-btn--outline"
                onClick={() => void handleCheckUpdates()}
            >
                <RefreshCw size={ICON.xs} />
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
                            <span>
                                {t('settings.about.byAuthor', { author: m.author || 'Saifun' })}
                            </span>
                            <span className="zenith-about__dot" aria-hidden="true">
                                ·
                            </span>
                            <a
                                href={AUTHOR_SITE_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="zenith-about__author-link"
                            >
                                {AUTHOR_SITE_HOST}
                                <ArrowUpRight size={ICON.xs} />
                            </a>
                        </div>
                    </div>
                    <div className="zenith-about__hero-action">{renderUpdateControl()}</div>
                </div>

                <p className="zenith-about__desc">{t('settings.about.tagline')}</p>

                <div className="zenith-about__trust">
                    <ShieldCheck size={ICON.md} className="zenith-about__trust-icon" />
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
                        <Globe size={ICON.lg} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.website')}
                        </span>
                        <span className="zenith-about__link-desc">
                            {AUTHOR_SITE_HOST} — {t('settings.about.website.desc')}
                        </span>
                    </div>
                    <ArrowUpRight size={ICON.md} className="zenith-about__link-trail" />
                </a>

                <button
                    type="button"
                    className="zenith-about__link-card is-accent"
                    onClick={() => openFeedbackModal(plugin)}
                >
                    <div className="zenith-about__link-icon">
                        <MessageSquarePlus size={ICON.lg} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.feedback')}
                        </span>
                        <span className="zenith-about__link-desc">
                            {t('settings.about.feedback.desc')}
                        </span>
                    </div>
                    <ChevronRight size={ICON.md} className="zenith-about__link-trail" />
                </button>

                <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="zenith-about__link-card"
                >
                    <div className="zenith-about__link-icon">
                        <Code2 size={ICON.lg} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.source')}
                        </span>
                        <span className="zenith-about__link-desc">{GITHUB_REPO}</span>
                    </div>
                    <ArrowUpRight size={ICON.md} className="zenith-about__link-trail" />
                </a>

                <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="zenith-about__link-card"
                >
                    <div className="zenith-about__link-icon">
                        <LifeBuoy size={ICON.lg} />
                    </div>
                    <div className="zenith-about__link-body">
                        <span className="zenith-about__link-title">
                            {t('settings.about.issues')}
                        </span>
                        <span className="zenith-about__link-desc">
                            {t('settings.about.issues.desc')}
                        </span>
                    </div>
                    <ArrowUpRight size={ICON.md} className="zenith-about__link-trail" />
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
                        className="zenith-btn zenith-btn--ghost zenith-btn--flush"
                        onClick={onOpenModules}
                    >
                        <span>
                            {t('settings.about.modulesCount', {
                                active: activeCount,
                                total: availableModules.length,
                            })}
                        </span>
                        <ChevronRight size={ICON.sm} />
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
                                    size={ICON.sm}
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
                            <ArrowUpRight size={ICON.xs} />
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
                    className="zenith-btn zenith-btn--outline"
                    onClick={() => void handleCopyDiagnostics()}
                >
                    {copiedDiag ? <Check size={ICON.sm} /> : <Copy size={ICON.sm} />}
                    {t('settings.about.copyDiag')}
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline"
                    onClick={onOpenDebug}
                >
                    <Bug size={ICON.sm} />
                    {t('settings.about.debug')}
                </button>
                {TEST_VERSION ? <TestVaultReset /> : null}
            </div>
        </div>
    );
};
