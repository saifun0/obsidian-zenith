/**
 * The "Pixels" wallpaper: a monochrome gradient drawn large and blocky.
 *
 * The palette is saifun.space's — graphite, silver and a white highlight on a
 * near-black ground in a dark theme; in a light one, the avatar's pale grey
 * lit to white. A light stands at the top left and a grey glow at the bottom
 * right, as on the site's backdrop, and the steps between greys are crossed
 * with an ordered (Bayer) dither, so the gradient reads as pixels rather than
 * as a blur.
 *
 * Drawn small — one canvas pixel to a block — and enlarged by the browser
 * with `image-rendering: pixelated`. It is made once per theme and kept: it
 * depends on nothing else.
 */

export type PixelTheme = 'dark' | 'light';

/** Blocks across and down. `cover` keeps them square on any pane. */
export const PIXEL_COLS = 80;
export const PIXEL_ROWS = 50;

/** How many greys the gradient is stepped into. */
const LEVELS = 12;

/** The 4×4 Bayer matrix: the order in which a block crosses to the next grey. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Stop = [at: number, grey: number];

/** From the ground to the brightest the light reaches. */
const RAMPS: Record<PixelTheme, Stop[]> = {
    // #0c0c0d → #2e2e2e → #555 → #9a9a9a → #e2e2e2: the site's lit sphere.
    dark: [
        [0, 0x0c],
        [0.3, 0x2e],
        [0.55, 0x55],
        [0.8, 0x9a],
        [1, 0xe2],
    ],
    // The avatar's pale ground, lit to white: the light is still the light.
    light: [
        [0, 0xc4],
        [0.3, 0xd6],
        [0.6, 0xe6],
        [1, 0xfb],
    ],
};

function grey(theme: PixelTheme, t: number): number {
    const ramp = RAMPS[theme];
    for (let i = 1; i < ramp.length; i++) {
        const [at, g] = ramp[i];
        const [from, g0] = ramp[i - 1];
        if (t <= at) return Math.round(g0 + ((g - g0) * (t - from)) / (at - from));
    }
    return ramp[ramp.length - 1][1];
}

/** A soft round light: 1 at its centre, nothing past its radius. */
function glow(x: number, y: number, cx: number, cy: number, r: number, power: number): number {
    const f = 1 - Math.hypot(x - cx, y - cy) / r;
    return f > 0 ? Math.pow(f, power) : 0;
}

/** How lit a block is, 0–1, before it is stepped. Units are blocks. */
export function pixelLight(x: number, y: number, cols = PIXEL_COLS, rows = PIXEL_ROWS): number {
    // How far along the diagonal from the top left, 0–1.
    const across = (x / cols + y / rows) / 2;
    const v =
        // The key light, high on the left: a bright core in a wide halo.
        0.55 * glow(x, y, cols * 0.14, rows * 0.08, cols * 0.42, 1.6) +
        0.45 * glow(x, y, cols * 0.14, rows * 0.08, cols * 1.05, 1.4) +
        // The grey glow it answers, low on the right.
        0.32 * glow(x, y, cols * 0.96, rows * 1.05, cols * 0.5, 1.5) +
        // The fall from one corner to the other, so no part is a flat field.
        0.16 * (1 - across);
    return Math.min(1, Math.max(0, v));
}

/** The image as RGBA bytes, `cols × rows`, ready for `ImageData`. */
export function pixelGradientPixels(
    theme: PixelTheme,
    cols = PIXEL_COLS,
    rows = PIXEL_ROWS
): Uint8ClampedArray {
    const out = new Uint8ClampedArray(cols * rows * 4);
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
            const step = Math.min(
                LEVELS - 1,
                Math.floor(pixelLight(x, y, cols, rows) * (LEVELS - 1) + threshold)
            );
            const g = grey(theme, step / (LEVELS - 1));
            const i = (y * cols + x) * 4;
            out[i] = g;
            out[i + 1] = g;
            // The site's greys lean a hair blue in the dark (#0c0c0d).
            out[i + 2] = theme === 'dark' ? Math.min(255, g + 1) : g;
            out[i + 3] = 255;
        }
    }
    return out;
}

const cache = new Map<PixelTheme, string>();

/** The image as a `data:` address, or empty where there is no canvas to draw it. */
export function pixelGradientImage(theme: PixelTheme): string {
    const hit = cache.get(theme);
    if (hit !== undefined) return hit;
    let url = '';
    try {
        const canvas = createEl('canvas');
        canvas.width = PIXEL_COLS;
        canvas.height = PIXEL_ROWS;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            const image = ctx.createImageData(PIXEL_COLS, PIXEL_ROWS);
            image.data.set(pixelGradientPixels(theme));
            ctx.putImageData(image, 0, 0);
            url = canvas.toDataURL('image/png');
        }
    } catch {
        url = '';
    }
    if (url) cache.set(theme, url);
    return url;
}
