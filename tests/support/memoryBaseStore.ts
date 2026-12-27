import { stampOf, type BaseStore } from '../../src/modules/sync/services/baseStore';
import type { PrevSide } from '../../src/modules/sync/fileSyncTypes';

/** The store the plugin keeps in IndexedDB, in memory. */
export class MemoryBaseStore implements BaseStore {
    private readonly kept = new Map<string, Map<string, { stamp: string; text: string }>>();

    async get(remoteId: string, key: string, side: PrevSide): Promise<string | null> {
        const found = this.kept.get(remoteId)?.get(key);
        return found?.stamp === stampOf(side) ? found.text : null;
    }

    async put(remoteId: string, key: string, side: PrevSide, text: string): Promise<void> {
        const mine = this.kept.get(remoteId) ?? new Map<string, { stamp: string; text: string }>();
        this.kept.set(remoteId, mine.set(key, { stamp: stampOf(side), text }));
    }

    async known(remoteId: string): Promise<Map<string, string>> {
        return new Map(
            [...(this.kept.get(remoteId) ?? [])].map(([key, { stamp }]) => [key, stamp])
        );
    }

    async remove(remoteId: string, keys: readonly string[]): Promise<void> {
        for (const key of keys) this.kept.get(remoteId)?.delete(key);
    }

    async clear(prefix = ''): Promise<void> {
        for (const id of [...this.kept.keys()]) if (id.startsWith(prefix)) this.kept.delete(id);
    }
}
