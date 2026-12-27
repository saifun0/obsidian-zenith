/**
 * Two versions of one note, line against line: what they share, and the places
 * where they part.
 *
 * For the window that asks which version is right. The merger in
 * `conflictResolve` works from what a note means and refuses where it cannot
 * be sure; this has no opinion at all, it only finds the places to ask about.
 */

export type NoteHunk =
    { kind: 'same'; lines: string[] } | { kind: 'differ'; mine: string[]; theirs: string[] };

/** What was picked for one place where the versions part. */
export type Choice = 'mine' | 'theirs' | 'both';

/**
 * Past this many pairs of lines the middle is not compared line by line: the
 * table would take longer to fill than the reader takes to notice, and two
 * versions that far apart are read whole anyway.
 */
const MAX_CELLS = 4_000_000;

const linesOf = (text: string) => text.replace(/\r\n/g, '\n').split('\n');

export const diffNotes = (mine: string, theirs: string): NoteHunk[] =>
    diffLines(linesOf(mine), linesOf(theirs));

export function diffLines(a: string[], b: string[]): NoteHunk[] {
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let end = 0;
    while (
        end < a.length - start &&
        end < b.length - start &&
        a[a.length - 1 - end] === b[b.length - 1 - end]
    ) {
        end++;
    }

    const out: NoteHunk[] = [];
    if (start > 0) out.push({ kind: 'same', lines: a.slice(0, start) });
    out.push(...middle(a.slice(start, a.length - end), b.slice(start, b.length - end)));
    if (end > 0) out.push({ kind: 'same', lines: a.slice(a.length - end) });
    return out;
}

/** The longest run of shared lines, and everything between them. */
function middle(a: string[], b: string[]): NoteHunk[] {
    if (a.length === 0 && b.length === 0) return [];
    if (a.length === 0 || b.length === 0 || a.length * b.length > MAX_CELLS) {
        return [{ kind: 'differ', mine: a, theirs: b }];
    }

    // How many lines the two still share from (i, j) on.
    const w = b.length + 1;
    const left = new Uint32Array((a.length + 1) * w);
    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
            left[i * w + j] =
                a[i] === b[j]
                    ? left[(i + 1) * w + j + 1] + 1
                    : Math.max(left[(i + 1) * w + j], left[i * w + j + 1]);
        }
    }

    const out: NoteHunk[] = [];
    let same: string[] = [];
    let mine: string[] = [];
    let theirs: string[] = [];
    const flushSame = () => {
        if (same.length > 0) out.push({ kind: 'same', lines: same });
        same = [];
    };
    const flushDiffer = () => {
        if (mine.length + theirs.length > 0) out.push({ kind: 'differ', mine, theirs });
        mine = [];
        theirs = [];
    };

    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            flushDiffer();
            same.push(a[i]);
            i++;
            j++;
            continue;
        }
        flushSame();
        const takeMine =
            j >= b.length || (i < a.length && left[(i + 1) * w + j] >= left[i * w + j + 1]);
        if (takeMine) mine.push(a[i++]);
        else theirs.push(b[j++]);
    }
    flushSame();
    flushDiffer();
    return out;
}

/**
 * The note the choices make, or null while a place is still open. Written the
 * way this device's own version writes its line ends.
 */
export function joinChoices(
    hunks: readonly NoteHunk[],
    choices: ReadonlyMap<number, Choice>,
    mine: string
): string | null {
    const lines: string[] = [];
    for (const [i, hunk] of hunks.entries()) {
        if (hunk.kind === 'same') {
            lines.push(...hunk.lines);
            continue;
        }
        const choice = choices.get(i);
        if (!choice) return null;
        if (choice !== 'theirs') lines.push(...hunk.mine);
        if (choice !== 'mine') lines.push(...hunk.theirs);
    }
    return lines.join(mine.includes('\r\n') ? '\r\n' : '\n');
}
