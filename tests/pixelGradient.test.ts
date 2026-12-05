import { describe, it, expect } from 'vitest';
import {
    PIXEL_COLS,
    PIXEL_ROWS,
    pixelGradientPixels,
    pixelLight,
} from '../src/modules/dashboard/pixelGradient';
import {
    backgroundClasses,
    backgroundStyle,
    type DashboardBgSettings,
} from '../src/modules/dashboard/dashboardBackground';

const at = (px: Uint8ClampedArray, x: number, y: number) => px[(y * PIXEL_COLS + x) * 4];

/** The mean grey of a square of blocks: one block alone is dithered. */
const mean = (px: Uint8ClampedArray, x0: number, y0: number, size = 8) => {
    let sum = 0;
    for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) sum += at(px, x, y);
    return sum / (size * size);
};

describe('pixel gradient', () => {
    it('is one opaque grey per block, the size it is drawn at', () => {
        const px = pixelGradientPixels('dark');
        expect(px.length).toBe(PIXEL_COLS * PIXEL_ROWS * 4);
        for (let i = 0; i < px.length; i += 4) {
            expect(px[i + 3]).toBe(255);
            expect(px[i]).toBe(px[i + 1]);
            expect(Math.abs(px[i + 2] - px[i])).toBeLessThanOrEqual(1);
        }
    });

    it('is lit from the top left', () => {
        expect(pixelLight(PIXEL_COLS * 0.16, PIXEL_ROWS * 0.1)).toBeGreaterThan(
            pixelLight(PIXEL_COLS * 0.6, PIXEL_ROWS * 0.6)
        );
        const dark = pixelGradientPixels('dark');
        expect(mean(dark, 8, 0)).toBeGreaterThan(mean(dark, 48, 30) + 40);
    });

    it('is pale in a light theme, and lit to white where the light is', () => {
        const light = pixelGradientPixels('light');
        const dark = pixelGradientPixels('dark');
        expect(mean(light, 48, 30)).toBeGreaterThan(190);
        expect(mean(dark, 48, 30)).toBeLessThan(70);
        expect(mean(light, 8, 0)).toBeGreaterThan(mean(light, 48, 30) + 15);
    });

    it('steps the gradient and dithers across the steps', () => {
        const px = pixelGradientPixels('dark');
        const greys = new Set<number>();
        for (let i = 0; i < px.length; i += 4) greys.add(px[i]);
        // Stepped: a handful of greys, not a smooth ramp of them.
        expect(greys.size).toBeLessThanOrEqual(12);
        expect(greys.size).toBeGreaterThanOrEqual(6);
        // Dithered: somewhere a block differs from the one beside it.
        let changes = 0;
        for (let x = 1; x < PIXEL_COLS; x++) if (at(px, x, 20) !== at(px, x - 1, 20)) changes++;
        expect(changes).toBeGreaterThan(4);
    });

    it('is drawn the same every time', () => {
        expect(pixelGradientPixels('dark')).toEqual(pixelGradientPixels('dark'));
    });
});

describe('the pixels as a wallpaper', () => {
    const pixels: DashboardBgSettings = {
        dashboardBgSource: 'pixel',
        dashboardBgUrl: 'https://example.com/ignored.jpg',
        dashboardBgPath: '',
        dashboardBgFit: 'tile',
        dashboardBgDim: 30,
        dashboardBgBlur: 8,
        dashboardCardOpacity: 72,
        dashboardBgMobile: true,
    };
    const resolve = (path: string) => `app://local/${path}`;
    const image = 'data:image/png;base64,iVBORw0KGgo=';

    it('shows the drawn image, filling the pane, enlarged block by block', () => {
        const style = backgroundStyle(pixels, resolve, image) as Record<string, string>;
        expect(style['--zenith-dash-bg']).toBe(`url("${image}")`);
        // Whatever fit and address the other sources were left with.
        expect(style['--zenith-dash-bg-size']).toBe('cover');
        expect(style['--zenith-dash-bg-repeat']).toBe('no-repeat');
        expect(style['--zenith-dash-bg-render']).toBe('pixelated');
        expect(style['--zenith-dash-bg-dim']).toBe('0.3');
    });

    it('is no wallpaper while there is nothing drawn', () => {
        expect(backgroundStyle(pixels, resolve)).toBeNull();
    });

    it('is never blurred', () => {
        expect(backgroundClasses(pixels, true)).not.toContain('has-bg-blur');
    });

    it('leaves a photograph smoothed', () => {
        const photo = backgroundStyle(
            { ...pixels, dashboardBgSource: 'url' },
            resolve,
            image
        ) as Record<string, string>;
        expect(photo['--zenith-dash-bg-render']).toBeUndefined();
        expect(photo['--zenith-dash-bg']).toContain('example.com');
    });
});
