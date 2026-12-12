import { describe, expect, it } from 'vitest';
import { OAuthSession, type TokenStore } from '../src/modules/sync/services/remotes/oauthSession';
import type { PostForm, TokenSet } from '../src/modules/sync/services/remotes/oauth';

const CONFIG = { tokenUrl: 'https://login.example/token', clientId: 'app' };

function memoryStore(initial: TokenSet | null): TokenStore & { current: TokenSet | null } {
    return {
        current: initial,
        read() {
            return this.current;
        },
        write(tokens) {
            this.current = tokens;
        },
        clear() {
            this.current = null;
        },
    };
}

/** A token endpoint that answers after the test lets it, and counts calls. */
function slowEndpoint() {
    let calls = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const post: PostForm = async () => {
        calls++;
        await gate;
        return {
            status: 200,
            json: {
                access_token: `fresh-${calls}`,
                refresh_token: `next-${calls}`,
                expires_in: 3600,
            },
        };
    };
    return { post, release, calls: () => calls };
}

const expired = (refreshToken: string): TokenSet => ({
    accessToken: 'stale',
    refreshToken,
    expiresAt: 0,
});

describe('renewing an access token', () => {
    it('refreshes once when two sessions find the same token expired', async () => {
        const store = memoryStore(expired('r1'));
        const endpoint = slowEndpoint();
        const a = new OAuthSession(CONFIG, store, endpoint.post);
        const b = new OAuthSession(CONFIG, store, endpoint.post);

        const both = Promise.all([a.accessToken(), b.accessToken()]);
        endpoint.release();

        expect(await both).toEqual(['fresh-1', 'fresh-1']);
        expect(endpoint.calls()).toBe(1);
        expect(store.current?.refreshToken).toBe('next-1');
    });

    it('does not share a renewal between two accounts', async () => {
        const endpoint = slowEndpoint();
        const a = new OAuthSession(CONFIG, memoryStore(expired('alice')), endpoint.post);
        const b = new OAuthSession(CONFIG, memoryStore(expired('bob')), endpoint.post);

        const both = Promise.all([a.accessToken(), b.accessToken()]);
        endpoint.release();
        await both;

        expect(endpoint.calls()).toBe(2);
    });

    it('asks again after a renewal has finished', async () => {
        const store = memoryStore(expired('r1'));
        const endpoint = slowEndpoint();
        endpoint.release();
        const session = new OAuthSession(CONFIG, store, endpoint.post);

        await session.accessToken();
        store.current = expired('r2');
        await session.accessToken();

        expect(endpoint.calls()).toBe(2);
    });
});
