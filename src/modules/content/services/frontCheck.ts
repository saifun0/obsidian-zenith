/**
 * What is wrong with a note's properties, and the one-line change that puts
 * it right.
 *
 * Obsidian shows no properties at all for a note whose YAML does not parse,
 * so one quote left open and the book is gone from the library. The parser
 * says that it failed and roughly where; the usual mistakes are looked for by
 * hand, because each has one sure way to be mended.
 */

export type FrontProblem =
    /** A value opens a quote and never closes it. */
    | 'quote'
    /** An unquoted value with ": " in it, which reads as a second key. */
    | 'colon'
    /** The block opens with --- and has no closing ---. */
    | 'fence'
    /** Something else; the line is the parser's word for it. */
    | 'unknown';

export interface FrontError {
    problem: FrontProblem;
    /** Line of the note, from 1. */
    line: number;
    /** The note with that one line changed, where there is a sure way to. */
    fixed?: string;
}

const KEY = /^([^\s:#][^:]*):[ \t]+(.+?)[ \t]*$/;

/** The error in a note's properties, or null when they read (or there are none). */
export function checkFront(text: string, parse: (yaml: string) => unknown): FrontError | null {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    if (lines[0] !== '---') return null;
    const end = lines.findIndex((l, i) => i > 0 && l.trimEnd() === '---');

    if (end === -1) {
        // Only where properties plainly follow: a note may open with a rule.
        let last = 0;
        while (last + 1 < lines.length && isProperty(lines[last + 1])) last++;
        if (last === 0) return null;
        const fixed = [...lines.slice(0, last + 1), '---', ...lines.slice(last + 1)];
        return { problem: 'fence', line: last + 1, fixed: fixed.join(eol) };
    }

    const said = failure(lines.slice(1, end), parse);
    if (!said) return null;

    for (let i = 1; i < end; i++) {
        const mended = mend(lines[i]);
        if (!mended) continue;
        const next = [...lines];
        next[i] = mended.line;
        return {
            problem: mended.problem,
            line: i + 1,
            // Offered only if it is the whole of the trouble.
            fixed: failure(next.slice(1, end), parse) ? undefined : next.join(eol),
        };
    }
    return { problem: 'unknown', line: Math.min(end, Math.max(1, said.line + 1)) };
}

/** `key: value`, a list item under a key, or a wrapped value. */
function isProperty(line: string): boolean {
    return /^[\w-]+:(\s|$)/.test(line) || /^\s+\S/.test(line) || /^- \S/.test(line);
}

/** Where the parser gave up, as a line of the block from 1; null when it did not. */
function failure(block: string[], parse: (yaml: string) => unknown): { line: number } | null {
    try {
        parse(block.join('\n'));
        return null;
    } catch (err) {
        const at = (err as { linePos?: Array<{ line?: number }>; mark?: { line?: number } }) ?? {};
        const line = at.linePos?.[0]?.line ?? (at.mark?.line !== undefined ? at.mark.line + 1 : 0);
        return { line };
    }
}

function mend(line: string): { problem: FrontProblem; line: string } | null {
    const match = KEY.exec(line);
    if (!match) return null;
    const [, key, value] = match;
    const quote = value[0];
    if (quote === '"' || quote === "'") {
        const inside = value.slice(1);
        const closed =
            quote === '"' ? /(^|[^\\])"/.test(inside) : inside.replace(/''/g, '').includes("'");
        return closed ? null : { problem: 'quote', line: `${key}: ${value}${quote}` };
    }
    if (/^[[{|>&*!%@`#-]/.test(value) || !/:(\s|$)/.test(value)) return null;
    return { problem: 'colon', line: `${key}: ${JSON.stringify(value)}` };
}
