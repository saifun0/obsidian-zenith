import { describe, expect, it } from 'vitest';
import { mergeMarkdown, type MergeOptions } from '../src/modules/sync/services/conflictResolve';
import { Rng } from './support/syncBench';

const note = (...lines: string[]) => lines.join('\n');

function merge(
    base: string,
    local: string,
    remote: string,
    prefer: MergeOptions['prefer'] = 'remote'
): string | null {
    const out = mergeMarkdown(local, remote, { base, prefer });
    if (out.kind === 'identical') return local;
    return out.kind === 'merged' ? out.text : null;
}

describe('paragraphs', () => {
    const base = note('# Move', '', 'Find a flat.', '', 'Call the movers.', '');

    it('puts two edits of two paragraphs into one note', () => {
        const here = base.replace('Find a flat.', 'Find a flat with a balcony.');
        const there = base.replace('Call the movers.', 'Call the movers on Monday.');
        expect(merge(base, here, there)).toBe(
            note('# Move', '', 'Find a flat with a balcony.', '', 'Call the movers on Monday.', '')
        );
    });

    it('does the same for two lines with nothing between them', () => {
        expect(merge(note('a b', 'c d'), note('a b x', 'c d'), note('a b', 'c d y'))).toBe(
            note('a b x', 'c d y')
        );
    });

    it('will not choose between two wordings of one paragraph', () => {
        const here = base.replace('Find a flat.', 'Find a flat in the centre.');
        const there = base.replace('Find a flat.', 'Find a flat by the river.');
        expect(merge(base, here, there)).toBeNull();
        // Nor when nothing of the first wording is left in either.
        expect(merge('old', 'one thing', 'another')).toBeNull();
    });

    it('takes a deletion for a deletion', () => {
        const here = note('# Move', '', 'Call the movers.', '');
        const there = `${base}Pack the books.\n`;
        expect(merge(base, here, there)).toBe(
            note('# Move', '', 'Call the movers.', 'Pack the books.', '')
        );
    });

    it('keeps an edit made to what was deleted elsewhere', () => {
        const here = note('# Move', '', 'Call the movers.', '');
        const there = base.replace('Find a flat.', 'Find a flat with a balcony.');
        expect(merge(base, here, there)).toContain('Find a flat with a balcony.');
    });

    it('keeps both things written in one place, the earlier first, apart', () => {
        const here = `${base}\nFrom the phone.`;
        const there = `${base}\nFrom the desk.`;
        const both = note(base, 'From the phone.', '', 'From the desk.');
        expect(merge(base, here, there, 'remote')).toBe(both);
        // The other device, merging the same two, writes the same note.
        expect(merge(base, there, here, 'local')).toBe(both);
    });

    it('writes once what both wrote the same', () => {
        const here = note('list', '- milk', '- bread');
        const there = note('list', '- milk', '- eggs');
        expect(merge('list', here, there)).toBe(note('list', '- milk', '- bread', '- eggs'));
    });

    it('reads a note with other line ends as the same note', () => {
        const crlf = base.replace(/\n/g, '\r\n').replace('a flat.', 'a big flat.');
        const there = base.replace('movers.', 'movers soon.');
        expect(merge(base, crlf, there)).toBe(crlf.replace('movers.', 'movers soon.'));
    });
});

describe('journal entries', () => {
    it('go in the order of their hours', () => {
        const base = note('## Notes', '- 09:00 — woke up', '');
        const here = note('## Notes', '- 09:00 — woke up', '- 12:30 — lunch', '- 18:00 — run', '');
        const there = note('## Notes', '- 09:00 — woke up', '- 14:10 — call', '  about work', '');
        expect(merge(base, here, there)).toBe(
            note(
                '## Notes',
                '- 09:00 — woke up',
                '- 12:30 — lunch',
                '- 14:10 — call',
                '  about work',
                '- 18:00 — run',
                ''
            )
        );
    });
});

describe('tasks', () => {
    it('join what was changed in different parts of one task', () => {
        const base = '- [ ] Pay rent 📅 2026-12-28 #home';
        const here = '- [x] Pay rent 📅 2026-12-28 ✅ 2026-12-27 #home';
        const there = '- [ ] Pay rent for January 📅 2026-12-30 #home #money';
        expect(merge(base, here, there)).toBe(
            '- [x] Pay rent for January 📅 2026-12-30 ✅ 2026-12-27 #home #money'
        );
        expect(merge(base, there, here, 'local')).toBe(merge(base, here, there, 'remote'));
    });

    it('let a task be unticked', () => {
        const base = note('- [x] Call ✅ 2026-12-26', '- [ ] Write');
        const here = note('- [ ] Call', '- [ ] Write');
        const there = note('- [x] Call ✅ 2026-12-26', '- [x] Write ✅ 2026-12-27');
        expect(merge(base, here, there)).toBe(note('- [ ] Call', '- [x] Write ✅ 2026-12-27'));
    });

    it('do not bring back a task that was deleted', () => {
        const base = note('- [ ] One', '- [ ] Two');
        expect(merge(base, '- [ ] Two', note('- [ ] One', '- [ ] Two', '- [ ] Three'))).toBe(
            note('- [ ] Two', '- [ ] Three')
        );
    });

    it('add up the time tracked on two devices', () => {
        expect(merge('- [ ] Essay ⏱ 1h', '- [ ] Essay ⏱ 1h30m', '- [ ] Essay ⏱ 1h10m')).toBe(
            '- [ ] Essay ⏱ 1h40m'
        );
    });

    it('carry the stamp of one ending only', () => {
        const out = merge(
            '- [ ] Trip',
            '- [x] Trip ✅ 2026-12-27',
            '- [-] Trip ❌ 2026-12-27',
            'remote'
        );
        expect(out).toBe('- [-] Trip ❌ 2026-12-27');
    });

    it('ask when the words were changed in both', () => {
        expect(merge('- [ ] Call Anna', '- [ ] Call Anna today', '- [ ] Call Anna now')).toBeNull();
    });

    it('do not tick a task written over the one that was ticked', () => {
        const base = note('- [ ] Read chapter 1', '- [ ] Rest');
        const there = note('- [x] Read chapter 1 ✅ 2026-12-27', '- [ ] Rest');
        // In the same place, and in another.
        expect(merge(base, note('- [ ] Read chapter 2', '- [ ] Rest'), there)).toBeNull();
        const moved = merge(base, note('- [ ] Rest', '- [ ] Read chapter 2'), there);
        expect(moved ?? '').not.toContain('[x] Read chapter 2');
    });

    it('keep a subtask under its own task', () => {
        const base = '- [ ] Party';
        const here = note('- [ ] Party', '    - [ ] Cake');
        const there = note('- [ ] Party', '- [ ] Gift');
        for (const prefer of ['local', 'remote'] as const) {
            expect(merge(base, here, there, prefer)).toBe(
                note('- [ ] Party', '    - [ ] Cake', '- [ ] Gift')
            );
        }
    });

    it('follow a task that was moved on one side and ticked on the other', () => {
        const base = note('- [ ] One', '- [ ] Two', '- [ ] Three');
        const here = note('- [ ] Two', '- [ ] Three', '- [ ] One');
        const there = note('- [x] One ✅ 2026-12-27', '- [ ] Two', '- [ ] Three');
        expect(merge(base, here, there)).toBe(
            note('- [ ] Two', '- [ ] Three', '- [x] One ✅ 2026-12-27')
        );
    });
});

describe('properties', () => {
    const front = (...lines: string[]) => note('---', ...lines, '---', 'Text');

    it('change and go one by one', () => {
        const base = front('mood: 3', 'draft: true', 'title: Day');
        const here = front('mood: 4', 'title: Day');
        const there = front('mood: 3', 'draft: true', 'title: Day', 'fajr: ontime');
        expect(merge(base, here, there)).toBe(front('mood: 4', 'title: Day', 'fajr: ontime'));
    });

    it('take the later number, and ask about two texts', () => {
        expect(merge(front('mood: 3'), front('mood: 4'), front('mood: 5'))).toBe(front('mood: 5'));
        expect(
            merge(front('thanks: a'), front('thanks: the sun'), front('thanks: good tea'))
        ).toBeNull();
    });

    it('join lists, however they are written', () => {
        expect(merge(front('tags: [a, b]'), front('tags: [a, b, c]'), front('tags: [a, d]'))).toBe(
            front('tags: [a, c, d]')
        );
        expect(
            merge(
                front('tags:', '  - a'),
                front('tags:', '  - a', '  - b'),
                front('tags:', '  - a', '  - c')
            )
        ).toBe(front('tags:', '  - a', '  - b', '  - c'));
    });
});

describe('without the common version', () => {
    it('takes the note that holds all of the other', () => {
        const short = note('One.', '', 'Two.');
        const long = note('One.', '', 'And a half.', '', 'Two.');
        expect(mergeMarkdown(short, long, { prefer: 'local' })).toMatchObject({ text: long });
        expect(mergeMarkdown(long, short, { prefer: 'remote' })).toMatchObject({ text: long });
    });
});

/**
 * Two people editing one note at random. Every word they write is one of a
 * kind, so where it went can be told.
 */
describe('any two edits', () => {
    const LIVES = 4000;

    function life(seed: number) {
        const rng = new Rng(seed);
        let n = 0;
        const word = () => `w${++n}`;
        const line = () => {
            const kind = rng.int(6);
            if (kind < 2) return `- [ ] ${word()} ${word()} ${word()}`;
            if (kind === 2) return '';
            return `${word()} ${word()} ${word()} ${word()}`;
        };
        const base = Array.from({ length: 2 + rng.int(9) }, line);
        const edit = () => {
            const lines = [...base];
            for (let k = 1 + rng.int(3); k > 0; k--) {
                const at = rng.int(lines.length + 1);
                const old = lines[at] ?? '';
                switch (rng.int(5)) {
                    case 0:
                        lines.splice(at, 0, line(), ...(rng.chance(0.3) ? ['', line()] : []));
                        break;
                    case 1:
                        lines.splice(at, 1);
                        break;
                    case 2:
                        if (old) lines[at] = `${old} ${word()}`;
                        break;
                    case 3:
                        if (old.includes('[ ]')) lines[at] = old.replace('[ ]', '[x]');
                        break;
                    default: {
                        const [moved] = lines.splice(at, 1);
                        if (moved) lines.splice(rng.int(lines.length + 1), 0, moved);
                    }
                }
            }
            return lines;
        };
        return { base, here: edit(), there: edit() };
    }

    const full = (text: string) => text.split('\n').filter(Boolean).sort();
    const words = (text: string) => text.match(/w\d+/g) ?? [];

    it('lose nothing, bring back nothing, and come out the same on both devices', () => {
        let merged = 0;
        let refused = 0;
        for (let seed = 1; seed <= LIVES; seed++) {
            const { base, here, there } = life(seed);
            const [b, l, r] = [base, here, there].map((lines) => lines.join('\n'));
            const out = merge(b, l, r, 'remote');
            const say = JSON.stringify({ seed, base: b, here: l, there: r, out }, null, 1);
            expect(merge(b, r, l, 'local'), say).toBe(out);
            if (out === null) continue;
            merged++;

            const [inBase, inL, inR] = [b, l, r].map((text) => new Set(words(text)));
            const got = words(out);
            const inOut = new Set(got);
            expect(got.length, `a word twice, ${say}`).toBe(inOut.size);
            for (const w of [...inL, ...inR]) {
                if (!inBase.has(w)) expect(inOut.has(w), `${w} is lost, ${say}`).toBe(true);
            }
            for (const w of inBase) {
                if (inL.has(w) && inR.has(w)) {
                    expect(inOut.has(w), `${w} is lost, ${say}`).toBe(true);
                }
                const whole = base.find((x) => words(x).includes(w))!;
                const untouched = [...(inL.has(w) ? here : there)].includes(whole);
                if (inL.has(w) !== inR.has(w) && untouched) {
                    expect(inOut.has(w), `${w} is back, ${say}`).toBe(false);
                }
                if (!inL.has(w) && !inR.has(w)) expect(inOut.has(w), say).toBe(false);
            }
            // Merged, not sent, and merged again: the same lines, once each.
            const again = merge(b, out, r, 'local');
            if (again === null) refused++;
            else expect(full(again), `again, ${say}`).toEqual(full(out));
        }
        expect(refused).toBe(0);
        // Most pairs of edits are not a disagreement.
        expect(merged / LIVES).toBeGreaterThan(0.95);
    });
});
