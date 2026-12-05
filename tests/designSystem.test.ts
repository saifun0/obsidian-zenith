import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The motion scale, kept the only scale.
 *
 * Before it there were some forty durations and sixteen curves in the
 * stylesheets — 0.12s, 0.15s, 0.16s, 0.18s and 150ms for the same hover — and
 * the plugin moved like several programs. `variables.css` now names five
 * lengths and four curves on <body>; these tests fail on a response written
 * with its own numbers, and name the token to use instead.
 *
 * What is not a response is left alone: a loop (a breathing dot, a spinner),
 * anything of 600ms or more (the sun crossing the sky, a timer), and an item
 * with a delay, which is choreography timed against its neighbours.
 */

const SRC = join(__dirname, '..', 'src');

function walk(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) out.push(...walk(full));
        else if (name.endsWith('.css')) out.push(full);
    }
    return out;
}

const rel = (f: string) => relative(SRC, f).split(sep).join('/');
const sheets = walk(SRC).map((f) => ({
    file: rel(f),
    text: readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
}));

/** Split on a separator, but not inside parentheses. */
function splitTop(s: string, sep: ',' | ' '): string[] {
    const out: string[] = [];
    let depth = 0;
    let cur = '';
    for (const ch of s) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        const isSep = sep === ' ' ? /\s/.test(ch) : ch === sep;
        if (depth === 0 && isSep) {
            if (cur.trim()) out.push(cur.trim());
            cur = '';
        } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
}

const TIME = /^(\d*\.?\d+)(m?s)$/;
const toMs = (t: string) => {
    const m = TIME.exec(t)!;
    return m[2] === 's' ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
};
const EASING = /^(ease|ease-in|ease-out|ease-in-out|cubic-bezier\(.*\))$/;

interface Item {
    where: string;
    item: string;
}

function motionItems(): Item[] {
    const out: Item[] = [];
    for (const { file, text } of sheets) {
        for (const m of text.matchAll(/(?:^|[;{\s])(transition|animation)\s*:\s*([^;{}]+)/g)) {
            for (const item of splitTop(m[2], ',')) out.push({ where: `${file}: ${m[1]}`, item });
        }
    }
    return out;
}

describe('one motion scale', () => {
    it('finds the stylesheets', () => {
        expect(motionItems().length).toBeGreaterThan(150);
    });

    it('times every response from the scale, not by hand', () => {
        const rogue: string[] = [];
        for (const { where, item } of motionItems()) {
            const parts = splitTop(item, ' ');
            if (parts.includes('infinite')) continue;
            const times = parts.filter((p) => TIME.test(p));
            if (times.length !== 1) continue; // none, or a delay: choreography
            const ms = toMs(times[0]);
            if (ms <= 20 || ms >= 600) continue;
            rogue.push(`${where} ${item}  → var(--zenith-dur-…)`);
        }
        expect(rogue).toEqual([]);
    });

    it('curves every response from the scale, not by hand', () => {
        const rogue = motionItems()
            .filter(({ item }) => item.includes('var(--zenith-dur-'))
            .filter(({ item }) => splitTop(item, ' ').some((p) => EASING.test(p)))
            .map(({ where, item }) => `${where} ${item}  → var(--zenith-ease-…)`);
        expect(rogue).toEqual([]);
    });

    /**
     * `--zenith-transition*` is a length AND a curve. Written with a second
     * curve after it, the declaration is invalid and the browser drops it
     * whole: nine entrances — a view opening, the back of a card, the
     * dashboard's own fade — had been doing nothing at all for that reason.
     */
    it('never gives a pair token a second curve', () => {
        const rogue = motionItems()
            .filter(({ item }) =>
                /var\(--zenith-transition(-fast|-slow)?\)\s+(ease|linear|cubic-bezier|var\(--zenith-ease)/.test(
                    item
                )
            )
            .map(({ where, item }) => `${where} ${item}`);
        expect(rogue).toEqual([]);
    });

    it('declares the scale where a portalled menu can see it', () => {
        const vars = sheets.find((s) => s.file === 'styles/variables.css')!.text;
        const body = vars.slice(
            vars.indexOf('\nbody {'),
            vars.indexOf('}', vars.indexOf('\nbody {'))
        );
        for (const name of ['press', 'fast', 'base', 'slow', 'draw'])
            expect(body).toContain(`--zenith-dur-${name}:`);
        for (const name of ['standard', 'settle', 'exit', 'spring'])
            expect(body).toContain(`--zenith-ease-${name}:`);
    });
});

/**
 * The type scale, kept the only scale.
 *
 * There were a hundred and four font sizes, most of them a quarter of a pixel
 * from a neighbour. `variables.css` names seven steps, 10px to 16px; between
 * those sizes an interface size is a step or it is a mistake. A literal 16px
 * is allowed — the no-zoom floor for an input on iOS, which has to stay
 * pixels — and so is anything from 16.5px up: the figures and titles in the
 * planner's serif are sized to their card.
 */
describe('one type scale', () => {
    const sizes = () => {
        const out: string[] = [];
        for (const { file, text } of sheets) {
            for (const m of text.matchAll(/(?:^|[;{\s])font-size\s*:\s*([^;{}]+)/g))
                out.push(`${file}: ${m[1].trim()}`);
        }
        return out;
    };

    it('finds the sizes', () => {
        expect(sizes().length).toBeGreaterThan(600);
    });

    it('sets interface text on a step', () => {
        const rogue = sizes().filter((entry) => {
            const m = /: (\d*\.?\d+)(rem|px)$/.exec(entry);
            if (!m) return false;
            const px = m[2] === 'rem' ? parseFloat(m[1]) * 16 : parseFloat(m[1]);
            if (m[2] === 'px' && px === 16) return false;
            return px < 16.5;
        });
        expect(rogue.map((r) => `${r}  → var(--zenith-fs-…)`)).toEqual([]);
    });

    it('declares the scale where a portalled menu can see it', () => {
        const vars = sheets.find((s) => s.file === 'styles/variables.css')!.text;
        for (const step of ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl'])
            expect(vars).toContain(`--zenith-fs-${step}:`);
    });
});
