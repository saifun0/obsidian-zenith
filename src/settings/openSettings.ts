import type ZenithPlugin from '../main';

/**
 * Open Zenith's settings, straight onto one module's page when asked.
 *
 * Obsidian opens a plugin's settings tab but has no way to say which page of
 * it; Zenith's settings are one React app with pages of its own. So the place
 * is left here, and the app takes it when it mounts — once, so opening the
 * settings any other way afterwards starts at the front as it always did.
 *
 * `app.setting` is not in the published typings; it is what every plugin's
 * "open settings" goes through, and is asked with care.
 */

/** The pages that belong to the plugin rather than to a module. */
export type SettingsCategory =
    | 'general'
    | 'appearance'
    | 'notifications'
    | 'profiles'
    | 'vault'
    | 'modules'
    | 'about'
    | 'debug';

/** A page of the settings: a module's, a category's, or — with neither — the front. */
export interface SettingsPlace {
    category: SettingsCategory | null;
    moduleId: string | null;
}

export const SETTINGS_FRONT: SettingsPlace = { category: null, moduleId: null };

let pending: SettingsPlace | null = null;

export function openZenithSettings(plugin: ZenithPlugin, moduleId?: string): void {
    pending = moduleId ? { category: 'modules', moduleId } : null;
    const setting = (
        plugin.app as unknown as {
            setting?: { open?: () => void; openTabById?: (id: string) => unknown };
        }
    ).setting;
    setting?.open?.();
    setting?.openTabById?.(plugin.manifest.id);
}

/**
 * Whether a module has anything to show on a settings page.
 *
 * The journal is asked about by name because it brings a hand-written page
 * rather than a schema — the same exception the settings app makes when it
 * draws the page. One function for everything that offers a way there, so no
 * list and no link can offer a page that opens onto nothing.
 */
export function moduleHasSettings(plugin: ZenithPlugin, moduleId: string): boolean {
    return moduleId === 'journal' || !!plugin.moduleManager.get(moduleId)?.getSettingsSchema?.();
}

/** The page asked for, if any, handed over once. */
export function takeSettingsPlace(): SettingsPlace | null {
    const place = pending;
    pending = null;
    return place;
}
