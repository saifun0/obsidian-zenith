import { describe, it, expect } from 'vitest';
import {
    DEFAULT_TEXT_SETTINGS,
    NOTE_LIMIT,
    normalizeTextSettings,
    noteBody,
    noteName,
    textState,
} from '../src/modules/utilities/textSource';
import {
    linkLabel,
    linkPath,
    linksShown,
    normalizeLinksSettings,
    parseLink,
    screenTarget,
} from '../src/modules/utilities/links';
import {
    DEFAULT_TIMER_SETTINGS,
    TIMER_DONE_MS,
    TIMER_MAX_MINUTES,
    clampMinutes,
    formatClock,
    normalizeTimerSettings,
    timerEvents,
    timerSignature,
    timerState,
} from '../src/modules/utilities/timer';

/**
 * The utility cards, as data.
 *
 * Each card's decisions live in a file with no Obsidian in it, and each is
 * fed something a user typed or something read back from `data.json`. These
 * are the cases that are awkward to see on a board: a half-filled setting, an
 * address that must not be opened, a note with frontmatter, a timer that ran
 * out while nobody was looking.
 */

// ── Text ─────────────────────────────────────────────

describe('text card — what it shows', () => {
    it('is empty until something is typed', () => {
        expect(textState(DEFAULT_TEXT_SETTINGS)).toEqual({ kind: 'empty' });
        expect(textState({ ...DEFAULT_TEXT_SETTINGS, text: '  \n ' })).toEqual({ kind: 'empty' });
    });

    it('shows the words as typed, not trimmed', () => {
        const state = textState({ ...DEFAULT_TEXT_SETTINGS, text: '- one\n- two\n' });
        expect(state).toEqual({ kind: 'own', markdown: '- one\n- two\n' });
    });

    it('is empty for a note source with no note chosen, whatever was typed before', () => {
        const state = textState({ ...DEFAULT_TEXT_SETTINGS, textSource: 'note', text: 'kept' });
        expect(state).toEqual({ kind: 'empty' });
    });

    it('names the note to read', () => {
        const state = textState({
            ...DEFAULT_TEXT_SETTINGS,
            textSource: 'note',
            textPath: ' Goals/2026.md ',
        });
        expect(state).toEqual({ kind: 'note', path: 'Goals/2026.md' });
    });
});

describe('text card — settings read back from data.json', () => {
    it('gives the defaults for a card nobody has set up', () => {
        expect(normalizeTextSettings(undefined)).toEqual(DEFAULT_TEXT_SETTINGS);
    });

    it('falls back field by field rather than throwing', () => {
        expect(
            normalizeTextSettings({
                textSource: 'web',
                text: 7,
                textSize: 'huge',
                textAlign: 'center',
            })
        ).toEqual({ ...DEFAULT_TEXT_SETTINGS, textAlign: 'center' });
    });
});

describe('text card — a note’s text', () => {
    it('drops the frontmatter', () => {
        expect(noteBody('---\ntags: [a]\n---\n# Goals\n\nRun.')).toBe('# Goals\n\nRun.');
    });

    it('drops empty frontmatter and Windows line endings', () => {
        expect(noteBody('---\n---\nBody')).toBe('Body');
        expect(noteBody('---\r\nkey: v\r\n---\r\nBody\r\n')).toBe('Body');
    });

    it('leaves a rule in the middle of a note alone', () => {
        expect(noteBody('Above\n\n---\n\nBelow')).toBe('Above\n\n---\n\nBelow');
    });

    it('does not take a note that merely starts with a rule for frontmatter', () => {
        expect(noteBody('---\nNo closing line here')).toBe('---\nNo closing line here');
    });

    it('cuts a long note at a line and says there is more', () => {
        const line = 'word '.repeat(20).trim();
        const long = Array.from({ length: 400 }, () => line).join('\n');
        const body = noteBody(long);
        expect(body.length).toBeLessThanOrEqual(NOTE_LIMIT + 4);
        expect(body.endsWith('\n\n…')).toBe(true);
        // Whole lines only: nothing is cut mid-word.
        expect(
            body
                .slice(0, -3)
                .split('\n')
                .every((l) => l === line)
        ).toBe(true);
    });

    it('names a note by its file', () => {
        expect(noteName('Goals/2026.md')).toBe('2026');
        expect(noteName('Inbox')).toBe('Inbox');
    });
});

// ── Links ────────────────────────────────────────────

describe('links card — reading what was typed', () => {
    it('skips a row still being typed', () => {
        expect(parseLink('   ')).toEqual({ kind: 'empty' });
        expect(parseLink('[[ ]]')).toEqual({ kind: 'empty' });
    });

    it('takes web, mail and Obsidian addresses', () => {
        expect(parseLink('https://example.com/a?b=1')).toEqual({
            kind: 'url',
            href: 'https://example.com/a?b=1',
        });
        expect(parseLink('mailto:me@example.com').kind).toBe('url');
        expect(parseLink('obsidian://open?vault=x').kind).toBe('url');
    });

    it('refuses every other scheme rather than opening it', () => {
        expect(parseLink('javascript:alert(1)')).toEqual({ kind: 'refused' });
        expect(parseLink('file:///etc/passwd')).toEqual({ kind: 'refused' });
        expect(parseLink('data:text/html,<b>x</b>')).toEqual({ kind: 'refused' });
    });

    it('reads a path, a bare name and a wikilink as a note', () => {
        expect(parseLink('Projects/Zenith.md')).toEqual({
            kind: 'vault',
            linktext: 'Projects/Zenith.md',
        });
        expect(parseLink('Zenith')).toEqual({ kind: 'vault', linktext: 'Zenith' });
        expect(parseLink('[[Zenith#Roadmap|the plan]]')).toEqual({
            kind: 'vault',
            linktext: 'Zenith#Roadmap',
        });
    });

    it('does not mistake a heading with a colon for a scheme', () => {
        expect(parseLink('Notes#Time: now').kind).toBe('vault');
    });

    it('asks the vault for the note, not for the heading', () => {
        expect(linkPath('Zenith#Roadmap')).toBe('Zenith');
        expect(linkPath('Projects/Zenith.md')).toBe('Projects/Zenith.md');
    });
});

describe('links card — what a row is called', () => {
    it('uses the name the user gave', () => {
        expect(linkLabel({ target: 'https://example.com', label: ' Mail ' })).toBe('Mail');
    });

    it('names a note by its file, with the heading after it', () => {
        expect(linkLabel({ target: 'Projects/Zenith.md', label: '' })).toBe('Zenith');
        expect(linkLabel({ target: '[[Zenith#Roadmap]]', label: '' })).toBe('Zenith › Roadmap');
    });

    it('names an address by its host', () => {
        expect(linkLabel({ target: 'https://www.example.com/docs/page', label: '' })).toBe(
            'example.com'
        );
        expect(linkLabel({ target: 'mailto:me@example.com?subject=Hi', label: '' })).toBe(
            'me@example.com'
        );
    });

    it('shows a refused address as typed', () => {
        expect(linkLabel({ target: ' javascript:alert(1) ', label: '' })).toBe(
            'javascript:alert(1)'
        );
    });
});

describe('links card — settings read back from data.json', () => {
    it('drops what is not a row and keeps the rest in order', () => {
        const raw = {
            links: [
                { target: 'A', label: 'a' },
                null,
                'B',
                { label: 'no target' },
                { target: 'C', label: 5 },
            ],
        };
        expect(normalizeLinksSettings(raw).links).toEqual([
            { target: 'A', label: 'a' },
            { target: 'C', label: '' },
        ]);
    });

    it('is a card never set up for anything that is not a list', () => {
        expect(normalizeLinksSettings(undefined).links).toBeNull();
        expect(normalizeLinksSettings({ links: 'A, B' }).links).toBeNull();
    });

    it('keeps a list emptied on purpose empty', () => {
        expect(normalizeLinksSettings({ links: [] }).links).toEqual([]);
    });
});

describe('links card — the screens it took over from the launcher', () => {
    it('reads a screen by the id of its nav action', () => {
        expect(parseLink(screenTarget('tasks.view'))).toEqual({ kind: 'screen', id: 'tasks.view' });
        expect(parseLink(' Zenith:journal.today ')).toEqual({
            kind: 'screen',
            id: 'journal.today',
        });
        expect(parseLink('zenith:')).toEqual({ kind: 'empty' });
    });

    it('shows the screens it is given on a card never set up, in their order', () => {
        expect(linksShown(null, ['dashboard.view', 'tasks.view'])).toEqual([
            { target: 'zenith:dashboard.view', label: '' },
            { target: 'zenith:tasks.view', label: '' },
        ]);
    });

    it('shows its own rows once set up, an empty list included', () => {
        const own = [{ target: 'Inbox.md', label: '' }];
        expect(linksShown(own, ['tasks.view'])).toBe(own);
        expect(linksShown([], ['tasks.view'])).toEqual([]);
    });
});

// ── Timer ────────────────────────────────────────────

describe('timer — where it stands', () => {
    const NOW = 1_800_000_000_000;

    it('is idle until started', () => {
        expect(timerState(DEFAULT_TIMER_SETTINGS, NOW)).toEqual({ kind: 'idle' });
    });

    it('counts whole seconds, and never shows zero while running', () => {
        const running = { timerMinutes: 5, timerEndsAt: NOW + 5 * 60_000 };
        expect(timerState(running, NOW)).toEqual({ kind: 'running', left: 300 });
        expect(timerState(running, NOW + 299_400)).toEqual({ kind: 'running', left: 1 });
    });

    it('says the time is up, and stops saying so after a while', () => {
        const ended = { timerMinutes: 5, timerEndsAt: NOW };
        expect(timerState(ended, NOW)).toEqual({ kind: 'done' });
        expect(timerState(ended, NOW + TIMER_DONE_MS - 1)).toEqual({ kind: 'done' });
        expect(timerState(ended, NOW + TIMER_DONE_MS)).toEqual({ kind: 'idle' });
    });

    it('draws minutes and seconds, and hours once there are any', () => {
        expect(formatClock(1500)).toBe('25:00');
        expect(formatClock(59)).toBe('0:59');
        expect(formatClock(3723)).toBe('1:02:03');
        expect(formatClock(-4)).toBe('0:00');
    });
});

describe('timer — settings read back from data.json', () => {
    it('keeps the length inside what the card can count', () => {
        expect(clampMinutes(0)).toBe(1);
        expect(clampMinutes('90')).toBe(90);
        expect(clampMinutes(1e9)).toBe(TIMER_MAX_MINUTES);
        expect(clampMinutes('abc')).toBe(DEFAULT_TIMER_SETTINGS.timerMinutes);
    });

    it('treats anything that is not a moment as not running', () => {
        expect(normalizeTimerSettings({ timerEndsAt: 'soon' }).timerEndsAt).toBe(0);
        expect(normalizeTimerSettings({ timerEndsAt: -5 }).timerEndsAt).toBe(0);
        expect(normalizeTimerSettings(undefined)).toEqual(DEFAULT_TIMER_SETTINGS);
    });
});

describe('timer — what the scheduler is told', () => {
    const config = {
        'picture.timer': { timerMinutes: 5, timerEndsAt: 1000 },
        'picture.timer#2': { timerMinutes: 25, timerEndsAt: 5000 },
        'picture.timer#3': { timerMinutes: 15, timerEndsAt: 0 },
        // Another widget's bucket that happens to hold the same key.
        'picture.text': { timerEndsAt: 1000 },
    };

    it('finds every running timer due in the window, and nothing else', () => {
        expect(timerEvents(config, 0, 2000)).toEqual([
            { key: 'timer:picture.timer:1000', at: 1000, instanceId: 'picture.timer', minutes: 5 },
        ]);
        expect(timerEvents(config, 0, 10_000).map((e) => e.instanceId)).toEqual([
            'picture.timer',
            'picture.timer#2',
        ]);
    });

    it('takes the start of the window and leaves its end', () => {
        expect(timerEvents(config, 1000, 5000).map((e) => e.at)).toEqual([1000]);
    });

    it('gives a restarted timer a new key, so it is told again', () => {
        const again = { 'picture.timer': { timerMinutes: 5, timerEndsAt: 9000 } };
        expect(timerEvents(again, 0, 10_000)[0].key).not.toBe(timerEvents(config, 0, 2000)[0].key);
    });

    it('changes its signature when a timer starts or stops, and not otherwise', () => {
        const before = timerSignature(config);
        expect(timerSignature({ ...config, 'picture.text': { text: 'edited' } })).toBe(before);
        expect(
            timerSignature({ ...config, 'picture.timer#3': { timerMinutes: 15, timerEndsAt: 7 } })
        ).not.toBe(before);
    });
});
