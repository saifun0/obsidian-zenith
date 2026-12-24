/**
 * testVersion — the version a test build goes by: `0.9.0-500.102b789`.
 *
 * The release it is on the way to, the number of commits behind it, and the
 * commit. The count is there for BRAT and whatever else compares versions: a
 * hash says nothing about which build is the later one, and the count grows
 * with every commit. A build with changes not committed yet ends in `.edited`,
 * since its commit alone would not say what is in it.
 *
 * manifest.json in the repository is not touched: the community directory
 * reads the version there, and one that has no release gets Zenith dropped
 * from it.
 */
import { execFileSync } from 'child_process';

/** The next minor release after `version`. */
export function nextRelease(version) {
    const [major, minor] = version.split('.').map(Number);
    return `${major}.${minor + 1}.0`;
}

export function testVersion({ released, count, commit, edited }) {
    return `${nextRelease(released)}-${count}.${commit}${edited ? '.edited' : ''}`;
}

/** The same, read from the repository at `root`. */
export function testVersionOf(root, released) {
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf-8' }).trim();
    let commit = git('rev-parse', '--short=7', 'HEAD');
    // All digits with a zero in front is no version part, by semver's rules.
    if (/^0\d+$/.test(commit)) commit = `g${commit}`;
    return testVersion({
        released,
        count: git('rev-list', '--count', 'HEAD'),
        commit,
        // What goes into a build; a note lying beside the sources does not.
        edited: git('status', '--porcelain', '--', 'src', 'package-lock.json') !== '',
    });
}
