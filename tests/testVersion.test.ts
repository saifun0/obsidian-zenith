import { describe, expect, it } from 'vitest';
// @ts-expect-error -- a plain script, run by Node at build time; it has no types of its own.
import { nextRelease, testVersion } from '../scripts/testVersion.mjs';

/** The version a test build shows, so that it is plain which build is being looked at. */
describe('the version of a test build', () => {
    it('is the next minor release, the count of commits and the commit', () => {
        expect(
            testVersion({ released: '0.8.0', count: '500', commit: '102b789', edited: false })
        ).toBe('0.9.0-500.102b789');
        expect(nextRelease('0.9.3')).toBe('0.10.0');
    });

    it('says when it holds changes that are not in the commit', () => {
        expect(
            testVersion({ released: '0.8.0', count: '500', commit: '102b789', edited: true })
        ).toBe('0.9.0-500.102b789.edited');
    });
});
