/**
 * test-release — put the test build of the last commit where BRAT finds it.
 *
 * Usage:
 *   npm run release:test -- "What to look at"
 *
 * Builds as `npm run build:test` does and publishes the three files as a
 * release of the repository for test builds, never of Zenith's own: BRAT
 * installs pre-releases too, and Zenith's README sends people to it.
 */
import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { outputDir, root } from './paths.mjs';

const REPO = 'saifun0/zenith-test';
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });

run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']);
run(process.execPath, ['esbuild.config.mjs', 'test']);

const { version } = JSON.parse(readFileSync(resolve(outputDir, 'manifest.json'), 'utf-8'));
if (version.endsWith('.edited')) {
    console.error(`Zenith: ${version} holds changes that are not committed. Commit them first.`);
    process.exit(1);
}
run('gh', [
    'release',
    'create',
    version,
    ...['main.js', 'manifest.json', 'styles.css'].map((f) => resolve(outputDir, f)),
    '--repo',
    REPO,
    '--title',
    version,
    '--notes',
    process.argv[2] ?? '',
]);
