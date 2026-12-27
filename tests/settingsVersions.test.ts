// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
    CURRENT_SETTINGS_VERSION,
    normalizeSettings,
    type ZenithSettings,
} from '../src/store/settingsSlice';
import { keepUnread, readShared, takeIn } from '../src/modules/sync/sharedForm';
import { buildExcluder } from '../src/modules/sync/services/SyncEngine';

const load = (saved: Record<string, unknown>) =>
    normalizeSettings(saved as Partial<ZenithSettings>);

describe('a config that went through an older version', () => {
    it('is not put through the one-time steps again', () => {
        // Search switched off on purpose, then the file saved by a version
        // that knew nothing of search and wrote its own number.
        const off = load({ settingsVersion: CURRENT_SETTINGS_VERSION, activeModuleIds: ['tasks'] });
        const back = load({ ...off, settingsVersion: 12 });
        expect(back.activeModuleIds).toEqual(['tasks']);
        expect(back.settingsVersion).toBe(CURRENT_SETTINGS_VERSION);
    });

    it('is migrated as ever when it never was on a newer one', () => {
        expect(load({ settingsVersion: 12, activeModuleIds: ['tasks'] }).activeModuleIds).toContain(
            'search'
        );
    });

    it('keeps the mark of a version newer than this', () => {
        const ahead = CURRENT_SETTINGS_VERSION + 3;
        expect(load({ settingsVersion: ahead }).settingsMigratedTo).toBe(ahead);
        const again = load({ ...load({ settingsVersion: ahead }) });
        expect(again.settingsMigratedTo).toBe(ahead);
        expect(again.settingsVersion).toBe(CURRENT_SETTINGS_VERSION);
    });

    it('is not thrown off by a mark that is not a number', () => {
        const odd = load({ settingsVersion: 'new', settingsMigratedTo: null });
        expect(odd.settingsMigratedTo).toBe(CURRENT_SETTINGS_VERSION);
    });
});

describe('a shared document from another version', () => {
    it('says only what it said, whatever is filled in reading it', () => {
        expect(Object.keys(readShared({ tasksFolderPath: 'Tasks' }))).toEqual(['tasksFolderPath']);
    });

    it('is brought up to date when it is older, and left alone when it is newer', () => {
        const types = [{ id: 'book', provider: 'openlibrary' }] as never;
        const doc = { version: 1, stamps: {}, values: { contentTypes: types } };
        expect(takeIn({ ...doc, schema: 10 }).values.contentTypes?.[0]).not.toHaveProperty(
            'provider'
        );
        const newer = { ...doc, schema: CURRENT_SETTINGS_VERSION + 1 };
        expect(takeIn(newer)).toBe(newer);
        // 0.9.0 and before say nothing about it, and are read as they are.
        expect(takeIn(doc)).toBe(doc);
    });

    it('reads the same the second time', () => {
        const once = readShared(load({}));
        expect(readShared(once)).toEqual(once);
    });
});

describe('an edit over a value this version read only part of', () => {
    const full = [
        { id: 'a', name: 'A' },
        { id: 'future', kind: 'unheard-of' },
    ];
    const read = [{ id: 'a', name: 'A' }];

    it('keeps the entries it could not read', () => {
        const edited = [{ id: 'a', name: 'Renamed' }];
        expect(keepUnread('journalTrackers', read, edited, full)).toEqual([edited[0], full[1]]);
    });

    it('still removes what was removed', () => {
        expect(keepUnread('journalTrackers', read, [], full)).toEqual([full[1]]);
    });

    it('takes a plain value as it is', () => {
        expect(keepUnread('tasksFolderPath', 'A', 'B', 'C')).toBe('B');
    });
});

describe('what file sync carries of Zenith itself', () => {
    const excluded = buildExcluder({
        localRoot: '',
        configDir: '.obsidian',
        pluginDir: '.obsidian/plugins/zenith',
        includeConfigDir: true,
        userExcludes: [],
        carrySettings: true,
    });

    it('never its code: one device would run what another one installed', () => {
        for (const name of ['main.js', 'manifest.json', 'styles.css', 'data.json'])
            expect(excluded(`.obsidian/plugins/zenith/${name}`)).toBe(true);
    });

    it('other plugins as before, and the settings documents', () => {
        expect(excluded('.obsidian/plugins/dataview/main.js')).toBe(false);
        expect(excluded('.obsidian/plugins/zenith/sync/outbox/phone.json')).toBe(false);
    });
});
