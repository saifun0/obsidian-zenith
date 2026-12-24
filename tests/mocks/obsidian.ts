/**
 * Minimal stub of the `obsidian` module for unit tests.
 *
 * The real module is provided by the Obsidian runtime and marked `external` in
 * the bundle, so it can't be imported in a plain Node/vitest process. We alias
 * `obsidian` to this file in vitest.config.ts and provide just the runtime
 * values the tested modules reference at import time.
 */

export class TFile {
    path = '';
    extension = 'md';
    basename = '';
    stat = { ctime: 0, mtime: 0, size: 0 };
}

export class TFolder {
    path = '';
    children: unknown[] = [];
}

export class TAbstractFile {
    path = '';
}

/**
 * A tiny YAML subset is enough for our tests; delegate to a naive parser.
 *
 * It does refuse a couple of things outright, which the naive version did not.
 * The real `parseYaml` throws on malformed input, and code with a `catch` around
 * it cannot be tested against a stand-in that never throws — the branch is not
 * reachable at all, which is how such a branch comes to be wrong unnoticed.
 */
export function parseYaml(input: string): unknown {
    const out: Record<string, unknown> = {};

    for (const line of input.split('\n')) {
        const m = line.match(/^([\w-]+):\s*(.*)$/);
        if (!m) continue;

        const value = m[2];
        // A flow sequence or mapping that is opened and never closed, and a
        // quote with no partner. Both are errors in real YAML.
        if (/^[[{]/.test(value) && !/[\]}]\s*$/.test(value)) {
            throw new Error('unexpected end of the stream within a flow collection');
        }
        if (/^["']/.test(value) && !value.slice(1).includes(value[0])) {
            throw new Error('unexpected end of the stream within a quoted scalar');
        }

        out[m[1]] = value;
    }

    return out;
}

export function normalizePath(p: string): string {
    return p.replace(/\\/g, '/').replace(/\/+/g, '/');
}

export const moment = () => ({ format: () => '' });

/**
 * Enough of `Modal` to be extended at import time.
 *
 * Settings schemas pull in the components they render, and some of those import
 * modal subclasses — `class X extends Modal` is evaluated when the module is
 * loaded, so the base has to exist even though no test opens one.
 */
export class Modal {
    contentEl = {} as HTMLElement;
    constructor(public app?: unknown) {}
    open(): void {}
    close(): void {}
    onOpen(): void {}
    onClose(): void {}
}

/** Extended at import time by the views, like `Modal` above. */
export class ItemView {
    containerEl = {} as HTMLElement;
    onPaneMenu(): void {}
}

export class SuggestModal<T> extends Modal {
    getSuggestions(_query: string): T[] {
        return [];
    }
}

export class FuzzySuggestModal<T> extends SuggestModal<T> {}

export class Notice {
    /** Every notice raised, in order, so a test can ask what the user was told. */
    static shown: unknown[] = [];
    constructor(public message?: unknown) {
        Notice.shown.push(message);
    }
    hide(): void {}
}

/** A set of key bindings. The tests press no keys through Obsidian, so it holds none. */
export class Scope {
    register(): void {}
    unregister(): void {}
}

export const Platform = { isMobile: false, isMobileApp: false, isIosApp: false, isAndroidApp: false };

export function setIcon(): void {}

/** Which Obsidian the tests pretend to be. Set it to test a version check. */
export const mockApiVersion = { value: '1.8.7' };
export function requireApiVersion(version: string): boolean {
    const parse = (v: string) => v.split('.').map(Number);
    const [have, want] = [parse(mockApiVersion.value), parse(version)];
    for (let i = 0; i < 3; i++) {
        if ((have[i] ?? 0) !== (want[i] ?? 0)) return (have[i] ?? 0) > (want[i] ?? 0);
    }
    return true;
}

/** Icons by name, for tests that render one. Empty unless a test fills it. */
export const mockIcons = new Map<string, () => SVGSVGElement>();
export function getIcon(name: string): SVGSVGElement | null {
    return mockIcons.get(name)?.() ?? null;
}
export function getIconIds(): string[] {
    return [...mockIcons.keys()];
}

/** What `addIcon` was handed, by id: the inside of an icon's `0 0 100 100` box. */
export const mockAddedIcons = new Map<string, string>();
export function addIcon(id: string, svgContent: string): void {
    mockAddedIcons.set(id, svgContent);
}

/** Obsidian's interface language. English unless a test sets `mockLanguage.value`. */
export const mockLanguage = { value: 'en' };
export function getLanguage(): string {
    return mockLanguage.value;
}

export function debounce<T extends (...args: never[]) => unknown>(fn: T): T {
    // Immediate, but with the real one's handles, so code that cancels or
    // runs a pending call works under test too.
    const wrapped = ((...args: never[]) => fn(...args)) as unknown as T & {
        cancel: () => void;
        run: () => void;
    };
    wrapped.cancel = () => undefined;
    wrapped.run = () => undefined;
    return wrapped;
}

/** Network is disabled in tests; modules that reach the network inject a fetcher. */
export async function requestUrl(): Promise<{ json: unknown }> {
    throw new Error('requestUrl is not available in tests');
}
