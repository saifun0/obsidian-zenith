import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, resolve } from 'path';

/**
 * Zenith runs only its own code.
 *
 * The public API gives other plugins a way in that is calls, never code: a
 * companion's callbacks run in its own plugin, and Zenith evaluates nothing
 * it is handed. The directory's review treats the alternatives as errors —
 * `new Function`, `eval`, a `<style>` or `<link>` made at runtime — and this
 * keeps any of them from coming back, whatever the reason.
 */

const ROOT = resolve(__dirname, '..', 'src');

function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return files(path);
        return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
}

/** Comments may name what they warn against; code may not use it. */
const stripComments = (src: string) =>
    src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const FORBIDDEN: Array<[string, RegExp]> = [
    ['new Function', /\bnew\s+Function\s*\(/],
    ['Function via a lookup', /\[\s*['"`]Function['"`]\s*\]/],
    ['eval', /(^|[^.\w])eval\s*\(/],
    ['a string timer', /\bset(?:Timeout|Interval)\s*\(\s*['"`]/],
    ['a runtime <style> or <link>', /create(?:El|Element)\s*\(\s*['"`](?:style|link)['"`]/],
    ['an import of a blob', /import\s*\(\s*(?:URL\.createObjectURL|['"`]blob:)/],
];

describe('Zenith runs only its own code', () => {
    const sources = files(ROOT).map((path) => ({
        path: relative(ROOT, path),
        code: stripComments(readFileSync(path, 'utf8')),
    }));

    it('reads the whole tree', () => {
        expect(sources.length).toBeGreaterThan(100);
    });

    for (const [what, pattern] of FORBIDDEN) {
        it(`has no ${what}`, () => {
            expect(sources.filter((s) => pattern.test(s.code)).map((s) => s.path)).toEqual([]);
        });
    }
});
