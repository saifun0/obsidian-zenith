import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
    AUTHOR_SITE_URL,
    FEEDBACK_ENDPOINT,
    GITHUB_NEW_ISSUE_URL,
} from '../src/core/links';
import {
    completeFeedbackPrompt,
    DEFAULT_FEEDBACK_PROMPT,
    evaluateFeedbackPrompt,
    FEEDBACK_INITIAL_DELAY_MS,
    FEEDBACK_SNOOZE_MS,
    normalizeFeedbackPrompt,
    snoozeFeedbackPrompt,
} from '../src/core/feedback/feedbackState';
import {
    buildFeedbackIssueUrl,
    buildFeedbackPayload,
    formatDiagnosticsLine,
    formatFeedbackMarkdown,
    MAX_FEEDBACK_CONTACT,
    MAX_FEEDBACK_MESSAGE,
    submitFeedback,
    type FeedbackDiagnostics,
} from '../src/core/feedback/feedbackService';

const SAMPLE_DIAG: FeedbackDiagnostics = {
    zenithVersion: '0.6.2',
    obsidianVersion: '1.15.1',
    platform: 'desktop',
    locale: 'ru',
    activeModules: ['dashboard', 'tasks', 'journal'],
};

describe('links & manifest', () => {
    it('points author links and feedback endpoint to saifun.space', () => {
        expect(AUTHOR_SITE_URL).toBe('https://saifun.space/');
        expect(FEEDBACK_ENDPOINT).toBe('https://saifun.space/api/feedback');
        const manifest = JSON.parse(
            readFileSync(join(__dirname, '..', 'manifest.json'), 'utf8')
        ) as { authorUrl?: string };
        expect(manifest.authorUrl).toBe('https://saifun.space');
    });
});

describe('feedback prompt timing & state', () => {
    it('normalizes untrusted JSON safely', () => {
        expect(normalizeFeedbackPrompt(null)).toEqual(DEFAULT_FEEDBACK_PROMPT);
        expect(normalizeFeedbackPrompt('bad')).toEqual(DEFAULT_FEEDBACK_PROMPT);
        expect(
            normalizeFeedbackPrompt({ firstSeenAt: -50, snoozedUntil: NaN, done: 'yes' })
        ).toEqual({
            firstSeenAt: 0,
            snoozedUntil: 0,
            done: false,
        });
        expect(
            normalizeFeedbackPrompt({ firstSeenAt: 1000.9, snoozedUntil: 5000, done: true })
        ).toEqual({
            firstSeenAt: 1000,
            snoozedUntil: 5000,
            done: true,
        });
    });

    it('stays silent while switched off or before onboarding finishes', () => {
        const now = 1_700_000_000_000;
        expect(evaluateFeedbackPrompt(DEFAULT_FEEDBACK_PROMPT, now, false, true)).toEqual({
            kind: 'none',
        });
        expect(evaluateFeedbackPrompt(DEFAULT_FEEDBACK_PROMPT, now, true, false)).toEqual({
            kind: 'none',
        });
    });

    it('seeds firstSeenAt on day one, waits 5 days, respects snooze, and stops when done', () => {
        const t0 = 1_700_000_000_000;
        const seeded = evaluateFeedbackPrompt(DEFAULT_FEEDBACK_PROMPT, t0, true, true);
        expect(seeded).toEqual({
            kind: 'seed',
            next: { firstSeenAt: t0, snoozedUntil: 0, done: false },
        });
        if (seeded.kind !== 'seed') return;

        // 4 days later: still silent
        expect(
            evaluateFeedbackPrompt(seeded.next, t0 + FEEDBACK_INITIAL_DELAY_MS - 1, true, true)
        ).toEqual({ kind: 'none' });

        // 5 days later: time to ask
        const tAsk = t0 + FEEDBACK_INITIAL_DELAY_MS;
        expect(evaluateFeedbackPrompt(seeded.next, tAsk, true, true)).toEqual({ kind: 'ask' });

        // User clicks "Later" → snoozed for 14 days
        const snoozed = snoozeFeedbackPrompt(seeded.next, tAsk);
        expect(evaluateFeedbackPrompt(snoozed, tAsk + FEEDBACK_SNOOZE_MS - 1, true, true)).toEqual(
            { kind: 'none' }
        );
        expect(evaluateFeedbackPrompt(snoozed, tAsk + FEEDBACK_SNOOZE_MS, true, true)).toEqual({
            kind: 'ask',
        });

        // Once completed or dismissed, never asks again
        const done = completeFeedbackPrompt(snoozed);
        expect(
            evaluateFeedbackPrompt(done, tAsk + FEEDBACK_SNOOZE_MS * 10, true, true)
        ).toEqual({ kind: 'none' });
    });
});

describe('feedback payload & submission', () => {
    it('rejects empty messages and builds clean payloads with or without diagnostics', () => {
        expect(
            buildFeedbackPayload(
                {
                    rating: 5,
                    category: 'general',
                    message: '   ',
                    contact: '',
                    includeDiagnostics: true,
                },
                SAMPLE_DIAG
            )
        ).toBeNull();

        const now = new Date('2026-12-01T10:00:00.000Z');
        const withDiag = buildFeedbackPayload(
            {
                rating: 8,
                category: 'idea',
                message: '  Add compact weekly card  ',
                contact: '  @saifun  ',
                includeDiagnostics: true,
            },
            SAMPLE_DIAG,
            now
        );
        expect(withDiag).toEqual({
            schemaVersion: 1,
            sentAt: '2026-12-01T10:00:00.000Z',
            rating: 5,
            category: 'idea',
            message: 'Add compact weekly card',
            contact: '@saifun',
            diagnostics: SAMPLE_DIAG,
        });

        const withoutDiag = buildFeedbackPayload(
            {
                rating: 0,
                category: 'praise',
                message: 'x'.repeat(MAX_FEEDBACK_MESSAGE + 100),
                contact: 'c'.repeat(MAX_FEEDBACK_CONTACT + 50),
                includeDiagnostics: false,
            },
            SAMPLE_DIAG,
            now
        );
        expect(withoutDiag?.diagnostics).toBeUndefined();
        expect(withoutDiag?.message).toHaveLength(MAX_FEEDBACK_MESSAGE);
        expect(withoutDiag?.contact).toHaveLength(MAX_FEEDBACK_CONTACT);
    });

    it('formats diagnostics, markdown, and fallback GitHub Issue URL', () => {
        expect(formatDiagnosticsLine(SAMPLE_DIAG)).toBe(
            'Zenith 0.6.2 · Obsidian 1.15.1 · desktop · ru · modules: dashboard, tasks, journal'
        );

        const payload = buildFeedbackPayload(
            {
                rating: 4,
                category: 'bug',
                message: 'Calendar header overlaps on split pane',
                contact: '',
                includeDiagnostics: true,
            },
            SAMPLE_DIAG,
            new Date('2026-12-01T10:00:00.000Z')
        )!;

        const md = formatFeedbackMarkdown(payload);
        expect(md).toContain('★★★★☆ (4/5)');
        expect(md).toContain('Calendar header overlaps on split pane');
        expect(md).toContain('Zenith 0.6.2');

        const url = buildFeedbackIssueUrl(payload);
        expect(url.startsWith(`${GITHUB_NEW_ISSUE_URL}?title=`)).toBe(true);
        expect(decodeURIComponent(url)).toContain('[Bug] Calendar header overlaps on split pane');
    });

    it('posts JSON to saifun.space/api/feedback and reports server/offline failures', async () => {
        const payload = buildFeedbackPayload(
            {
                rating: 5,
                category: 'praise',
                message: 'Works great!',
                contact: '',
                includeDiagnostics: false,
            },
            SAMPLE_DIAG
        )!;

        const okSend = vi.fn().mockResolvedValue({ status: 200 });
        expect(await submitFeedback(payload, okSend)).toEqual({ ok: true });
        expect(okSend).toHaveBeenCalledWith(
            expect.objectContaining({
                url: FEEDBACK_ENDPOINT,
                method: 'POST',
                contentType: 'application/json',
                throw: false,
            })
        );

        const badServer = vi.fn().mockResolvedValue({ status: 502 });
        expect(await submitFeedback(payload, badServer)).toEqual({
            ok: false,
            reason: 'server',
            status: 502,
        });

        const offline = vi.fn().mockRejectedValue(new Error('ENOTFOUND'));
        expect(await submitFeedback(payload, offline)).toEqual({
            ok: false,
            reason: 'offline',
        });
    });
});
