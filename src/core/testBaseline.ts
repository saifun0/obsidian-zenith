import { normalizePath, type App } from 'obsidian';

/**
 * The test vault as it was at the beginning, and the way back to it.
 *
 * Only for a test build, and only in a vault that carries a copy of itself:
 * `scripts/test-baseline.mjs` puts one into `.obsidian/zenith-baseline/`. A
 * vault without that folder — anyone's own — has no way back, and is not
 * offered one.
 *
 * The copies go by number, not by name: a name can change its spelling on the
 * way to a phone (й as one letter or as two), and its copy would be lost.
 */

const FOLDER = 'zenith-baseline';

export interface Baseline {
    /** The day it was made, YYYY-MM-DD. */
    made: string;
    /** Every note and picture of the vault; its copy is `files/<place in this list>`. */
    files: string[];
    folders: string[];
}

/** What going back would do. */
export interface RestorePlan {
    /** Places in `files` of what has changed or is gone. */
    write: number[];
    /** What was not there at the beginning. */
    trash: string[];
}

const at = (app: App, name: string) => normalizePath(`${app.vault.configDir}/${FOLDER}/${name}`);
const sameName = (path: string) => path.normalize('NFC');

function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
    if (a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a);
    const y = new Uint8Array(b);
    return x.every((byte, i) => byte === y[i]);
}

/** The copy this vault carries, or null when it carries none. */
export async function readBaseline(app: App): Promise<Baseline | null> {
    const { adapter } = app.vault;
    try {
        if (!(await adapter.exists(at(app, 'index.json')))) return null;
        const raw = JSON.parse(await adapter.read(at(app, 'index.json'))) as Partial<Baseline>;
        // With no files in it, "as it was" would mean an empty vault.
        if (!Array.isArray(raw.files) || raw.files.length === 0) return null;
        return { made: raw.made ?? '', files: raw.files, folders: raw.folders ?? [] };
    } catch (err) {
        console.error('Zenith: the copy of the test vault could not be read:', err);
        return null;
    }
}

/** Compare the vault with its copy. Throws when the copy is not whole. */
export async function planRestore(app: App, baseline: Baseline): Promise<RestorePlan> {
    const { adapter } = app.vault;
    const now = new Map(app.vault.getFiles().map((f) => [sameName(f.path), f.path]));
    const write: number[] = [];
    for (const [i, path] of baseline.files.entries()) {
        const copy = await adapter.readBinary(at(app, `files/${i}`));
        const here = now.get(sameName(path));
        if (!here || !sameBytes(copy, await adapter.readBinary(here))) write.push(i);
    }
    const kept = new Set(baseline.files.map(sameName));
    return {
        write,
        trash: [...now].filter(([name]) => !kept.has(name)).map(([, path]) => path),
    };
}

/**
 * Put the vault back. What was added since goes to the vault's own `.trash`,
 * so that nothing written here is lost for good. Returns the settings to go
 * back to, or null when the copy has none.
 */
export async function restoreFiles(
    app: App,
    baseline: Baseline,
    plan: RestorePlan
): Promise<Record<string, unknown> | null> {
    const { adapter } = app.vault;
    // Read first: a copy that cannot be read stops this before anything has moved.
    const settings = (await adapter.exists(at(app, 'settings.json')))
        ? (JSON.parse(await adapter.read(at(app, 'settings.json'))) as Record<string, unknown>)
        : null;

    for (const folder of baseline.folders) {
        if (!(await adapter.exists(folder))) await adapter.mkdir(folder);
    }
    for (const i of plan.write) {
        await adapter.writeBinary(
            baseline.files[i],
            await adapter.readBinary(at(app, `files/${i}`))
        );
    }
    for (const path of plan.trash) await adapter.trashLocal(path);
    return settings;
}
