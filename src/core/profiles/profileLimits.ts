import type { SettingField, SettingsSchema } from '../../settings/schema/types';

/**
 * What the settings page itself would let a value be, read from the schemas.
 *
 * A profile is a file from anywhere. Its values are type-checked on import,
 * but a number of the right type can still be one no control would ever
 * produce — a calendar slot of 0 minutes, a life of a million years — and a
 * setting nobody can reach through the page is one the code was never written
 * to survive. Whatever a schema bounds — a number's range, a list's choices —
 * an imported value is held to as well.
 *
 * Returns a check that answers false only for a value a schema rules out;
 * a setting no schema describes is left to the type check.
 */
export function schemaCheck(
    schemas: ReadonlyArray<SettingsSchema | undefined>
): (key: string, value: unknown) => boolean {
    const rules = new Map<string, (value: unknown) => boolean>();
    for (const schema of schemas) {
        for (const group of schema?.groups ?? []) {
            for (const field of group.fields) {
                const rule = ruleFor(field);
                if (rule) rules.set(rule.key, rule.test);
            }
        }
    }
    return (key, value) => rules.get(key)?.(value) ?? true;
}

function ruleFor(field: SettingField): { key: string; test: (value: unknown) => boolean } | null {
    switch (field.type) {
        case 'number':
        case 'slider': {
            const { min, max } = field;
            return {
                key: field.key,
                test: (v) =>
                    typeof v === 'number' &&
                    Number.isFinite(v) &&
                    (min === undefined || v >= min) &&
                    (max === undefined || v <= max),
            };
        }
        case 'select':
        case 'segmented': {
            // Options worked out from the vault (folders, modules) cannot be
            // known here; only a fixed list is a rule.
            if (typeof field.options === 'function') return null;
            const allowed = new Set(field.options.map((o) => o.value));
            return { key: field.key, test: (v) => allowed.has(String(v)) };
        }
        default:
            return null;
    }
}

/**
 * Settings an imported profile may carry, but which reach outside the vault
 * or run something: worth naming in the preview rather than folding into
 * "N settings change". Buttons in the side panel run whatever command they
 * name; a background address is fetched from the network every time the
 * dashboard draws.
 */
export const SENSITIVE_SETTINGS: readonly string[] = ['navigatorPanelButtons', 'dashboardBgUrl'];
