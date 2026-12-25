import { describe, expect, it } from 'vitest';
import { checkFront } from '../src/modules/content/services/frontCheck';
import { parseYaml } from './mocks/obsidian';

/** The stand-in does not mind a second colon; the real parser does. */
const parse = (yaml: string) => {
    for (const [i, line] of yaml.split('\n').entries())
        if (/^[\w-]+: [^"'[{].*: /.test(line))
            throw Object.assign(new Error('nested mapping'), { linePos: [{ line: i + 1 }] });
    return parseYaml(yaml);
};
const note = (...front: string[]) => ['---', ...front, '---', 'Text: "still open'].join('\n');

describe('a note whose properties do not read', () => {
    it('finds an open quote, and closes it without touching anything else', () => {
        const text = note('type: book', 'title: "Dune', 'author: Frank Herbert');
        const error = checkFront(text, parse);
        expect(error).toMatchObject({ problem: 'quote', line: 3 });
        expect(error?.fixed).toBe(text.replace('title: "Dune', 'title: "Dune"'));
    });

    it('puts quotes round a value with a colon in it', () => {
        const error = checkFront(note('title: Dune: Messiah', 'type: book'), parse);
        expect(error).toMatchObject({ problem: 'colon', line: 2 });
        expect(error?.fixed).toContain('title: "Dune: Messiah"');
    });

    it('adds the closing line only where properties plainly end', () => {
        const error = checkFront('---\ntitle: Dune\ntype: book\n\nThe text.', parse);
        expect(error).toMatchObject({ problem: 'fence', line: 3 });
        expect(error?.fixed).toBe('---\ntitle: Dune\ntype: book\n---\n\nThe text.');
        expect(checkFront('---\n\nA note that opens with a rule.', parse)).toBeNull();
    });

    it('offers no repair it is not sure of', () => {
        const two = checkFront(note('title: "Dune', 'tags: [a, b'), parse);
        expect(two).toMatchObject({ problem: 'quote', line: 2 });
        expect(two?.fixed).toBeUndefined();
        expect(checkFront(note('type: book', 'tags: [a, b'), parse)).toMatchObject({
            problem: 'unknown',
        });
    });

    it('leaves alone what reads, links and times included', () => {
        const fine = note(
            'title: "Dune: Messiah"',
            "by: 'It''s'",
            'url: https://a.b/c',
            'at: 10:30'
        );
        expect(checkFront(fine, parse)).toBeNull();
        expect(checkFront('Just text', parse)).toBeNull();
    });

    it('keeps the line ends of the note', () => {
        const error = checkFront(note('title: "Dune').replace(/\n/g, '\r\n'), parse);
        expect(error?.fixed?.replace(/\r\n/g, '')).not.toContain('\n');
    });
});
