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

/** Safe URL length budget for pre-filled GitHub Issue links across browsers and OS shells. */
export const MAX_ISSUE_URL_LENGTH = 3800;

/** Bound network wait so an unresponsive endpoint falls back instead of hanging the dialog. */
export const FEEDBACK_TIMEOUT_MS = 12_000;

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

export interface FeedbackIssueLink {
    url: string;
    /** True when the body was shortened to stay within safe URL limits. */
    truncated: boolean;
}

export type FeedbackSendResult =
    | { ok: true }
    | { ok: false; reason: 'offline' | 'server' | 'timeout'; status?: number };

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

/** Slice a string up to `maxLen` UTF-16 code units without splitting a surrogate pair. */
function safeSlice(text: string, maxLen: number): string {
    if (maxLen <= 0) return '';
    if (text.length <= maxLen) return text;
    let end = maxLen;
    const last = text.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    return text.slice(0, end);
}

/**
 * Turn form state into a validated payload, or `null` when the message is blank.
 */
export function buildFeedbackPayload(
    draft: FeedbackDraft,
    diagnostics: FeedbackDiagnostics,
    now: Date = new Date()
): FeedbackPayload | null {
    const message = safeSlice(draft.message.trim(), MAX_FEEDBACK_MESSAGE).trim();
    if (!message) return null;

    const category: FeedbackCategory = FEEDBACK_CATEGORIES.includes(draft.category)
        ? draft.category
        : 'general';
    const contact = safeSlice(draft.contact.trim(), MAX_FEEDBACK_CONTACT).trim();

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

const ISSUE_TRUNCATED_SUFFIX = '\n\n… (truncated to fit URL — full text copied to clipboard)';

/** Pre-filled GitHub issue link, bounded so long UTF-8 messages never hit HTTP 414. */
export function buildFeedbackIssueLink(
    payload: FeedbackPayload,
    maxUrlLength = MAX_ISSUE_URL_LENGTH
): FeedbackIssueLink {
    const prefix =
        payload.category === 'bug'
            ? '[Bug]'
            : payload.category === 'idea'
              ? '[Idea]'
              : '[Feedback]';
    const firstLine =
        safeSlice(payload.message.split(/\r?\n/)[0]?.trim() ?? '', 64) || 'Zenith feedback';
    const title = `${prefix} ${firstLine}`;
    const base = `${GITHUB_NEW_ISSUE_URL}?title=${encodeURIComponent(title)}&body=`;
    // An issue is public. The contact was given for a reply to a private
    // message, not to be published beside it, so it never goes into one.
    const body = formatFeedbackMarkdown({ ...payload, contact: undefined });
    const fullUrl = `${base}${encodeURIComponent(body)}`;
    if (fullUrl.length <= maxUrlLength) {
        return { url: fullUrl, truncated: false };
    }

    const encodedSuffix = encodeURIComponent(ISSUE_TRUNCATED_SUFFIX);
    const budget = Math.max(0, maxUrlLength - base.length - encodedSuffix.length);
    let lo = 0;
    let hi = body.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const candidate = safeSlice(body, mid);
        if (encodeURIComponent(candidate).length <= budget) {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    const trimmed = safeSlice(body, lo).trimEnd();
    return {
        url: `${base}${encodeURIComponent(trimmed)}${encodedSuffix}`,
        truncated: true,
    };
}

/** Pre-filled GitHub issue link so a submission is never stranded offline. */
export function buildFeedbackIssueUrl(payload: FeedbackPayload): string {
    return buildFeedbackIssueLink(payload).url;
}

class FeedbackTimeoutError extends Error {
    constructor() {
        super('Feedback request timed out');
    }
}

/** POST the payload to `saifun.space/api/feedback`. */
export async function submitFeedback(
    payload: FeedbackPayload,
    send: FeedbackRequester = requestUrl,
    timeoutMs = FEEDBACK_TIMEOUT_MS
): Promise<FeedbackSendResult> {
    let timer: number | undefined;
    try {
        const reqPromise = send({
            url: FEEDBACK_ENDPOINT,
            method: 'POST',
            contentType: 'application/json',
            headers: { Accept: 'application/json' },
            body: JSON.stringify(payload),
            throw: false,
        });
        // Absorb a late rejection if the timeout wins the race.
        void reqPromise.catch(() => undefined);

        const res =
            timeoutMs > 0
                ? await Promise.race([
                      reqPromise,
                      new Promise<never>((_, reject) => {
                          timer = window.setTimeout(
                              () => reject(new FeedbackTimeoutError()),
                              timeoutMs
                          );
                      }),
                  ])
                : await reqPromise;

        if (res.status >= 200 && res.status < 300) return { ok: true };
        return { ok: false, reason: 'server', status: res.status };
    } catch (err) {
        if (err instanceof FeedbackTimeoutError) {
            return { ok: false, reason: 'timeout' };
        }
        return { ok: false, reason: 'offline' };
    } finally {
        if (timer !== undefined) window.clearTimeout(timer);
    }
}
