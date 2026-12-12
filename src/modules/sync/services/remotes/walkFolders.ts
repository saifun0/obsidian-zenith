/**
 * Walk a remote folder tree, several folders at a time.
 *
 * WebDAV and OneDrive can only be listed one folder per request, and the two
 * remotes used to walk the tree one request after another. A vault of a few
 * hundred folders is a few hundred round trips end to end — tens of seconds of
 * nothing but latency before the plan could even begin, and on every automatic
 * run. Folders are independent of one another, so a handful are asked for at
 * once.
 *
 * Kept small on purpose: the servers behind these remotes throttle (Graph with
 * 429s, a home NAS by simply slowing down), and every request still goes
 * through `withRetry`. Four in flight is most of the gain without being the
 * client that gets a device rate-limited.
 *
 * The first folder that fails ends the walk with its error, and the other
 * workers stop taking new folders: a listing with a hole in it reads as "those
 * files are gone from the server", which is the one outcome a listing must
 * never produce.
 */
export const LIST_CONCURRENCY = 4;

export interface FolderListing<T> {
    files: T[];
    /** Keys of the subfolders to walk next. */
    folders: string[];
}

export function walkFolders<T>(
    root: string,
    listFolder: (dir: string) => Promise<FolderListing<T>>,
    concurrency = LIST_CONCURRENCY
): Promise<T[]> {
    const out: T[] = [];
    const queue: string[] = [root];
    const seen = new Set<string>([root]);
    let active = 0;
    let failure: unknown = null;

    return new Promise<T[]>((resolve, reject) => {
        const pump = () => {
            if (failure !== null) return;
            if (queue.length === 0 && active === 0) {
                resolve(out);
                return;
            }
            while (active < Math.max(1, concurrency) && queue.length > 0) {
                const dir = queue.shift() as string;
                active++;
                // Through a promise even if `listFolder` throws outright, so a
                // synchronous throw rejects the walk instead of escaping it.
                Promise.resolve()
                    .then(() => listFolder(dir))
                    .then(
                        (listing) => {
                            active--;
                            if (failure !== null) return;
                            out.push(...listing.files);
                            for (const folder of listing.folders) {
                                // A server that lists a folder twice, or a link
                                // back up the tree, must not loop the walk.
                                if (seen.has(folder)) continue;
                                seen.add(folder);
                                queue.push(folder);
                            }
                            pump();
                        },
                        (err: unknown) => {
                            active--;
                            if (failure !== null) return;
                            failure = err ?? new Error('Listing failed');
                            reject(err instanceof Error ? err : new Error(String(err)));
                        }
                    );
            }
        };
        pump();
    });
}
