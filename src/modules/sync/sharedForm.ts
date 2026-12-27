import { CURRENT_SETTINGS_VERSION, normalizeSettings } from '../../store/settingsSlice';
import {
    isIdentifiedArray,
    isPlainRecord,
    isStringArray,
    mergeById,
    mergeRecord,
    mergeSet,
    type SharedState,
} from './stateMerge';
import { mergeStrategyOf, type SettingsKey } from './statePolicy';

/**
 * Two versions of Zenith on one vault.
 *
 * Devices are never updated at the same moment: for a day or a month a phone
 * on the old version and a computer on the new one share the same settings.
 * Three things must not come of it — the old version must not write its older
 * reading over what the new one saved, the new one must not mistake an old
 * form for a choice, and neither may stop syncing because of the other.
 *
 * So the shared document is kept as whoever wrote it left it, and this build
 * works on its own READING of it. What reading changes — a field this build
 * does not know dropped, an older form brought up to date — is not an edit, and
 * is never stamped as one.
 *
 * The rule that makes it hold with 0.9.0 and older, which know none of this:
 * the form of a shared key, once released, does not change. New data goes under
 * a new key, which an older version leaves alone.
 */

/** Which version of the settings a document without `schema` was written at. */
const UNSTATED_SCHEMA = 17;

/** Shared values as this build reads them: known forms, migrated, re-checked. */
export function readShared(
    values: SharedState['values'],
    schema: number = CURRENT_SETTINGS_VERSION
): SharedState['values'] {
    const read = normalizeSettings({
        ...values,
        settingsVersion: schema,
        settingsMigratedTo: schema,
    });
    const out: Record<string, unknown> = {};
    // Only what the document says: the rest is filled in with defaults, and a
    // default is nobody's choice.
    for (const key of Object.keys(values) as SettingsKey[]) out[key] = read[key];
    return out;
}

/**
 * A document as it is taken in: one from an older version brought up to this
 * one's form, one from this version or a newer as it is.
 */
export function takeIn<T extends SharedState>(doc: T): T {
    if ((doc.schema ?? UNSTATED_SCHEMA) >= CURRENT_SETTINGS_VERSION) return doc;
    return { ...doc, values: readShared(doc.values, doc.schema ?? UNSTATED_SCHEMA) };
}

/**
 * What to publish for a key edited here, when the shared value holds more than
 * this build could read. The edit is laid over the full value rather than put
 * in its place, so an entry only a newer version understands is still there.
 */
export function keepUnread(
    key: SettingsKey,
    read: unknown,
    edited: unknown,
    full: unknown
): unknown {
    switch (mergeStrategyOf(key)) {
        case 'byId':
            return isIdentifiedArray(read) && isIdentifiedArray(edited) && isIdentifiedArray(full)
                ? mergeById(read, edited, full, true)
                : edited;
        case 'set':
            return isStringArray(read) && isStringArray(edited) && isStringArray(full)
                ? mergeSet(read, edited, full)
                : edited;
        case 'record':
            return isPlainRecord(read) && isPlainRecord(edited) && isPlainRecord(full)
                ? mergeRecord(read, edited, full, true)
                : edited;
        default:
            return edited;
    }
}
