import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICON_SHAPES, ZENITH_ICON, registerZenithIcon } from '../src/core/brandIcon';
import { LOGO_DOTS, LOGO_ROWS, LOGO_SIZE, logoSvg } from '../src/core/brandPixels';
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

describe("Zenith's own icon", () => {
    registerZenithIcon();
    const drawing = mockAddedIcons.get(ZENITH_ICON) ?? '';

    it('is registered with Obsidian under its id', () => {
        expect(drawing).toContain(ICON_SHAPES);
    });

    it('is a sun over three lines', () => {
        expect(drawing.match(/<path /g)).toHaveLength(1);
        expect(drawing.match(/<rect /g)).toHaveLength(3);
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

    it('is the only mark drawn: the earlier ones are gone from every view', () => {
        // The settings header drew its own copy of the first mark and was missed
        // when the ribbon's changed. The ring's arc, its Z, and the cut stone.
        const old = /8.74 2.54|M8.5 8.5h7|M12 8.4/;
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
    it('is the same dots in the README and on the About page', () => {
        expect(read('logo.svg')).toBe(logoSvg());
    });

    it('fills its 32×32 tile', () => {
        expect(LOGO_ROWS).toHaveLength(LOGO_SIZE);
        for (const row of LOGO_ROWS) expect(row).toMatch(/^[.1-9a-f]{32}$/);
    });

    it('keeps every dot inside its cell', () => {
        for (const d of LOGO_DOTS) {
            expect(d.r).toBeLessThanOrEqual(0.5);
            expect(d.a).toBeLessThanOrEqual(1);
        }
    });
});
