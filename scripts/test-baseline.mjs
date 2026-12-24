/**
 * test-baseline — remember the dev vault as it is now.
 *
 * Usage:
 *   npm run test:baseline
 *
 * Copies every note and picture of `devVault` (deploy.local.json), and Zenith's
 * settings there, into its `.obsidian/zenith-baseline/`. A test build finds the
 * copy and offers, on the About page, to put the vault back to it
 * (src/core/testBaseline.ts). Run again, it replaces the copy it made before.
 */
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from 'fs';
import { join, relative, resolve } from 'path';
import { pluginDir, root } from './paths.mjs';

const configPath = resolve(root, 'deploy.local.json');
const vault = existsSync(configPath)
    ? JSON.parse(readFileSync(configPath, 'utf-8')).devVault
    : undefined;
if (!vault) {
    console.error('Zenith: no devVault in deploy.local.json to make a copy of.');
    process.exit(1);
}

const files = [];
const folders = [];
(function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        // What Obsidian does not show: its own folder, the trash, git.
        if (entry.name.startsWith('.')) continue;
        const path = join(dir, entry.name);
        const inVault = relative(vault, path).replace(/\\/g, '/');
        if (entry.isDirectory()) {
            folders.push(inVault);
            walk(path);
        } else {
            files.push(inVault);
        }
    }
})(vault);
if (files.length === 0) throw new Error(`nothing in ${vault}`);

const target = resolve(vault, '.obsidian/zenith-baseline');
rmSync(target, { recursive: true, force: true });
mkdirSync(join(target, 'files'), { recursive: true });
files.forEach((path, i) => copyFileSync(join(vault, path), join(target, 'files', String(i))));

const settings = join(pluginDir(vault), 'data.json');
if (existsSync(settings)) copyFileSync(settings, join(target, 'settings.json'));

// Last, so that a copy cut short is no copy at all.
const now = new Date();
const made = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
writeFileSync(join(target, 'index.json'), JSON.stringify({ made, files, folders }, null, 1));
console.log(`Zenith: ${files.length} files remembered → ${target}`);
