/**
 * Zenith's logo as dots: the mark «Horizon» on 32×32 cells, lit from the top
 * left, in the manner of the author's avatar and the saifun.space logo.
 *
 * The About page draws these on a canvas and `docs/images/logo.svg` holds the
 * same circles for the README. tests/brandIcon.test.ts keeps the two equal:
 * change a cell, and the file is the output of `logoSvg()`.
 */

export const LOGO_SIZE = 32;

/** The tile's colour. */
export const LOGO_TILE = '#111111';

/** How lit each cell is, `1`–`f`; a point is a cell with nothing in it. */
export const LOGO_ROWS: readonly string[] = [
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
    '.............cccba9.............',
    '..........cdddddcba985..........',
    '.........deeeeeddcba975.........',
    '........defffeeddcba9875........',
    '.......deffffeeddcba98753.......',
    '......cefffffeeddcba987643......',
    '......deffffeeedccba987643......',
    '......deeeeeeeddcbba987543......',
    '.....bdeeeeeeddccba99865433.....',
    '.....bddeeedddccbba98765333.....',
    '.....bcddddddccbba987654333.....',
    '................................',
    '3679bcdeefffffffffeedccba9876432',
    '23455667778888887777766554433221',
    '................................',
    '................................',
    '...3568..abbbbbbbbaa9.876.432...',
    '................................',
    '................................',
    '.....245677.88888..7765.421.....',
    '................................',
    '................................',
    '........23456.666665.421........',
    '................................',
    '................................',
    '................................',
];

/** The first row that is not the sun: the horizon. */
export const LOGO_HORIZON = 18;

export interface LogoDot {
    /** Column and row of the cell. */
    x: number;
    y: number;
    /** Radius, in cells. */
    r: number;
    /** Strength of the white, 0–1. */
    a: number;
}

export const LOGO_DOTS: readonly LogoDot[] = LOGO_ROWS.flatMap((row, y) =>
    [...row].flatMap((cell, x) => {
        if (cell === '.') return [];
        const lit = parseInt(cell, 16) / 15;
        return [{ x, y, r: 0.12 + 0.36 * lit, a: 0.26 + 0.74 * lit }];
    })
);

/** Two decimals, without the trailing zeros. */
const short = (n: number): string => String(Math.round(n * 100) / 100);

/** The logo as a file: `docs/images/logo.svg`. */
export function logoSvg(): string {
    const dots = LOGO_DOTS.map(
        (d) =>
            `<circle cx="${d.x + 0.5}" cy="${d.y + 0.5}" r="${short(d.r)}" opacity="${short(d.a)}"/>`
    ).join('');
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOGO_SIZE} ${LOGO_SIZE}" ` +
        `width="120" height="120" role="img" aria-label="Zenith">` +
        `<rect width="${LOGO_SIZE}" height="${LOGO_SIZE}" rx="7" fill="${LOGO_TILE}"/>` +
        `<g fill="#ffffff">${dots}</g></svg>\n`
    );
}
