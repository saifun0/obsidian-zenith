import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICON_SHAPES, ZENITH_ICON, registerZenithIcon } from '../src/core/brandIcon';
import { LOGO_PATHS, LOGO_TILE } from '../src/core/brandPixels';
import { mockAddedIcons } from './mocks/obsidian';

/**
 * Zenith's mark lives in four places: the ribbon (src/core/brandIcon.ts), the
 * docs' one-colour icon (docs/images/icon.svg), the logo the README shows
 * (docs/images/logo.svg) and the same logo drawn by the About page
 * (src/core/brandPixels.ts). These keep the pairs equal — one changed and not
 * its twin fails here.
 */

const IMAGES = join(__dirname, '..', 'docs', 'images');
const read = (name: string) => readFileSync(join(IMAGES, name), 'utf8');

/** Every `d` in an SVG, as written. */
const pathData = (svg: string): string[] => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

describe("Zenith's own icon", () => {
    registerZenithIcon();
    const drawing = mockAddedIcons.get(ZENITH_ICON) ?? '';

    it('is registered with Obsidian under its id', () => {
        expect(drawing).toContain(ICON_SHAPES);
    });

    it('is a ball over a stone with its lit facet', () => {
        expect(drawing.match(/<circle /g)).toHaveLength(1);
        expect(drawing.match(/<path /g)).toHaveLength(2);
    });

    it('is filled in the theme colour, with nothing for a stroke width to thicken', () => {
        expect(drawing).toContain('fill="currentColor"');
        expect(drawing).toContain('stroke="none"');
        expect(drawing).not.toContain('stroke-width');
    });

    it('fits the box Obsidian gives a registered icon', () => {
        // Drawn on 24 units and scaled to 100.
        expect(drawing).toContain('scale(4.16667)');
        expect(24 * 4.16667).toBeCloseTo(100, 2);
        for (const n of ICON_SHAPES.match(/\d+(\.\d+)?/g) ?? []) {
            expect(Number(n)).toBeLessThanOrEqual(24);
        }
    });

    it('carries no aria-label, which Obsidian cannot take on an SVG', () => {
        expect(drawing).not.toContain('aria-label=');
    });

    it('is the only mark drawn: the ring-and-Z one is gone from every view', () => {
        // The settings header drew its own copy of the old mark and was missed
        // when the ribbon's changed. Its ring's arc and its Z, wherever they are.
        const old = /8.74 2.54|M8.5 8.5h7/;
        const sources = (dir: string): string[] =>
            readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
                e.isDirectory()
                    ? sources(join(dir, e.name))
                    : /.tsx?$/.test(e.name)
                      ? [join(dir, e.name)]
                      : []
            );
        const stale = sources(join(__dirname, '..', 'src')).filter((f) =>
            old.test(readFileSync(f, 'utf8'))
        );
        expect(stale).toEqual([]);
    });

    it('is the drawing in docs/images/icon.svg', () => {
        expect(read('icon.svg').replace(/\s+/g, '')).toContain(ICON_SHAPES.replace(/\s+/g, ''));
    });
});

describe("Zenith's logo", () => {
    it('is the same cells in the README and on the About page', () => {
        const logo = read('logo.svg');
        expect(logo).toContain(`fill="${LOGO_TILE}"`);
        expect(pathData(logo)).toEqual(LOGO_PATHS.map(([, d]) => d));
        expect(logo.match(/fill="(#[0-9a-f]{6})" d=/g)?.map((m) => m.slice(6, 13))).toEqual(
            LOGO_PATHS.map(([fill]) => fill)
        );
    });

    it('is drawn in greys only, as the avatar is', () => {
        for (const [fill] of LOGO_PATHS) expect(fill).toMatch(/^#([0-9a-f]{2})\1\1$/);
    });

    it('stays inside its 32×32 tile', () => {
        for (const [, d] of LOGO_PATHS) {
            for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
                expect(Number(m[1]) + Number(m[3])).toBeLessThanOrEqual(32);
                expect(Number(m[2])).toBeLessThan(32);
            }
        }
    });
});
