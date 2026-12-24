import type ZenithPlugin from '../main';
import { useZenithStore } from '../store';
import type { ZenithSettings } from '../store/settingsSlice';

/**
 * Keeping Zenith's views out from under a phone's own chrome.
 *
 * On a phone the top of the screen belongs to the camera and the status bar,
 * and the bottom to Obsidian's buttons and the gesture bar. Where a view
 * reaches under either — a theme that hides the view header, a navbar that
 * floats over the pane, a phone whose cut-out Obsidian does not step around —
 * its first card sits under the camera and its last under the buttons, and the
 * last one cannot even be scrolled clear.
 *
 * A fixed padding would be wrong on every phone but one, and doubled wherever
 * Obsidian already keeps the view clear. So the covered bands are measured —
 * the safe-area insets Obsidian and the WebView report, the bottom of a view
 * header that overlaps its own content, the top of the navbar — and each view
 * is given exactly the part of them it lies under: nothing, usually, on a
 * layout that already fits. Where the measurement is wrong for a phone, the
 * bands can be set by hand (Appearance → Phone), for portrait.
 *
 * Views get `--zenith-inset-top` / `--zenith-inset-bottom`, which each view's
 * own root adds to its padding. Padding inside the scroll, not a frame round
 * it: the view opens clear of the chrome, and what scrolls past goes on under
 * it, seen round Obsidian's buttons rather than cut off at a band.
 *
 * The bars stay where they are while a view scrolls. They used to slide away
 * with it, as they do in a note under Obsidian's "Full screen"; a view is
 * worked in rather than read, and its menu should not have to be scrolled back
 * for. A header that is away all the same — hidden by a note a moment ago — is
 * not measured: where it slid to is not where it covers.
 *
 * With Obsidian's native interface (1.16, `has-native-chrome`) the system draws
 * the header and the bottom bar over the WebView. The elements that stood for
 * them are laid out still but no longer the size of what is seen, so the edges
 * are taken from the variables Obsidian fills with the bars' real metrics.
 *
 * The settings page gets `--zenith-inset-top` too: Obsidian floats its back
 * button, title and close button over the settings' scroll area, below the
 * status bar, so what covers its top is measured from those
 * (`SettingsApp.css`). The native interface opens the settings as a sheet, a
 * document of its own with a header the system draws; the page hands its
 * element over (`watchSettings`), as no search of the main document finds it.
 * Overlays drawn over everything — dialogs, sheets, the lightbox — only need
 * the system's bands, and read `--zenith-safe-top` / `--zenith-safe-bottom`
 * from `body`.
 */

/** Heights, in px, covered at the top and at the bottom of the screen. */
export interface Bands {
    top: number;
    bottom: number;
}

/** How much of a box lying at `box.top`…`box.bottom` the covered bands hide. */
export function overlap(
    box: { top: number; bottom: number },
    screenHeight: number,
    covered: Bands
): Bands {
    return {
        top: Math.max(0, Math.round(covered.top - box.top)),
        bottom: Math.max(0, Math.round(box.bottom - (screenHeight - covered.bottom))),
    };
}

/**
 * How far Obsidian's bottom bar reaches up from the screen's bottom edge.
 *
 * `box` is its element's, or null when there is none on the page: a tablet, a
 * keyboard up in its place. `native` is what the system's own bar covers, when
 * that is what is drawn over the element.
 */
export function barHeight(
    screenHeight: number,
    box: { top: number; height: number } | null,
    native: number | null
): number {
    if (!box || box.height <= 0) return 0;
    return Math.max(0, Math.round(native ?? screenHeight - box.top));
}

/** What was measured, for the settings readout and the device check. */
export interface InsetReading {
    /** The system's bands: the cut-out and status bar, the gesture bar. */
    system: Bands;
    /** Height of Obsidian's navbar from the screen's bottom edge; 0 when absent. */
    navbar: number;
    /** Whether the bands in force were set by hand. */
    manual: boolean;
    /** The largest inset any open Zenith view, or the settings page, was given. */
    applied: Bands;
}

const VIEW_SELECTOR = '.workspace-leaf-content > .view-content.zenith-root';
/** Obsidian's navbar; not in the published typings. */
interface MobileNavbar {
    hiddenForKeyboard?: boolean;
    restoreNavigation?: () => void;
}

/** Portrait: the only orientation the hand-set bands are meant for. */
const portrait = () => window.innerHeight >= window.innerWidth;

const visible = (el: Element | null): el is HTMLElement => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};

/**
 * The lowest edge of anything Obsidian floats over the top of `el` — in the
 * settings modal on a phone, its back button, title and close button.
 *
 * Found by position rather than by class name, since those names are
 * Obsidian's to change: small things in the same modal, outside `el`, lying
 * across its top in the upper part of the screen. Anything tall is a panel,
 * not a button, and is left out. So is anything drawn under `el`: Obsidian
 * keeps the list of settings on the page beneath the one that is open, and a
 * row of it, wherever the list was scrolled to, covers nothing.
 */
export function floatingChromeBottom(el: HTMLElement, screenHeight: number): number {
    const root = el.closest('.modal-container') ?? el.closest('.modal');
    if (!root) return 0;
    const box = el.getBoundingClientRect();
    let bottom = 0;
    root.querySelectorAll<HTMLElement>('*').forEach((node) => {
        if (el.contains(node) || node.contains(el)) return;
        const r = node.getBoundingClientRect();
        if (!r.width || !r.height || r.height > 160) return;
        if (r.top > screenHeight * 0.3 || r.bottom <= box.top || r.bottom <= bottom) return;
        if (r.right <= box.left || r.left >= box.right) return;
        if (getComputedStyle(node).visibility === 'hidden') return;
        if (!drawnOver(node, r, el, box)) return;
        bottom = r.bottom;
    });
    return bottom;
}

/** Whether `node` is drawn over `el` where the two meet. */
function drawnOver(node: HTMLElement, r: DOMRect, el: HTMLElement, box: DOMRect): boolean {
    const x = (Math.max(r.left, box.left) + Math.min(r.right, box.right)) / 2;
    const y = (Math.max(r.top, box.top) + Math.min(r.bottom, box.bottom)) / 2;
    const stack = node.ownerDocument.elementsFromPoint(x, y);
    const at = stack.indexOf(node);
    return at >= 0 && at < stack.findIndex((n) => el.contains(n));
}

export class MobileInsets {
    private probe: HTMLElement | null = null;
    /** The settings pages now open, each in whichever document it is shown. */
    private settings = new Set<HTMLElement>();
    private bodyWatch: MutationObserver | null = null;
    private frame = 0;
    private settling = 0;
    private observer: ResizeObserver | null = null;
    private observed = new Set<Element>();
    private disposers: Array<() => void> = [];
    private listeners = new Set<() => void>();
    reading: InsetReading = {
        system: { top: 0, bottom: 0 },
        navbar: 0,
        manual: false,
        applied: { top: 0, bottom: 0 },
    };

    constructor(private readonly plugin: ZenithPlugin) {}

    start(): void {
        // The system's bands, read through an element rather than parsed:
        // Obsidian sets `--safe-area-inset-*` itself where the WebView's own
        // `env()` reports nothing (Android), and the larger of the two is the
        // one that is true.
        const probe = document.body.createDiv({ cls: 'zenith-inset-probe' });
        probe.setAttribute('aria-hidden', 'true');
        this.probe = probe;

        // Now, and once more when nothing is moving: the header and the buttons
        // slide to their places, and an edge caught on the way is nowhere's.
        const refresh = () => {
            this.schedule();
            this.settle();
        };
        window.addEventListener('resize', refresh);
        window.addEventListener('orientationchange', refresh);
        this.disposers.push(() => {
            window.removeEventListener('resize', refresh);
            window.removeEventListener('orientationchange', refresh);
        });
        const { workspace } = this.plugin.app;
        const refs = [
            workspace.on('layout-change', refresh),
            workspace.on('resize', refresh),
            workspace.on('active-leaf-change', refresh),
        ];
        this.disposers.push(() => refs.forEach((ref) => workspace.offref(ref)));
        this.disposers.push(
            useZenithStore.subscribe(
                (s) =>
                    `${s.settings.mobileInsets}|${s.settings.mobileInsetTop}|${s.settings.mobileInsetBottom}`,
                refresh
            )
        );
        if (typeof ResizeObserver !== 'undefined') this.observer = new ResizeObserver(refresh);
        // The native interface switched on or off, a header back from a note
        // that had hidden it, a phone unfolded: all are classes on the body,
        // and all of them set the bars moving.
        this.bodyWatch = new MutationObserver(() => {
            if (document.body.hasClass('is-hidden-nav')) this.schedule();
            this.settle();
        });
        this.bodyWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        // Obsidian's chrome settles after the plugin loads.
        workspace.onLayoutReady(refresh);
        refresh();
    }

    stop(): void {
        window.cancelAnimationFrame(this.frame);
        window.clearTimeout(this.settling);
        this.disposers.forEach((d) => d());
        this.disposers = [];
        this.observer?.disconnect();
        this.observer = null;
        this.observed.clear();
        this.bodyWatch?.disconnect();
        this.bodyWatch = null;
        this.probe?.remove();
        this.probe = null;
        document.body.style.removeProperty('--zenith-safe-top');
        document.body.style.removeProperty('--zenith-safe-bottom');
        document.querySelectorAll<HTMLElement>(VIEW_SELECTOR).forEach((el) => {
            el.style.removeProperty('--zenith-inset-top');
            el.style.removeProperty('--zenith-inset-bottom');
        });
        this.settings.forEach((el) => el.style.removeProperty('--zenith-inset-top'));
        this.settings.clear();
    }

    /** Re-read on every change, once a frame at most. */
    schedule(): void {
        window.cancelAnimationFrame(this.frame);
        this.frame = window.requestAnimationFrame(() => this.measure());
    }

    /** Re-read once the bars' own transitions, 300ms at the longest, are over. */
    private settle(): void {
        window.clearTimeout(this.settling);
        this.settling = window.setTimeout(() => this.schedule(), 400);
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private watch(el: Element): void {
        if (!this.observer || this.observed.has(el)) return;
        this.observed.add(el);
        this.observer.observe(el);
    }

    /** Keep the settings page's first row clear of the header, until told to stop. */
    watchSettings(el: HTMLElement): () => void {
        this.settings.add(el);
        this.schedule();
        this.settle();
        return () => this.settings.delete(el);
    }

    /** What covers the top of the settings page `el`, in its own window. */
    private settingsTop(el: HTMLElement, screenTop: number): number {
        const { body, defaultView } = el.ownerDocument;
        const height = (defaultView ?? window).innerHeight;
        const floating = floatingChromeBottom(el, height);
        if (!body.classList.contains('is-native-sheet')) return Math.max(screenTop, floating);
        // The status bar is above the sheet, and the header is the system's.
        const header = getComputedStyle(body).getPropertyValue('--native-sheet-header-height');
        return Math.max(parseFloat(header) || 0, floating);
    }

    /**
     * Undo a hiding a note left behind, now that a Zenith view is in front.
     * Obsidian's own reason to hide them — a keyboard up in landscape — stands.
     */
    private bringBarsBack(): void {
        const { app } = this.plugin;
        const { mobileNavbar } = app as unknown as { mobileNavbar?: MobileNavbar };
        const type = app.workspace.getMostRecentLeaf()?.view.getViewType();
        if (!type?.startsWith('zenith-') || mobileNavbar?.hiddenForKeyboard) return;
        mobileNavbar?.restoreNavigation?.();
    }

    private measure(): void {
        const probe = this.probe;
        if (!probe) return;
        // Header and navbar slid away: measured now, they would cover nothing,
        // and every view would jump up by their height.
        if (document.body.hasClass('is-hidden-nav')) {
            this.bringBarsBack();
            return;
        }
        const settings: ZenithSettings = useZenithStore.getState().settings;
        const height = window.innerHeight;

        const style = getComputedStyle(probe);
        const system = {
            top: parseFloat(style.paddingTop) || 0,
            bottom: parseFloat(style.paddingBottom) || 0,
        };
        // The system's own bars, where Obsidian has them drawn (base.css).
        const nativeOn = document.body.hasClass('has-native-chrome');
        const native = nativeOn
            ? {
                  top: parseFloat(style.borderTopWidth) || 0,
                  bottom: parseFloat(style.borderBottomWidth) || 0,
              }
            : null;

        const navbarEl = document.querySelector('.mobile-navbar');
        const navbar = barHeight(
            height,
            navbarEl && (native || visible(navbarEl)) ? navbarEl.getBoundingClientRect() : null,
            native && native.bottom
        );
        if (navbarEl) this.watch(navbarEl);

        const manual = settings.mobileInsets === 'manual' && portrait();
        const screen: Bands = manual
            ? { top: settings.mobileInsetTop, bottom: settings.mobileInsetBottom }
            : { top: system.top, bottom: Math.max(system.bottom, navbar) };

        // Overlays sit over Obsidian's navbar, so only the system's bottom band
        // is theirs to avoid; hand-set bands stand for the whole of it.
        document.body.style.setProperty('--zenith-safe-top', `${Math.round(screen.top)}px`);
        document.body.style.setProperty(
            '--zenith-safe-bottom',
            `${Math.round(manual ? screen.bottom : system.bottom)}px`
        );

        const applied: Bands = { top: 0, bottom: 0 };
        document.querySelectorAll<HTMLElement>(VIEW_SELECTOR).forEach((el) => {
            this.watch(el);
            if (!visible(el)) return;
            const box = el.getBoundingClientRect();
            // A header drawn over its own view's content covers it too.
            const header = el.parentElement?.querySelector(':scope > .view-header') ?? null;
            let top = screen.top;
            if (!manual && native) top = Math.max(top, native.top);
            if (!manual && visible(header)) {
                const bottom = header.getBoundingClientRect().bottom;
                if (bottom > box.top + 1) top = Math.max(top, bottom);
            }
            const inset = overlap(box, height, { top, bottom: screen.bottom });
            el.style.setProperty('--zenith-inset-top', `${inset.top}px`);
            el.style.setProperty('--zenith-inset-bottom', `${inset.bottom}px`);
            applied.top = Math.max(applied.top, inset.top);
            applied.bottom = Math.max(applied.bottom, inset.bottom);
        });

        // The settings page: the status bar, and Obsidian's buttons over it.
        this.settings.forEach((el) => {
            this.watch(el);
            if (!visible(el)) return;
            const top = this.settingsTop(el, screen.top);
            const inset = Math.max(0, Math.round(top - el.getBoundingClientRect().top));
            el.style.setProperty('--zenith-inset-top', `${inset}px`);
            applied.top = Math.max(applied.top, inset);
        });

        this.reading = { system, navbar, manual, applied };
        this.listeners.forEach((l) => l());
    }
}
