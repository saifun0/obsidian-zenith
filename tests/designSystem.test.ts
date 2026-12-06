import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DUR, EASE } from '../src/core/motion';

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

function walk(dir: string, ext = /\.css$/): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) out.push(...walk(full, ext));
        else if (ext.test(name)) out.push(full);
    }
    return out;
}

const rel = (f: string) => relative(SRC, f).split(sep).join('/');

/** The TypeScript, comments stripped. */
const scripts = () =>
    walk(SRC, /\.tsx?$/).map((f) => ({
        file: rel(f),
        text: readFileSync(f, 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/(^|[^:])\/\/.*$/gm, '$1'),
    }));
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

    /**
     * Script cannot read a custom property in an animation's timing, so
     * `core/motion.ts` carries the scale's numbers a second time. Two copies
     * drift unless something holds them together.
     */
    it("keeps the script's copy of the scale equal to the stylesheet's", () => {
        const step = (name: string) => {
            const m = new RegExp(`${name}:\\s*([^;]+);`).exec(
                sheets.find((s) => s.file === 'styles/variables.css')!.text
            );
            return m ? m[1].trim().replace(/\s+/g, ' ') : undefined;
        };
        const drift: string[] = [];
        for (const [name, ms] of Object.entries(DUR)) {
            const css = step(`--zenith-dur-${name}`);
            if (css !== `${ms}ms`) drift.push(`DUR.${name} = ${ms}, the stylesheet says ${css}`);
        }
        for (const [name, curve] of Object.entries(EASE)) {
            const css = step(`--zenith-ease-${name}`);
            if (css !== curve) drift.push(`EASE.${name} = ${curve}, the stylesheet says ${css}`);
        }
        expect(drift).toEqual([]);
    });

    it('curves scripted motion from the scale, not by hand', () => {
        const rogue = scripts()
            .filter(({ file }) => file !== 'core/motion.ts')
            .flatMap(({ file, text }) =>
                [...text.matchAll(/cubic-bezier\([^)]*\)/g)].map(
                    (m) => `${file}: ${m[0]}  → EASE from core/motion`
                )
            );
        expect(rogue).toEqual([]);
    });

    /**
     * Hover changes colour, never size: a card lifting, a cover zooming, a
     * button rising a pixel — the interface performing under a pointer that
     * was only passing. The one exception is a mark too small to see under the
     * pointer, picked from a field of its neighbours, and it grows by the one
     * amount, `--zenith-hover-grow`. A rule that moves something else on
     * hover (`.row:hover .arrow`) is a reveal, and is not this test's business.
     */
    it('answers hover with colour, not with size', () => {
        const rogue = declarations(/^(transform|scale|translate)$/)
            .filter(({ selector }) =>
                splitTop(selector, ',').some((part) => {
                    const compounds = part.trim().split(/\s+|\s*>\s*/);
                    return /:hover/.test(compounds[compounds.length - 1]);
                })
            )
            .filter(({ value }) => value !== 'none' && !value.includes('var(--zenith-hover-grow)'))
            .map(({ where }) => `${where}  → colour or background, or var(--zenith-hover-grow)`);
        expect(rogue).toEqual([]);
    });

    /**
     * The motion switch in Settings is the only one (variables.css, "Motion
     * off"). A rule or a hook that also asks the system brings back a program
     * that half-moves on a machine with its animations off.
     */
    it('asks only its own switch whether to move', () => {
        const rogue = [...sheets, ...scripts()]
            .filter(({ text }) => /prefers-reduced-motion/.test(text))
            .map(({ file }) => `${file}  → body.zenith-no-motion`);
        expect(rogue).toEqual([]);
    });

    it('names what it transitions', () => {
        const rogue = motionItems()
            .filter(({ where, item }) => where.endsWith('transition') && /^all\b/.test(item))
            .map(({ where, item }) => `${where} ${item}  → name the properties`);
        expect(rogue).toEqual([]);
    });

    it('defines each animation once', () => {
        const seen = new Map<string, string[]>();
        for (const { file, text } of sheets)
            for (const m of text.matchAll(/@keyframes\s+([-\w]+)/g))
                seen.set(m[1], [...(seen.get(m[1]) ?? []), file]);
        const twice = [...seen]
            .filter(([, files]) => files.length > 1)
            .map(([name, files]) => `@keyframes ${name} in ${files.join(', ')}`);
        expect(twice).toEqual([]);
    });
});

/**
 * The type scale, kept the only scale.
 *
 * There were a hundred and four font sizes for the interface, most of them a
 * quarter of a pixel from a neighbour, and thirty-seven more for titles and
 * figures. `variables.css` names thirteen steps, 10px to 56px; a size is a
 * step or it is a mistake. A literal 16px is allowed — the no-zoom floor for
 * an input on iOS, which has to stay pixels — and so is a size in `em`, which
 * is a proportion of the figure it stands in (a unit beside a number).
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

    it('sets every size on a step, titles and figures included', () => {
        const rogue = sizes().filter((entry) => {
            const m = /: (\d*\.?\d+)(rem|px)$/.exec(entry);
            if (!m) return false;
            // The no-zoom floor for an input on iOS: pixels, on purpose.
            return !(m[2] === 'px' && parseFloat(m[1]) === 16);
        });
        expect(rogue.map((r) => `${r}  → var(--zenith-fs-…)`)).toEqual([]);
    });

    it('declares the scale where a portalled menu can see it', () => {
        const vars = sheets.find((s) => s.file === 'styles/variables.css')!.text;
        for (const step of [
            '2xs',
            'xs',
            'sm',
            'md',
            'lg',
            'xl',
            '2xl',
            '3xl',
            '4xl',
            '5xl',
            '6xl',
            '7xl',
            '8xl',
        ])
            expect(vars).toContain(`--zenith-fs-${step}:`);
    });
});

/**
 * Seventeen line heights and nineteen letter-spacings, a twentieth apart.
 * `variables.css` names four line heights and three trackings; a value is
 * one of them, `0`, `normal`, `inherit` (a word set in the sentence around
 * it), or — a line height only — a box's own height in px.
 */
describe('one rhythm', () => {
    const values = (prop: string) => {
        const out: string[] = [];
        for (const { file, text } of sheets)
            for (const m of text.matchAll(
                new RegExp(String.raw`(?:^|[;{\s])${prop}\s*:\s*([^;{}]+)`, 'g')
            ))
                out.push(`${file}: ${m[1].trim()}`);
        return out;
    };
    const stray = (entry: string) => !/: (var\(--[\w-]+\)|0|normal|inherit|\d+px)$/.test(entry);

    it('finds them', () => {
        expect(values('line-height').length).toBeGreaterThan(100);
        expect(values('letter-spacing').length).toBeGreaterThan(50);
    });

    it('sets line height on a step', () => {
        expect(values('line-height').filter(stray)).toEqual([]);
    });

    it('sets tracking on a step', () => {
        expect(values('letter-spacing').filter((e) => stray(e) || /\d+px$/.test(e))).toEqual([]);
    });

    it('declares the steps where a portalled menu can see them', () => {
        const vars = sheets.find((s) => s.file === 'styles/variables.css')!.text;
        for (const step of [
            'lh-none',
            'lh-tight',
            'lh-snug',
            'lh-text',
            'track-tight',
            'track-caps',
            'track-wide',
        ])
            expect(vars).toContain(`--zenith-${step}:`);
    });
});

/** Every declaration of a property, as `file: selector { prop: value }`. */
function declarations(prop: RegExp) {
    const out: { where: string; selector: string; value: string }[] = [];
    for (const { file, text } of sheets) {
        // Selector, then the block: only the innermost `{ … }` holds declarations.
        for (const block of text.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
            const selector = block[1].trim().replace(/\s+/g, ' ');
            for (const m of block[2].matchAll(/(?:^|;)\s*([-\w]+)\s*:\s*([^;]+)/g)) {
                if (prop.test(m[1]))
                    out.push({
                        where: `${file}: ${selector} { ${m[1]}: ${m[2].trim().replace(/\s+/g, ' ')} }`,
                        selector,
                        value: m[2].trim().replace(/\s+/g, ' '),
                    });
            }
        }
    }
    return out;
}

/** The custom properties declared in variables.css's `body { … }` blocks. */
const bodyTokens = (() => {
    const vars = sheets.find((s) => s.file === 'styles/variables.css')!.text;
    const names = new Set<string>();
    for (const block of vars.matchAll(/(?:^|\n)body\s*\{([^{}]*)\}/g))
        for (const m of block[1].matchAll(/(--[-\w]+)\s*:/g)) names.add(m[1]);
    return names;
})();

/**
 * Corners, from one scale. There were thirty-seven radii: 7px on a menu item,
 * 8px on the button beside it, 10px on the field under both. A corner in
 * pixels is a corner nobody chose; `variables.css` says which step is for
 * what size of thing.
 */
describe('one corner scale', () => {
    const radii = () => declarations(/^border(-(top|bottom)-(left|right))?-radius$/);

    it('finds the corners', () => {
        // A floor for the scanner, not a quota: the bespoke buttons that
        // moved onto the vocabulary took their own corners with them.
        expect(radii().length).toBeGreaterThan(300);
    });

    it('rounds every corner from the scale, not by hand', () => {
        const rogue = radii()
            .filter(({ value }) =>
                value
                    .replace(/calc\([^)]*var\([^)]*\)[^)]*\)/g, '')
                    .split(/\s+/)
                    .some((part) => /^\d*\.?\d+(px|rem|em)$/.test(part) && parseFloat(part) !== 0)
            )
            .map(
                ({ where }) => `${where}  → var(--zenith-radius-{2xs,xs,sm,md,lg,xl,pill}) or 50%`
            );
        expect(rogue).toEqual([]);
    });

    it('takes corners from Zenith, not from the theme', () => {
        const rogue = radii()
            .filter(({ value }) => /var\(--radius-/.test(value))
            .map(({ where }) => `${where}  → var(--zenith-radius-…)`);
        expect(rogue).toEqual([]);
    });

    it('declares the scale where a portalled menu can see it', () => {
        for (const step of ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', 'pill'])
            expect(bodyTokens).toContain(`--zenith-radius-${step}`);
    });
});

/**
 * Three heights, not forty-three shadows. A drop shadow — one cast downwards,
 * two pixels or more — says how far a surface stands off the page, and that
 * is one of three answers. What is left alone: a ring (no offset, no blur, or
 * inset), which is a border; a glow (no offset); and the one-pixel shadow a
 * knob or a check casts on its own track.
 */
describe('three heights', () => {
    it('lifts every surface by a step, not by hand', () => {
        const rogue: string[] = [];
        for (const { where, value } of declarations(/^box-shadow$/)) {
            for (const layer of splitTop(value, ',')) {
                if (/\binset\b/.test(layer)) continue;
                const lengths = splitTop(layer, ' ').filter((p) => /^-?\d*\.?\d+(px)?$/.test(p));
                const y = parseFloat(lengths[1] ?? '0');
                if (y >= 2) rogue.push(`${where}  → var(--zenith-elev-{1,2,3})`);
            }
        }
        expect(rogue).toEqual([]);
    });

    it('has no other scale of shadows beside it', () => {
        const rogue = declarations(/^(box-shadow|--zenith-shadow[-\w]*)$/)
            .filter(({ where }) => /--zenith-shadow/.test(where))
            .map(({ where }) => `${where}  → var(--zenith-elev-…)`);
        expect(rogue).toEqual([]);
    });

    it('declares the heights for both papers, where a dialog can see them', () => {
        const vars = sheets.find((s) => s.file === 'styles/variables.css')!.text;
        for (const n of [1, 2, 3]) expect(bodyTokens).toContain(`--zenith-elev-${n}`);
        const light = vars.slice(vars.indexOf('body.theme-light {'));
        for (const n of [1, 2, 3]) expect(light).toContain(`--zenith-elev-${n}:`);
    });
});

/**
 * One focus ring, drawn by one rule in ui.css. There were twelve, and two
 * dozen rules that took Obsidian's ring away and put nothing back. A module
 * that styles its own ring is either drawing a second one beside the shared
 * ring or fighting it; a control that shows focus another way says so with
 * `--zenith-focus-self`.
 */
describe('one focus ring', () => {
    const focusRules = () =>
        declarations(/^(outline|outline-[-\w]+|box-shadow)$/).filter(
            ({ selector }) =>
                /:focus-visible/.test(selector) &&
                // A ring drawn on a lit band instead of on the control.
                !/::?(before|after)\b/.test(selector) &&
                !/zenith-media-thumb/.test(selector)
        );

    it('draws the ring in one place', () => {
        const rogue = focusRules()
            .filter(({ where }) => !where.startsWith('styles/ui.css: :is(.zenith-root'))
            .filter(
                ({ value, where }) => /^outline/.test(where.split('{ ')[1]) || /^0 0 0 /.test(value)
            )
            .filter(
                ({ selector }) =>
                    !/input(?!\[type='?(checkbox|radio|range))|textarea|zenith-input/.test(selector)
            )
            .map(
                ({ where }) =>
                    `${where}  → the shared ring in ui.css (--zenith-focus-self / --zenith-focus-offset)`
            );
        expect(rogue).toEqual([]);
    });

    it('cannot be taken off by a module', () => {
        const ui = sheets.find((s) => s.file === 'styles/ui.css')!.text;
        expect(ui).toMatch(
            /\):focus-visible:not\(#_\)\s*\{[^}]*outline: var\(--zenith-focus-self, var\(--zenith-focus-ring\)\)/
        );
        expect(bodyTokens).toContain('--zenith-focus-ring');
    });
});

/**
 * A hairline between rows and a frame round a box — not the theme's border at
 * whatever strength a rule felt like.
 */
describe('two lines', () => {
    it('draws borders with the line or the frame', () => {
        const rogue = declarations(/^border(-[-\w]+)?$/)
            .filter(({ value }) => /var\(--background-modifier-border[,)]/.test(value))
            .map(
                ({ where }) =>
                    `${where}  → var(--zenith-line) between rows, var(--zenith-frame) round a box`
            );
        expect(rogue).toEqual([]);
    });

    it('declares them where a menu can see them', () => {
        expect(bodyTokens).toContain('--zenith-line');
        expect(bodyTokens).toContain('--zenith-frame');
    });
});

/**
 * Layers by name. A number up to 4 orders the parts of one component; past
 * that, a surface is clearing other components, and which of them it clears
 * is the layer scale's business, not a guess at a big enough number.
 */
describe('named layers', () => {
    it('stacks surfaces by name', () => {
        const rogue = declarations(/^z-index$/)
            .filter(({ value }) => /^\d+$/.test(value) && parseInt(value, 10) > 4)
            .map(
                ({ where }) => `${where}  → var(--zenith-z-{sticky,drag,float,dialog,menu,overlay})`
            );
        expect(rogue).toEqual([]);
    });

    it('declares the layers in order', () => {
        for (const n of ['sticky', 'drag', 'float', 'dialog', 'menu', 'overlay'])
            expect(bodyTokens).toContain(`--zenith-z-${n}`);
    });
});

/**
 * Icons on four sizes (`components/shared/iconSize.ts`). There were seventeen,
 * chosen one icon at a time. A literal from 24 up is an illustration — an
 * empty state, a big mark — and is sized to its place.
 */
describe('four icon sizes', () => {
    it('sizes every icon from the scale, not by hand', () => {
        const rogue = scripts()
            .filter(({ file }) => file.endsWith('.tsx'))
            .flatMap(({ file, text }) =>
                [...text.matchAll(/\bsize=\{([^{}]*)\}/g)]
                    .filter((m) =>
                        [...m[1].matchAll(/\b\d+\b/g)].some((d) => parseInt(d[0], 10) < 24)
                    )
                    .filter((m) => !/^\s*[\w.]+\s*[-+]\s*\d+\s*$/.test(m[1])) // derived: `size - 2`
                    .map((m) => `${file}: size={${m[1]}}  → ICON.{xs,sm,md,lg}`)
            );
        expect(rogue).toEqual([]);
    });
});

/**
 * Buttons are the program's (`ui.css`: cta, outline, ghost, danger, icon, in
 * three sizes). A module keeps CSS of its own for a button only where the
 * button is the content itself — a calendar's day, a habit's cell, a tile.
 * There were 734 rules for 382 buttons that a module had styled from an empty
 * stylesheet; the count here may go down and never up.
 */
describe('buttons from the vocabulary', () => {
    const BESPOKE_BUDGET = 396;

    it('adds no button styled from scratch', () => {
        let count = 0;
        // ui.css is the vocabulary itself; what it says about a module's
        // button (a finger's target) is the vocabulary speaking.
        for (const { text } of sheets.filter((s) => s.file !== 'styles/ui.css'))
            for (const block of text.matchAll(/([^{}]*)\{[^{}]*\}/g))
                for (const sel of splitTop(block[1], ','))
                    if (/button\.zenith-(?!btn\b)[\w-]+/.test(sel)) count++;
        expect(
            count,
            `${count} selectors style a bespoke button.zenith-*. Use a zenith-btn kind (ui.css); if this went DOWN, lower BESPOKE_BUDGET to ${count}.`
        ).toBeLessThanOrEqual(BESPOKE_BUDGET);
    });

    // The settings tab, a popover and the lightbox live outside every
    // `.zenith-root`; `.zenith-surface` is what lets the vocabulary (and its
    // tokens) reach them. Without it their zenith-btn buttons draw as bare
    // Obsidian buttons — which is how each of them had grown its own.
    it.each([
        ['settings/ZenithSettingTab.ts', /createDiv\('zenith-settings-wrapper zenith-surface'\)/],
        ['components/shared/Popover.tsx', /className=\{`zenith-pop zenith-surface /],
        [
            'modules/tasks/components/ImageLightbox.tsx',
            /className=\{`zenith-lightbox zenith-surface/,
        ],
    ])('%s marks itself a surface', (file, mark) => {
        expect(readFileSync(join(SRC, file), 'utf8')).toMatch(mark);
    });
});

/**
 * Two hundred and fifty-seven colour literals outside variables.css: the
 * status colours written out by hand, six blacks for the chip on a picture,
 * a white for every piece of text on a coloured button. A colour is named
 * before it is used. Allowed outside variables.css:
 *   - a custom property's own value — naming a colour is the point (a scale's
 *     stops, a card's sky);
 *   - a fallback for one of Obsidian's variables, which an old theme may lack;
 *   - black in a mask, which is an alpha channel, not a colour;
 *   - black at a strength the user chose (`rgb(0 0 0 / var(…))`).
 * Not allowed: a fallback for a Zenith token — they are all on <body>.
 */
describe('one palette', () => {
    const LITERAL = /#[0-9a-f]{3,8}\b|rgba?\(/i;
    /** The value with every allowed literal taken out. */
    const bare = (value: string) => {
        let v = value.replace(/rgba?\(\s*0[ ,]+0[ ,]+0\s*\/\s*var\([^)]*\)\s*\)/g, '');
        let prev;
        do {
            prev = v;
            // var(--obsidian-thing, fallback) → '', innermost first.
            v = v.replace(/var\(--(?!zenith-)[\w-]+\s*,[^()]*(?:\([^()]*\)[^()]*)*\)/g, '');
        } while (v !== prev);
        return v;
    };

    it('finds the colours', () => {
        expect(declarations(/^(color|background|fill|stroke)$/).length).toBeGreaterThan(400);
    });

    it('names a colour before using it', () => {
        const rogue = declarations(/^(?!--)(?!-webkit-mask|mask)[-\w]+$/)
            .filter((d) => !d.where.startsWith('styles/variables.css'))
            .filter((d) => LITERAL.test(bare(d.value)))
            .map((d) => d.where);
        expect(rogue).toEqual([]);
    });

    it("sets faint text with Zenith's faint, which is readable on a light page", () => {
        const direct = sheets
            .filter((s) => s.file !== 'styles/variables.css')
            .filter((s) => /var\(--text-faint\b/.test(s.text))
            .map((s) => s.file);
        expect(direct).toEqual([]);
    });

    it('declares the palette where a portalled menu can see it', () => {
        for (const t of [
            'success',
            'danger',
            'warning',
            'info',
            'love',
            'on-fill',
            'veil',
            'scrim',
            'edge',
            'shade',
        ])
            expect(bodyTokens.has(`--zenith-${t}`)).toBe(true);
    });
});

/**
 * Space, from one scale: Obsidian's steps, 2 to 48px, as `--zenith-space-N`.
 * There were 1662 paddings, margins and gaps in pixels against 327 on tokens.
 * What may stay in pixels: 0 and 1px, a negative margin, and anything inside
 * calc().
 */
describe('one space scale', () => {
    const SPACE =
        /^(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?$|^(?:row-|column-)?gap$/;
    const offScale = (value: string) =>
        splitTop(value, ' ').filter((tok) => {
            const m = /^(\d*\.?\d+)px$/.exec(tok);
            return m !== null && parseFloat(m[1]) > 1;
        });

    it('sets space on a step', () => {
        const rogue = declarations(SPACE)
            .filter((d) => offScale(d.value).length > 0)
            .map((d) => d.where);
        expect(rogue).toEqual([]);
    });

    it('declares the steps where a portalled dialog can see them', () => {
        for (const step of [2, 4, 6, 8, 12, 16, 20, 24, 32, 48])
            expect(bodyTokens.has(`--zenith-space-${step}`)).toBe(true);
    });
});

/**
 * One strength for a control that cannot be used now: there were six, from
 * 0.35 to 0.6, so a dialog's disabled button was fainter than the page's.
 */
describe('one disabled', () => {
    it('dims a disabled control by the token', () => {
        const rogue = declarations(/^opacity$/)
            .filter((d) => /:disabled|\.is-disabled|\[disabled\]|aria-disabled/.test(d.selector))
            .filter((d) => d.value !== 'var(--zenith-disabled)')
            .map((d) => d.where);
        expect(rogue).toEqual([]);
        expect(bodyTokens.has('--zenith-disabled')).toBe(true);
    });
});

/**
 * Two ways to say "nothing here": a page's (`PageEmpty`) and a card's
 * (`WidgetEmpty`); and one way to say "that failed" (`FailLine`). There were
 * nine empty states and three failures, each drawn where it was needed.
 */
describe('two empty states and one failure', () => {
    it('draws them only through the components', () => {
        const own = new Set(['components/shared/PageEmpty.tsx', 'components/shared/FailLine.tsx']);
        const by = scripts()
            .filter((s) => !own.has(s.file))
            .filter((s) => /zenith-(pempty__|fail\b)/.test(s.text))
            .map((s) => s.file);
        expect(by).toEqual([]);
    });

    it('leaves no family of its own behind', () => {
        const old = /\.zenith-(empty-state|loading)\b|__empty-(title|hint)\b|\.zenith-tempty__/;
        const left = sheets.filter((s) => old.test(s.text)).map((s) => s.file);
        expect(left).toEqual([]);
    });
});
