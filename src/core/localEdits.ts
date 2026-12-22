import type { App } from 'obsidian';

/**
 * Which notes were changed here, by the person at this device.
 *
 * A vault that syncs changes for two reasons, and the store cannot tell them
 * apart: a task closed on the phone arrives on the desktop looking exactly as
 * if it had been closed there. Whatever *answers* a change by writing must
 * know, or both devices answer it — the second one into a note whose newer
 * version is still on its way.
 */
const written = new Map<string, number>();

/** How long after a write the change is still taken for its result. */
const WINDOW_MS = 30_000;

/** Zenith wrote to this note because somebody pressed something. */
export function noteLocalEdit(path: string, now = Date.now()): void {
    written.set(path, now);
    for (const [key, at] of written) if (now - at > WINDOW_MS) written.delete(key);
}

/** Zenith wrote to it just now, or it is the note being typed in. */
export function wasEditedHere(app: App, path: string, now = Date.now()): boolean {
    const at = written.get(path);
    if (at !== undefined && now - at <= WINDOW_MS) return true;
    return activeDocument.hasFocus() && app.workspace.getActiveFile()?.path === path;
}
