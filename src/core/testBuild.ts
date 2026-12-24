/** Written in by esbuild (`define` in esbuild.config.mjs); nothing defines it in the tests. */
declare const ZENITH_TEST_VERSION: string | undefined;

/** What a test build calls itself — `scripts/testVersion.mjs`; empty in a release. */
export const TEST_VERSION = typeof ZENITH_TEST_VERSION === 'string' ? ZENITH_TEST_VERSION : '';
