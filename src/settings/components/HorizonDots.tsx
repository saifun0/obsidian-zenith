import React, { useEffect, useRef } from 'react';
import { LOGO_DOTS, LOGO_HORIZON, LOGO_SIZE } from '../../core/brandPixels';

/** Distance between the dots of the background grid. */
const GAP = 16;
/** How far the light round the pointer reaches. */
const GLOW = 96;
/** Below this width the logo stands over the text instead of beside it. About.css has the same number. */
const NARROW = 600;

interface Dot {
    x: number;
    y: number;
    r: number;
    a: number;
    /** What the dot belongs to: each appears in its own way. */
    part: 'grid' | 'sun' | 'line';
    /** When a line's dot starts to appear, ms. */
    from: number;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

function layout(width: number, height: number, mirrored: boolean) {
    const narrow = width < NARROW;
    const cell = narrow ? 6 : 8;
    const size = LOGO_SIZE * cell;
    const left = narrow ? (width - size) / 2 : mirrored ? 26 : width - size - 26;
    const top = narrow ? 14 : (height - size) / 2;
    const dots: Dot[] = [];

    for (let y = GAP / 2; y < height; y += GAP)
        for (let x = GAP / 2; x < width; x += GAP) {
            // Stronger towards the edges, uneven, and gone where the logo stands.
            const edge = Math.max(Math.abs(x / width - 0.5), Math.abs(y / height - 0.5)) * 2;
            const wave =
                0.5 + 0.5 * Math.sin(x * 0.021 + y * 0.034) * Math.cos(y * 0.017 - x * 0.011);
            const away = Math.hypot(((x - left) / cell - 16) / 15, ((y - top) / cell - 17) / 17);
            const a = (0.06 + 0.34 * edge ** 3 * wave) * clamp((away - 0.75) * 2.4);
            if (a > 0) dots.push({ x, y, r: 0.7, a, part: 'grid', from: 0 });
        }

    for (const d of LOGO_DOTS) {
        const off = Math.abs(d.x - (LOGO_SIZE - 1) / 2);
        const sun = d.y < LOGO_HORIZON - 1;
        dots.push({
            x: left + (d.x + 0.5) * cell,
            y: top + (d.y + 0.5) * cell,
            r: d.r * cell,
            a: d.a,
            part: sun ? 'sun' : 'line',
            // The horizon opens from its middle; the reflections follow it down.
            from: d.y < LOGO_HORIZON + 2 ? off * 34 : 900 + (d.y - 22) * 95 + off * 30,
        });
    }
    return { dots, cell, horizon: top + (LOGO_HORIZON - 0.5) * cell };
}

/**
 * The picture on the About page: a grid of dots, and in it the mark — the sun
 * rises over its horizon once, when the page opens, and the dots near the
 * pointer light up.
 *
 * Nothing runs once it has come to rest. With motion switched off the picture
 * is drawn finished and stays still.
 */
export const HorizonDots: React.FC = () => {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        const card = canvas?.parentElement;
        const g = canvas?.getContext('2d');
        if (!canvas || !card || !g) return;
        // Settings may be open in a window of their own.
        const win = canvas.ownerDocument.defaultView ?? window;
        const still = canvas.ownerDocument.body.classList.contains('zenith-no-motion');

        let width = 0;
        let height = 0;
        let picture = layout(0, 0, false);
        let started = 0;
        let frame = 0;
        const light = { x: 0, y: 0, toX: 0, toY: 0, on: 0, to: 0 };

        const draw = (now: number) => {
            frame = 0;
            started ||= now;
            const t = still ? Infinity : now - started;
            const risen = 0.5 - 0.5 * Math.cos(Math.PI * clamp((t - 350) / 1700));
            light.x += (light.toX - light.x) * 0.18;
            light.y += (light.toY - light.y) * 0.18;
            light.on += (light.to - light.on) * 0.12;

            g.clearRect(0, 0, width, height);
            g.fillStyle = '#ffffff';
            const { cell, horizon } = picture;
            for (const d of picture.dots) {
                const logo = d.part !== 'grid';
                const y = d.part === 'sun' ? d.y + (1 - risen) * 11 * cell : d.y;
                // Under the horizon the sun is not there yet.
                const above = d.part === 'sun' ? clamp((horizon - y) / cell) : 1;
                if (!above) continue;
                const p = d.part === 'line' ? clamp((t - d.from) / 900) : 1;
                const shown = p * p * (3 - 2 * p);
                const lit = light.on * clamp(1 - Math.hypot(d.x - light.x, d.y - light.y) / GLOW);
                g.globalAlpha = Math.min(1, d.a * shown + lit * (logo ? 0.25 : 0.5)) * above;
                g.beginPath();
                const grown = (logo ? 0.4 + 0.6 * shown : 1) * (1 + lit * (logo ? 0.22 : 1.1));
                g.arc(d.x, y, d.r * grown, 0, Math.PI * 2);
                g.fill();
            }
            if (
                t < 3000 ||
                Math.abs(light.to - light.on) > 0.01 ||
                (light.to && Math.hypot(light.toX - light.x, light.toY - light.y) > 0.4)
            )
                frame = win.requestAnimationFrame(draw);
        };
        const run = () => {
            frame ||= win.requestAnimationFrame(draw);
        };

        const fit = () => {
            const w = canvas.offsetWidth;
            const h = canvas.offsetHeight;
            if (!w || !h || (w === width && h === height)) return;
            width = w;
            height = h;
            const ratio = Math.max(2, win.devicePixelRatio || 1);
            canvas.width = w * ratio;
            canvas.height = h * ratio;
            g.setTransform(ratio, 0, 0, ratio, 0, 0);
            picture = layout(w, h, win.getComputedStyle(canvas).direction === 'rtl');
            run();
        };

        const move = (e: PointerEvent) => {
            const box = canvas.getBoundingClientRect();
            light.toX = e.clientX - box.left;
            light.toY = e.clientY - box.top;
            if (light.on < 0.02) {
                light.x = light.toX;
                light.y = light.toY;
            }
            light.to = 1;
            run();
        };
        const leave = () => {
            light.to = 0;
            run();
        };

        const watcher = new ResizeObserver(fit);
        watcher.observe(canvas);
        if (!still) {
            card.addEventListener('pointermove', move);
            card.addEventListener('pointerleave', leave);
            card.addEventListener('pointercancel', leave);
        }
        return () => {
            watcher.disconnect();
            card.removeEventListener('pointermove', move);
            card.removeEventListener('pointerleave', leave);
            card.removeEventListener('pointercancel', leave);
            if (frame) win.cancelAnimationFrame(frame);
        };
    }, []);

    return <canvas ref={ref} className="zenith-about__dots" aria-hidden="true" />;
};
