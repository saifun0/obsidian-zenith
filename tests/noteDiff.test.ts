import { describe, expect, it } from 'vitest';
import { diffNotes, joinChoices, type Choice } from '../src/modules/sync/noteDiff';
import { needsLogin, topFolders } from '../src/modules/sync/quickFacts';

const MINE = ['# Inbox', '- [ ] parcel by 19:00', '- [ ] bulbs', '- [x] internet', '- [ ] doctor'];
const THEIRS = [
    '# Inbox',
    '- [ ] parcel by 20:00',
    '- [ ] bulbs',
    '- [ ] internet',
    '- [ ] screwdriver',
    '- [ ] doctor',
];

describe('two versions of one note', () => {
    const hunks = diffNotes(MINE.join('\n'), THEIRS.join('\n'));
    const places = hunks.flatMap((h, i) => (h.kind === 'differ' ? [i] : []));
    const all = (choice: Choice) => new Map(places.map((i): [number, Choice] => [i, choice]));

    it('finds the places that differ and keeps the rest whole', () => {
        expect(places).toHaveLength(2);
        expect(hunks[places[1]]).toEqual({
            kind: 'differ',
            mine: ['- [x] internet'],
            theirs: ['- [ ] internet', '- [ ] screwdriver'],
        });
    });

    it('gives back either version word for word', () => {
        expect(joinChoices(hunks, all('mine'), 'x')).toBe(MINE.join('\n'));
        expect(joinChoices(hunks, all('theirs'), 'x')).toBe(THEIRS.join('\n'));
    });

    it('keeps both lines, this device first', () => {
        const text = joinChoices(hunks, all('both'), 'x') ?? '';
        expect(text.indexOf('19:00')).toBeLessThan(text.indexOf('20:00'));
    });

    it('is not a note until every place has an answer', () => {
        expect(joinChoices(hunks, new Map([[places[0], 'mine']]), 'x')).toBeNull();
    });

    it('does not take line ends for a difference, and keeps its own', () => {
        const same = diffNotes('a\r\nb', 'a\nb');
        expect(same).toEqual([{ kind: 'same', lines: ['a', 'b'] }]);
        expect(joinChoices(same, new Map(), 'a\r\nb')).toBe('a\r\nb');
    });

    it('takes an empty version', () => {
        const one = diffNotes('', 'a\nb');
        expect(joinChoices(one, new Map([[0, 'theirs']]), '')).toBe('a\nb');
    });

    it('does not compare line by line past what anyone would wait for', () => {
        const long = (c: string) => Array.from({ length: 3000 }, (_, i) => c + i).join('\n');
        expect(diffNotes(long('a'), long('b'))).toHaveLength(1);
    });
});

describe('what the sync window says', () => {
    it('knows a sign-in that ran out from any other failure', () => {
        expect(needsLogin('Microsoft rejected the connection — authorize again.')).toBe(true);
        expect(needsLogin('The server rejected the username or password.')).toBe(true);
        expect(needsLogin('PROPFIND / answered 401')).toBe(true);
        expect(needsLogin('The server answered 500.')).toBe(false);
        expect(needsLogin('GET notes/4010.md answered 404')).toBe(false);
    });

    it('counts by top folder, the fullest first', () => {
        expect(topFolders(['b/1', 'a/1', 'a/x/2', 'root.md'])).toEqual([
            ['a', 2],
            ['', 1],
            ['b', 1],
        ]);
    });
});
