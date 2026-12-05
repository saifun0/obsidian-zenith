/**
 * Regression tests for the defects found in the v0.6.1 QA audit.
 *
 * Each case is the audit's reproduction, turned round: it asserts the correct
 * behaviour, so the bug cannot come back unnoticed. Ids (CRIT-1, CORE-2, …)
 * are the audit report's.
 */
import { describe, expect, it } from 'vitest';
import { sanitizeIconSvg } from '../src/core/icons/iconSvg';

describe('icon SVG sanitizer (CRIT-1, CORE-1)', () => {
    it('steps over a stray "/" in a tag instead of looping for ever', () => {
        const out = sanitizeIconSvg('<svg / ><path / d="M0 0"/></svg>');
        expect(out.ok).toBe(true);
        if (out.ok) expect(out.svg).toContain('<path d="M0 0"/>');
    });

    it('refuses a url() spelled with a CSS escape, and image-set()', () => {
        const escaped = sanitizeIconSvg(
            '<svg viewBox="0 0 24 24"><path d="M0 0" style="background: \\75rl(https://evil.example/ping)"/></svg>'
        );
        expect(escaped.ok && escaped.svg).not.toContain('evil.example');
        const set = sanitizeIconSvg(
            '<svg><path d="M0 0" fill="image-set(\'https://evil.example/a.png\' 1x)"/></svg>'
        );
        expect(set.ok && set.svg).not.toContain('evil.example');
    });

    it('keeps the markup balanced around a nested <svg>', () => {
        const out = sanitizeIconSvg('<svg viewBox="0 0 24 24"><g><svg><path d="M0 0"/></svg></g></svg>');
        expect(out.ok).toBe(true);
        if (out.ok) expect(out.svg).toBe('<svg viewBox="0 0 24 24"><g><path d="M0 0"/></g></svg>');
    });

    it('declares no namespace but SVG and XLink', () => {
        const out = sanitizeIconSvg(
            '<svg xmlns="http://www.w3.org/2000/svg"><g xmlns="http://www.w3.org/1999/xhtml"><path d="M0 0"/></g></svg>'
        );
        expect(out.ok && out.svg).not.toContain('xhtml');
    });
});

import { uniquePresetName } from '../src/modules/dashboard/dashboardPresets';
import { formatHours, quotaInputText, readQuotaInput } from '../src/modules/tasks/services/taskHours';

describe('dashboard presets (CRIT-3)', () => {
    it('finds a free name for a duplicate at the length limit', () => {
        const name = 'A'.repeat(60);
        const preset = { id: '1', name } as never;
        const next = uniquePresetName(name, [preset]);
        expect(next).not.toBe(name);
        expect(next.length).toBeLessThanOrEqual(60);
        expect(next.endsWith(' 2')).toBe(true);
    });
});

describe('hours targets (CRIT-4)', () => {
    const roundTrip = (minutes: number, locale: string) =>
        readQuotaInput(quotaInputText({ amount: minutes, weekly: false }, locale), false, false)?.amount;

    it('opens and saves any target unchanged, in every language', () => {
        for (const locale of ['en', 'ru', 'zh']) {
            for (const minutes of [60_000, 45, 90, 450, 65, 1, 1440]) {
                expect(roundTrip(minutes, locale)).toBe(minutes);
            }
        }
    });

    it('still reads thousands grouped for display', () => {
        expect(formatHours(60_000, 'en')).toBe('1,000');
    });
});

// ── Later fixes: sync, journal, content, study, prayer, tasks ─────────────

import { decodeKey } from '../src/modules/sync/services/remotes/s3Remote';
import { hrefToKey, parsePropfind } from '../src/modules/sync/services/remotes/webdavRemote';
import { isMergeableKey } from '../src/modules/sync/services/SyncEngine';
import { mergeMarkdown } from '../src/modules/sync/services/conflictResolve';
import { insertUnderHeading } from '../src/services/markdownSections';
import { buildDateMatcher } from '../src/modules/journal/services/journalDates';
import { readTrackerValues } from '../src/modules/journal/services/journalParser';
import { unwrapDay } from '../src/modules/prayer/prayerProvider';
import { readingsForStatus } from '../src/modules/content/services/readings';
import { parseImport, planImport } from '../src/modules/content/services/contentImport';
import type { ContentItem } from '../src/store/contentSlice';
import { weekOfCycle } from '../src/modules/study/studyTime';
import { computeTaskStats } from '../src/modules/tasks/services/taskStats';
import { computeProjectStats } from '../src/modules/projects/services/projectStats';
import { resizedSlot } from '../src/modules/tasks-calendar/services/calendarDrag';
import { detailRange } from '../src/modules/tasks/services/taskDetails';
import { mergeOrder } from '../src/modules/navigator/components/NavPanel';
import type { Task } from '../src/store/taskSlice';

describe('sync (SYNC-1, SYNC-2, SYNC-3)', () => {
    it('reads an S3 key listed with encoding-type=url, a space as "+"', () => {
        expect(decodeKey('My+Notes/a%2Bb.md')).toBe('My Notes/a+b.md');
    });

    it('maps a WebDAV href under an encoded base path back to its key', () => {
        expect(hrefToKey('/dav/My%20Vault/notes/a.md', '/dav/My%20Vault', '')).toBe('notes/a.md');
    });

    it('refuses an HTML page answering a PROPFIND rather than reading it as empty', () => {
        expect(() => parsePropfind('<html><body>Login</body></html>', '/dav', '')).toThrow();
    });

    it('merges a canvas as text, like a note', () => {
        expect(isMergeableKey('Board.canvas')).toBe(true);
        expect(isMergeableKey('photo.png')).toBe(false);
    });

    it('keeps a Windows note in CRLF after a merge', () => {
        const base = '---\ntags: [a]\n---\nline\n';
        const local = base.replace(/\n/g, '\r\n') + 'local\r\n';
        const remote = base + 'remote\n';
        const out = mergeMarkdown(local, remote, { prefer: 'local' });
        if (out.kind === 'merged') expect(out.text.split('\r\n').length).toBeGreaterThan(2);
        if (out.kind === 'merged') expect(out.text.replace(/\r\n/g, '')).not.toContain('\n');
    });
});

describe('markdown sections (CORE-10)', () => {
    it('never writes into the frontmatter, even with a heading-like line in it', () => {
        const lines = ['---', '# Tasks: not a heading', '---', '## Tasks', '- [ ] a'];
        const out = insertUnderHeading(lines, 'Tasks', ['- [ ] b']);
        expect(out).toEqual(['---', '# Tasks: not a heading', '---', '## Tasks', '- [ ] a', '- [ ] b']);
    });
});

describe('journal (JRNL-1, JRNL-5)', () => {
    it('reads a tracker value written as a string', () => {
        expect(readTrackerValues({ mood: '4', sport: 'yes', fajr: 'ontime', water: '1,5' })).toEqual({
            mood: 4,
            sport: true,
            water: 1.5,
        });
    });

    it('does not take the 30th of February for a day', () => {
        const match = buildDateMatcher('YYYY-MM-DD');
        expect(match('2026-02-30.md'.replace('.md', ''))).toBeNull();
        expect(match('2028-02-29')).toBe('2028-02-29');
    });
});

describe('prayer (PRAY-2)', () => {
    it('keeps a midnight that comes before isha on the same day', () => {
        const day = unwrapDay({
            Fajr: '02:10', Sunrise: '03:40', Dhuhr: '12:30', Asr: '17:00', Sunset: '21:15',
            Maghrib: '21:15', Isha: '23:50', Midnight: '23:40', Lastthird: '00:30',
        });
        expect(day?.midnight).toBe(23 * 60 + 40);
        expect(day?.lastThird).toBe(24 * 60 + 30);
    });

    it('still carries an isha after midnight into the next day', () => {
        const day = unwrapDay({
            Fajr: '03:00', Sunrise: '04:30', Dhuhr: '13:00', Asr: '17:30', Sunset: '22:00',
            Maghrib: '22:00', Isha: '00:20', Midnight: '00:40', Lastthird: '01:40',
        });
        expect(day?.isha).toBe(24 * 60 + 20);
    });
});

describe('content (CONT-3, CONT-5)', () => {
    it('opens a new reading after a trip through the backlog', () => {
        const prev = { readings: ['2026-01-01/2026-01-10'], started: undefined, finished: undefined };
        expect(readingsForStatus('in-progress', prev, '2026-03-01')).toEqual([
            '2026-01-01/2026-01-10',
            '2026-03-01/',
        ]);
    });

    it('reads a Letterboxd file with a byte-order mark, a watchlist as a backlog, a rewatch once', () => {
        const types = { anime: 'anime', manga: 'manga', book: 'book', movie: 'movie' };
        const watched = '\uFEFFDate,Name,Year,Letterboxd URI\n2026-01-02,Dune,2021,x\n2026-03-04,Dune,2021,y\n';
        const seen = parseImport(watched, types, 'watched.csv');
        expect(seen?.items.map((i) => [i.title, i.status, i.finished])).toEqual([
            ['Dune', 'completed', '2026-03-04'],
        ]);
        const wish = parseImport(watched, types, 'watchlist.csv');
        expect(wish?.items[0].status).toBe('backlog');
        expect(wish?.items[0].finished).toBeUndefined();
    });

    it('does not take the book "Dune" for the film', () => {
        const types = { anime: 'anime', manga: 'manga', book: 'book', movie: 'movie' };
        const result = parseImport('Date,Name,Year,Letterboxd URI\n2026-01-02,Dune,2021,x\n', types, 'watched.csv');
        const book = { title: 'Dune', type: 'book', status: 'completed' } as ContentItem;
        expect(planImport(result!, [book]).create).toHaveLength(1);
    });
});

describe('study (STUD-3)', () => {
    it('alternates weeks across a 53-week ISO year', () => {
        const opts = { twoWeeks: true, anchor: '' };
        expect(weekOfCycle('2026-12-28', opts)).not.toBe(weekOfCycle('2027-01-04', opts));
    });
});

const task = (over: Partial<Task>): Task =>
    ({ id: 'x', title: 't', status: 'todo', completed: false, priority: 'none', tags: [], subtasks: [], filePath: 'a.md', lineNumber: 1, createdAt: '', ...over }) as Task;

describe('tasks and projects (TASK-3, TASK-6, PROJ-1, CAL-4)', () => {
    it('keeps the streak whole when the stats look at one week', () => {
        const days = Array.from({ length: 15 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
        const done = days.map((d, i) => task({ id: `t${i}`, status: 'done', doneDate: d }));
        expect(computeTaskStats(done, '2026-12-15', 'week').streak).toBe(15);
    });

    it('lets a cancelled task count for nothing in a project', () => {
        const stats = computeProjectStats([task({ status: 'done' }), task({ status: 'cancelled' })]);
        expect(stats.progressPercent).toBe(100);
    });

    it('never ends a block at 24:00', () => {
        expect(resizedSlot('2026-12-05', 23 * 60 + 45, 24 * 60 + 30).end).toBeLessThan(24 * 60);
    });

    it('measures a detail block by width, a tab as four columns', () => {
        expect(detailRange(['  - [ ] task', '\tnote'], 0)).toEqual({ start: 1, end: 2 });
        expect(detailRange(['\t- [ ] task', '    sibling text'], 0)).toEqual({ start: 1, end: 1 });
    });
});

describe('navigator (PLAT-2)', () => {
    it('keeps the places of modules switched off when the shown ones are reordered', () => {
        expect(mergeOrder(['a', 'off', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'off', 'a', 'b']);
    });
});
