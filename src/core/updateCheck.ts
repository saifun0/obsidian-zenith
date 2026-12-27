import { apiVersion, requestUrl } from 'obsidian';
import { ZENITH_ICON } from './brandIcon';
import { translateNow } from './i18n';
import { GITHUB_REPO } from './links';
import { isFeatureOn } from './useFeature';
import { ZenithNotice } from './zenithNotice';

/**
 * Telling you, once Obsidian has started, that a newer Zenith is out.
 *
 * Obsidian checks for plugin updates by itself only every few days. This asks
 * the same place it does — the plugin's `manifest.json` at the head of its
 * repository, which is what the community directory reads — and when the
 * version there is newer, says so. The notice opens Zenith's page in
 * Obsidian's own plugin browser, where the update is one button: Zenith never
 * downloads or installs anything itself.
 *
 * A version that needs a newer Obsidian than this one is not offered, since
 * Obsidian would not install it either. Nothing is remembered: the check is
 * one small request per start, and it stops the moment you have updated.
 */

const MANIFEST_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/HEAD/manifest.json`;

/** Long enough for Obsidian to open its notes before a notice arrives over them. */
const DELAY_MS = 5000;

export interface LatestRelease {
    version: string;
    minAppVersion: string;
}

/** How long the manifest may take to arrive before the check gives up. */
const REQUEST_TIMEOUT_MS = 15_000;

export type ManualUpdateStatus =
    | { kind: 'up-to-date' }
    | { kind: 'available'; version: string }
    | { kind: 'needs-newer-app'; version: string; minAppVersion: string }
    | { kind: 'unreachable' };

/** Start the check once the workspace is ready. Returns what cancels it. */
export function scheduleUpdateCheck(pluginId: string, current: string): () => void {
    // Cancelled covers the request in flight too: an answer that came back
    // after the plugin was unloaded still showed its notice.
    let cancelled = false;
    const timer = window.setTimeout(
        () => void checkForUpdate(pluginId, current, () => cancelled),
        DELAY_MS
    );
    return () => {
        cancelled = true;
        window.clearTimeout(timer);
    };
}

/** Read the published manifest on demand — for the button on the About page. */
export async function checkUpdateStatus(current: string): Promise<ManualUpdateStatus> {
    let latest: LatestRelease | null = null;
    try {
        // With a deadline: a request that never answers left the About
        // page's button saying "Checking…" for good.
        const res = await Promise.race([
            requestUrl({ url: MANIFEST_URL, throw: false }),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), REQUEST_TIMEOUT_MS)),
        ]);
        if (!res) return { kind: 'unreachable' };
        if (res.status === 200) latest = parseLatest(res.json);
    } catch {
        return { kind: 'unreachable' };
    }
    if (!latest) return { kind: 'unreachable' };
    if (!isNewer(latest.version, current)) return { kind: 'up-to-date' };
    if (isNewer(latest.minAppVersion, apiVersion)) {
        return {
            kind: 'needs-newer-app',
            version: latest.version,
            minAppVersion: latest.minAppVersion,
        };
    }
    return { kind: 'available', version: latest.version };
}

async function checkForUpdate(
    pluginId: string,
    current: string,
    cancelled: () => boolean
): Promise<void> {
    if (!isFeatureOn('core.updateCheck')) return;
    const status = await checkUpdateStatus(current);
    if (cancelled()) return;
    if (status.kind === 'available') showNotice(pluginId, status.version, current);
}

/** The two fields read from the published manifest; anything else is no answer. */
export function parseLatest(raw: unknown): LatestRelease | null {
    if (!raw || typeof raw !== 'object') return null;
    const { version, minAppVersion } = raw as Record<string, unknown>;
    if (typeof version !== 'string' || !parseVersion(version)) return null;
    return {
        version,
        minAppVersion: typeof minAppVersion === 'string' ? minAppVersion : '0.0.0',
    };
}

/**
 * Whether `candidate` is a later `x.y.z` than `current`. Anything unreadable is not.
 *
 * A test build (`0.9.0-503.8342b52`) comes before the release of its number,
 * so 0.9.0 is newer than it.
 */
export function isNewer(candidate: string, current: string): boolean {
    const test = TEST_BUILD.exec(current.trim());
    const a = parseVersion(candidate);
    const b = parseVersion(test ? test[1] : current);
    if (!a || !b) return false;
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] > b[i];
    }
    return test !== null;
}

const TEST_BUILD = /^(\d+\.\d+\.\d+)-\d+\.[\w.]+$/;

function parseVersion(version: string): [number, number, number] | null {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function showNotice(pluginId: string, version: string, current: string): void {
    // Until it is dealt with: pressed, it opens the update; closed, it is gone
    // until the next start.
    new ZenithNotice({
        mark: { icon: ZENITH_ICON },
        title: translateNow('update.available', { version }),
        body: translateNow('update.have', { version: current }),
        action: {
            label: translateNow('update.open'),
            primary: true,
            // Obsidian's own link for a plugin's page in its browser, opened
            // the way Obsidian opens one found in a note.
            run: () =>
                window.open(`obsidian://show-plugin?id=${encodeURIComponent(pluginId)}`),
        },
        timeout: 0,
    });
}
