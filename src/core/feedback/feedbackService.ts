import { apiVersion, Platform, requestUrl, type RequestUrlParam, type RequestUrlResponse } from 'obsidian';
import type ZenithPlugin from '../../main';
import { useZenithStore } from '../../store';
import { resolveLocale } from '../i18n';
import { FEEDBACK_ENDPOINT, GITHUB_NEW_ISSUE_URL } from '../links';

/**
 * Collecting structured user feedback and sending it to `saifun.space` when the
 * user presses Send.
 *
 * Nothing runs in the background and nothing leaves the device unasked. When
 * the optional technical summary is ticked, only version numbers, platform, UI
 * locale and active module IDs are attached — never vault names, folder paths
 * or note contents.
 */

export type FeedbackCategory = 'general' | 'praise' | 'idea' | 'bug';

export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = [
    'general',
    'praise',
    'idea',
    'bug',
];

export const MAX_FEEDBACK_MESSAGE = 4000;
export const MAX_FEEDBACK_CONTACT = 200;

export interface FeedbackDiagnostics {
    zenithVersion: string;
    obsidianVersion: string;
    platform: 'desktop' | 'mobile';
    locale: string;
    activeModules: string[];
}

export interface FeedbackDraft {
    /** 1–5 whole stars, or 0 when left unrated. */
    rating: number;
    category: FeedbackCategory;
    message: string;
    contact: string;
    includeDiagnostics: boolean;
}

export interface FeedbackPayload {
    schemaVersion: 1;
    sentAt: string;
    rating: number;
    category: FeedbackCategory;
    message: string;
    contact?: string;
    diagnostics?: FeedbackDiagnostics;
}

export type FeedbackSendResult =
    | { ok: true }
    | { ok: false; reason: 'offline' | 'server'; status?: number };

export type FeedbackRequester = (
    request: RequestUrlParam
) => Promise<Pick<RequestUrlResponse, 'status'>>;

/** Gather the non-personal environment snapshot shown under the checkbox. */
export function collectFeedbackDiagnostics(plugin: ZenithPlugin): FeedbackDiagnostics {
    const { settings } = useZenithStore.getState();
    return {
        zenithVersion: plugin.manifest.version,
        obsidianVersion: apiVersion,
        platform: Platform.isMobile ? 'mobile' : 'desktop',
        locale: resolveLocale(settings.language),
        activeModules: [...settings.activeModuleIds],
    };
}

/** Single-line summary shown in the UI and copied by "Copy diagnostics". */
export function formatDiagnosticsLine(d: FeedbackDiagnostics): string {
    const mods = d.activeModules.length > 0 ? d.activeModules.join(', ') : 'none';
    return `Zenith ${d.zenithVersion} · Obsidian ${d.obsidianVersion} · ${d.platform} · ${d.locale} · modules: ${mods}`;
}

function clampRating(rating: number): number {
    if (!Number.isFinite(rating)) return 0;
    const rounded = Math.round(rating);
    return Math.min(5, Math.max(0, rounded));
}

/**
 * Turn form state into a validated payload, or `null` when the message is blank.
 */
export function buildFeedbackPayload(
    draft: FeedbackDraft,
    diagnostics: FeedbackDiagnostics,
    now: Date = new Date()
): FeedbackPayload | null {
    const message = draft.message.trim().slice(0, MAX_FEEDBACK_MESSAGE);
    if (!message) return null;

    const category: FeedbackCategory = FEEDBACK_CATEGORIES.includes(draft.category)
        ? draft.category
        : 'general';
    const contact = draft.contact.trim().slice(0, MAX_FEEDBACK_CONTACT);

    const payload: FeedbackPayload = {
        schemaVersion: 1,
        sentAt: now.toISOString(),
        rating: clampRating(draft.rating),
        category,
        message,
    };
    if (contact) payload.contact = contact;
    if (draft.includeDiagnostics) {
        payload.diagnostics = {
            ...diagnostics,
            activeModules: [...diagnostics.activeModules],
        };
    }
    return payload;
}

/** Plain Markdown copy of the submission, for clipboard or GitHub fallback. */
export function formatFeedbackMarkdown(payload: FeedbackPayload): string {
    const lines: string[] = [];
    const stars =
        payload.rating > 0
            ? `${'★'.repeat(payload.rating)}${'☆'.repeat(5 - payload.rating)} (${payload.rating}/5)`
            : '—';
    lines.push(`**Category:** ${payload.category}`);
    lines.push(`**Rating:** ${stars}`);
    if (payload.contact) lines.push(`**Contact:** ${payload.contact}`);
    lines.push('', payload.message);
    if (payload.diagnostics) {
        lines.push('', '---', formatDiagnosticsLine(payload.diagnostics));
    }
    return lines.join('\n');
}

/** Pre-filled GitHub issue link so a submission is never stranded offline. */
export function buildFeedbackIssueUrl(payload: FeedbackPayload): string {
    const prefix =
        payload.category === 'bug'
            ? '[Bug]'
            : payload.category === 'idea'
              ? '[Idea]'
              : '[Feedback]';
    const firstLine = payload.message.split(/\r?\n/)[0]?.trim().slice(0, 64) || 'Zenith feedback';
    const title = `${prefix} ${firstLine}`;
    const body = formatFeedbackMarkdown(payload);
    return `${GITHUB_NEW_ISSUE_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

/** POST the payload to `saifun.space/api/feedback`. */
export async function submitFeedback(
    payload: FeedbackPayload,
    send: FeedbackRequester = requestUrl
): Promise<FeedbackSendResult> {
    try {
        const res = await send({
            url: FEEDBACK_ENDPOINT,
            method: 'POST',
            contentType: 'application/json',
            headers: { Accept: 'application/json' },
            body: JSON.stringify(payload),
            throw: false,
        });
        if (res.status >= 200 && res.status < 300) return { ok: true };
        return { ok: false, reason: 'server', status: res.status };
    } catch {
        return { ok: false, reason: 'offline' };
    }
}
