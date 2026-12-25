/** What the sync window says about a run, worked out without a screen. */

/**
 * Whether an error means the server no longer knows who is asking. The remotes
 * say so in their own words; a password changed or a token run out is put
 * right in settings, and trying again is no help.
 */
export function needsLogin(error: string): boolean {
    return /\b40[13]\b|authori[sz]e|renew the connection|rejected the (username|connection)|refused these credentials|sign in|expired/i.test(
        error
    );
}

/** How many of the paths are in each top folder, the fullest first. */
export function topFolders(paths: readonly string[]): Array<[string, number]> {
    const count = new Map<string, number>();
    for (const path of paths) {
        const slash = path.indexOf('/');
        const top = slash === -1 ? '' : path.slice(0, slash);
        count.set(top, (count.get(top) ?? 0) + 1);
    }
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
