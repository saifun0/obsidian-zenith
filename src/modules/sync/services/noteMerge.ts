import { CHECKBOX_RE } from '../../../services/vaultService';
import { mergeTaskBodies, taskTitle } from '../../tasks/services/taskFormat';
import { diffLines } from '../noteDiff';
import {
    fuller,
    joinDoc,
    splitDoc,
    statusRank,
    taskIdentity,
    type Doc,
    type FrontLine,
    type MergeNote,
    type MergeOptions,
} from './conflictResolve';

/**
 * Merge two versions of a note, knowing the one both came from.
 *
 * With only two versions a line on one side is either added here or deleted
 * there, and nothing tells which; `conflictResolve` has to refuse over any
 * paragraph that differs. The version both sides last agreed on answers it: a
 * line is judged against what it was, and two people editing two paragraphs of
 * one note are just two people editing.
 *
 * What it will not do is choose between two wordings. The same paragraph
 * rewritten on both devices is null — no merge — and the caller keeps both
 * notes, as it always did.
 *
 * Works line by line, a paragraph being a line in Obsidian. For every line of
 * the common version each side says what became of it: the same, changed, gone,
 * or replaced by something unlike it; and for every place between two lines,
 * what was written there. The two answers are then put together.
 */
export function mergeNotes(
    base: string,
    local: string,
    remote: string,
    prefer: MergeOptions['prefer'],
    notes: MergeNote[]
): string | null {
    // One side is the common version: only the other was edited.
    if (local === base) return remote;
    if (remote === base) return local;

    const [b, l, r] = [splitDoc(base), splitDoc(local), splitDoc(remote)];
    const front = mergeFront(b, l, r, prefer, notes);
    const body = front && mergeLines(b.body, l.body, r.body, prefer, notes);
    if (!body) return null;
    const hasFront = front.length > 0 || (l.hasFront && r.hasFront);
    return joinDoc({ front, hasFront, body });
}

// ── Properties ───────────────────────────────────────

function mergeFront(
    base: Doc,
    local: Doc,
    remote: Doc,
    prefer: MergeOptions['prefer'],
    notes: MergeNote[]
): FrontLine[] | null {
    const [b, l, r] = [base, local, remote].map((doc) => ({
        keys: new Map(doc.front.flatMap((line) => (line.key ? [[line.key, line] as const] : []))),
        // Comments and blank lines, which belong to no key.
        rest: doc.front.flatMap((line) => (line.key ? [] : [line.raw])).join('\n'),
        lines: doc.front,
    }));
    if (l.rest !== b.rest && r.rest !== b.rest && l.rest !== r.rest) return null;

    // Laid out as it is on this device, unless only the other one touched the
    // lines between the keys.
    const [canvas, other] = l.rest === b.rest && r.rest !== b.rest ? [r, l] : [l, r];
    const out: FrontLine[] = [];
    for (const line of [
        ...canvas.lines,
        ...other.lines.filter((line) => line.key && !canvas.keys.has(line.key)),
    ]) {
        if (!line.key) {
            out.push(line);
            continue;
        }
        const { key } = line;
        const settled = mergeProperty(b.keys.get(key), l.keys.get(key), r.keys.get(key), prefer);
        if (settled === null) return null;
        if (settled.note) notes.push({ kind: 'frontmatter', key, detail: settled.note });
        if (settled.line) out.push(settled.line);
    }
    return out;
}

function mergeProperty(
    base: FrontLine | undefined,
    local: FrontLine | undefined,
    remote: FrontLine | undefined,
    prefer: MergeOptions['prefer']
): { line?: FrontLine; note?: string } | null {
    if (local?.value === remote?.value) return { line: local };
    if (remote?.value === base?.value) return { line: local };
    if (local?.value === base?.value) return { line: remote };
    // Removed here and changed there: the change is the thing to lose.
    if (!local || !remote) return { line: local ?? remote };

    const list = mergeList(base, local, remote);
    if (list) return { line: list };
    // A number, a date, one word: the later one is the answer. Anything a
    // person wrote is not for a program to pick from.
    if (!isPlainValue(local.value) || !isPlainValue(remote.value)) return null;
    const line = prefer === 'local' ? local : remote;
    return { line, note: `${local.value} / ${remote.value} — kept ${line.value}` };
}

const isPlainValue = (value: string): boolean =>
    /^\S*$/.test(value) || /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}\S*$/.test(value);

/** Two edited lists as one set of items, in this device's way of writing them. */
function mergeList(
    base: FrontLine | undefined,
    local: FrontLine,
    remote: FrontLine
): FrontLine | null {
    const [l, r] = [readList(local), readList(remote)];
    const b = base ? readList(base) : [];
    if (!l || !r || !b) return null;
    const kept = l.filter((item) => r.includes(item) || !b.includes(item));
    const added = r.filter((item) => !l.includes(item) && !b.includes(item));
    const items = [...kept, ...added];
    const head = `${local.key}:`;
    const raw = local.value.startsWith('\n')
        ? [head, ...items.map((item) => `${indentOf(local.raw)}- ${item}`)].join('\n')
        : `${head} [${items.join(', ')}]`;
    return { raw, key: local.key, value: raw.slice(head.length).trim() };
}

const indentOf = (raw: string): string => /\n(\s*)-/.exec(raw)?.[1] ?? '  ';

/** The items of `[a, b]` or of a dashed list; null for anything less plain. */
function readList({ value }: FrontLine): string[] | null {
    const inline = /^\[([^[\]"'{}]*)\]$/.exec(value);
    if (inline) {
        return inline[1]
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    }
    if (!value.startsWith('\n')) return null;
    const lines = value.slice(1).split('\n');
    return lines.every((line) => /^- \S/.test(line)) ? lines.map((line) => line.slice(2)) : null;
}

// ── The text ─────────────────────────────────────────

/** What one side did with one line of the common version. */
type Fate =
    | { kind: 'same' }
    | { kind: 'changed'; text: string }
    | { kind: 'gone' }
    /** Gone, with something unlike it written in its place. */
    | { kind: 'replaced' };

interface Side {
    fates: Fate[];
    /** What was written before each line; the last one, after them all. */
    gaps: string[][];
}

function mergeLines(
    base: string[],
    local: string[],
    remote: string[],
    prefer: MergeOptions['prefer'],
    notes: MergeNote[]
): string[] | null {
    const [l, r] = [readSide(base, local), readSide(base, remote)];
    // The earlier edit first: the same order whichever device does the merging.
    const [first, second] = prefer === 'remote' ? [l, r] : [r, l];
    if (!settleMoves(base, l, r, prefer, notes)) return null;

    const out: string[] = [];
    for (let i = 0; i <= base.length; i++) {
        // After a blank line, what was written is a paragraph of its own.
        const apart = i > 0 && base[i - 1].trim() === '';
        out.push(...together(first.gaps[i], second.gaps[i], apart));
        if (i === base.length) break;
        const settled = settleLine(base[i], l.fates[i], r.fates[i], prefer, notes);
        // Both wrote something else in place of this line: two wordings of one
        // thing, unless one wrote all that the other did.
        const rewritten = l.fates[i].kind === 'replaced' && r.fates[i].kind === 'replaced';
        if (settled === null || (rewritten && !sameWriting(base, i, l, r))) return null;
        if (settled !== undefined) out.push(settled);
    }
    return out;
}

/** The line as it is in the end; undefined when it is gone, null when there is no saying. */
function settleLine(
    was: string,
    l: Fate,
    r: Fate,
    prefer: MergeOptions['prefer'],
    notes: MergeNote[]
): string | null | undefined {
    const textOf = (fate: Fate) =>
        fate.kind === 'same' ? was : fate.kind === 'changed' ? fate.text : undefined;
    if (l.kind === 'same') return textOf(r);
    if (r.kind === 'same') return textOf(l);
    if (l.kind === 'changed' && r.kind === 'changed') {
        if (l.text === r.text) return l.text;
        return mergeTask(was, l.text, r.text, prefer, notes);
    }
    // An edit against a rewrite are two wordings; against a deletion it stays,
    // as a file edited here and deleted there does.
    if (l.kind === 'changed') return r.kind === 'gone' ? l.text : null;
    if (r.kind === 'changed') return l.kind === 'gone' ? r.text : null;
    return undefined;
}

/** Whether one side wrote all the other did in the place a line was taken out of. */
function sameWriting(base: string[], at: number, l: Side, r: Side): boolean {
    let end = at;
    while (end < base.length && l.fates[end].kind === 'replaced') end++;
    return fuller(l.gaps[end], r.gaps[end]) !== null;
}

const TASK_RE = /^(\s*)([-*]\s*\[)([^\]])(\]\s*)(.*)$/;

function mergeTask(
    was: string,
    local: string,
    remote: string,
    prefer: MergeOptions['prefer'],
    notes: MergeNote[]
): string | null {
    const [b, l, r] = [was, local, remote].map((line) => TASK_RE.exec(line));
    if (!b || !l || !r) return null;
    // "Chapter 1" that became "Chapter 2" may be another task written over the
    // first, and the tick given to the first is not its tick.
    if (l[3] !== r[3] && !(sameTask(b[5], l[5]) && sameTask(b[5], r[5]))) return null;

    const pick = (i: number): string => {
        if (l[i] === r[i] || r[i] === b[i]) return l[i];
        if (l[i] === b[i]) return r[i];
        // Done outranks started, whichever was later; the rest is a tie.
        const rank = i === 3 ? statusRank(l[i]) - statusRank(r[i]) : 0;
        if (i === 3) {
            const key = taskIdentity(was) ?? was;
            notes.push({ kind: 'status', key, detail: `[${l[i]}] / [${r[i]}]` });
        }
        return rank > 0 || (rank === 0 && prefer === 'local') ? l[i] : r[i];
    };
    const status = pick(3);
    const body = mergeTaskBodies(b[5], l[5], r[5], prefer === 'local' ? 'mine' : 'theirs', {
        done: status.toLowerCase() === 'x',
        cancelled: status === '-',
    });
    return body === null ? null : pick(1) + pick(2) + status + pick(4) + body;
}

/** Whether a task kept its name, give or take words added to it or dropped. */
function sameTask(was: string, now: string): boolean {
    const [a, b] = [was, now].map((body) => taskTitle(body).split(/\s+/));
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    return short.every((word) => long.includes(word));
}

// ── Reading one side against the common version ──────

function readSide(base: string[], side: string[]): Side {
    const fates: Fate[] = [];
    const gaps: string[][] = [[]];
    const step = (fate: Fate) => {
        fates.push(fate);
        gaps.push([]);
    };
    const hunks = diffLines(base, side);
    // A line that is out of one place and in another went there: whatever
    // stands in its old place is not what it was changed into.
    const parts = hunks.flatMap((hunk) => (hunk.kind === 'differ' ? [hunk] : []));
    const put = new Set(parts.flatMap((hunk) => hunk.theirs));
    const moved = new Set(
        parts.flatMap((hunk) => hunk.mine.filter((line) => line.trim() !== '' && put.has(line)))
    );
    for (const hunk of hunks) {
        if (hunk.kind === 'same') {
            hunk.lines.forEach(() => step({ kind: 'same' }));
            continue;
        }
        for (const part of pairUp(hunk.mine, hunk.theirs, moved)) {
            if ('text' in part) {
                step({ kind: 'changed', text: part.text });
                continue;
            }
            const written = part.added.some((line) => line.trim() !== '' && !moved.has(line));
            for (const line of part.removed) {
                const only = line.trim() === '' || moved.has(line);
                step({ kind: written && !only ? 'replaced' : 'gone' });
            }
            gaps[gaps.length - 1].push(...part.added);
        }
    }
    return { fates, gaps };
}

/** Lines taken out next to lines put in: which is which, and what is neither. */
type Part = { text: string } | { removed: string[]; added: string[] };

/** Past this many pairs nobody is comparing line by line any more. */
const MAX_PAIRS = 40_000;

function pairUp(removed: string[], added: string[], moved: ReadonlySet<string>): Part[] {
    const [n, m] = [removed.length, added.length];
    if (n === 0 || m === 0 || n * m > MAX_PAIRS) return [{ removed, added }];

    // The likest pairs that keep the order of both.
    const w = m + 1;
    const best = new Float64Array((n + 1) * w);
    const like = new Float64Array(n * m);
    const [a, b] = [removed.map(wordsOf), added.map(wordsOf)];
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            const taken = moved.has(removed[i]) || moved.has(added[j]);
            const score = taken ? 0 : likeness(a[i], b[j]);
            like[i * m + j] = score >= 0.5 ? score : 0;
            best[i * w + j] = Math.max(
                best[(i + 1) * w + j],
                best[i * w + j + 1],
                like[i * m + j] > 0 ? like[i * m + j] + best[(i + 1) * w + j + 1] : 0
            );
        }
    }

    const out: Part[] = [];
    let [fromI, fromJ] = [0, 0];
    const between = (i: number, j: number) => {
        if (i === fromI && j === fromJ) return;
        out.push({ removed: removed.slice(fromI, i), added: added.slice(fromJ, j) });
    };
    let [i, j] = [0, 0];
    while (i < n && j < m) {
        const pair = like[i * m + j];
        if (pair > 0 && best[i * w + j] === pair + best[(i + 1) * w + j + 1]) {
            between(i, j);
            out.push({ text: added[j] });
            i++;
            j++;
            [fromI, fromJ] = [i, j];
        } else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++;
        else j++;
    }
    between(n, m);
    return out;
}

/** The words of a line, without the box: ticking a task does not rewrite it. */
const wordsOf = (line: string): string[] =>
    (CHECKBOX_RE.exec(line)?.[2] ?? line).split(/\s+/).filter(Boolean);

/** The share of words two lines have in common, 0 to 1. */
function likeness(a: string[], b: string[]): number {
    if (a.length === 0 || b.length === 0) return 0;
    const left = [...b];
    let shared = 0;
    for (const word of a) {
        const at = left.indexOf(word);
        if (at < 0) continue;
        left.splice(at, 1);
        shared++;
    }
    return (2 * shared) / (a.length + b.length);
}

// ── Lines that moved ─────────────────────────────────

/**
 * A line taken from one place and put in another is a deletion and an
 * addition, and the other side's edit of it would stay behind in the old
 * place: a task dragged here and ticked there came out twice. So the edit
 * follows the line, and a line both sides moved ends up in one place.
 *
 * False when a line was moved and reworded on one side and reworded on the
 * other: two wordings again, only further apart.
 */
function settleMoves(
    base: string[],
    l: Side,
    r: Side,
    prefer: MergeOptions['prefer'],
    notes: MergeNote[]
): boolean {
    // Two texts of one line.
    const join = (i: number, mine: string, theirs: string): string | null => {
        const was = base[i];
        if (mine === theirs || theirs === was) return mine;
        if (mine === was) return theirs;
        return mergeTask(was, mine, theirs, prefer, notes);
    };

    const [mine, theirs] = [movesIn(base, l, r), movesIn(base, r, l)];
    for (const [i, to] of mine) {
        const other = theirs.get(i);
        if (!other) {
            if (!follow(l, r, i, to, base[i], (moved, edit) => join(i, moved, edit))) return false;
            continue;
        }
        const text = join(i, l.gaps[to.gap][to.at], r.gaps[other.gap][other.at]);
        if (text === null) return false;
        l.gaps[to.gap][to.at] = prefer === 'local' ? text : TAKEN;
        r.gaps[other.gap][other.at] = prefer === 'local' ? TAKEN : text;
        l.fates[i] = r.fates[i] = { kind: 'gone' };
    }
    for (const [i, to] of theirs) {
        if (mine.has(i)) continue;
        if (!follow(r, l, i, to, base[i], (moved, edit) => join(i, edit, moved))) return false;
    }
    dropEchoes(l, r, prefer);
    for (const side of [l, r]) {
        side.gaps = side.gaps.map((gap) => gap.filter((line) => line !== TAKEN));
    }
    return true;
}

/** Marks a line for removal; no note has a line with a break in it. */
const TAKEN = '\n';

interface Place {
    gap: number;
    at: number;
}

function movesIn(base: string[], side: Side, other: Side): Map<number, Place> {
    const put = placesIn(side);
    const count = new Map<string, number>();
    for (const line of base) count.set(line, (count.get(line) ?? 0) + 1);

    const out = new Map<number, Place>();
    base.forEach((line, i) => {
        const { kind } = side.fates[i];
        if (kind !== 'gone' && kind !== 'replaced') return;
        // Only what can be told apart: there may be ten lines saying "---".
        if (line.trim() === '' || count.get(line) !== 1) return;
        // Moved as it was, or already with the edit the other side made to it.
        const edit = other.fates[i];
        const place =
            put.get(line) ??
            (edit.kind === 'changed' ? put.get(edit.text) : null) ??
            // Reworded on the way. Asked only when the other side touched it
            // too: otherwise nothing depends on the answer.
            (edit.kind === 'same' ? null : likest(line));
        if (place) out.set(i, place);
    });
    return out;

    function likest(line: string): Place | null {
        if (put.size * base.length > MAX_PAIRS) return null;
        const words = wordsOf(line);
        let [found, best]: [Place | null, number] = [null, 0.6];
        for (const [text, place] of put) {
            if (count.has(text)) continue;
            const score = likeness(words, wordsOf(text));
            if (score > best) [found, best] = [place, score];
        }
        return found;
    }
}

/**
 * The same line written on both sides in two places is one line: the diff only
 * laid it differently among blank ones, or another tool had carried it over
 * already. Not for a line anybody may write twice — a rule, a table's edge.
 */
function dropEchoes(l: Side, r: Side, prefer: MergeOptions['prefer']): void {
    const [kept, dropped] = prefer === 'local' ? [l, r] : [r, l];
    const [there, here] = [placesIn(kept), placesIn(dropped)];
    for (const [line, to] of here) {
        const place = there.get(line);
        if (!to || !place || place.gap === to.gap) continue;
        if ((line.match(/[\p{L}\p{N}]/gu) ?? []).length < 6) continue;
        dropped.gaps[to.gap][to.at] = TAKEN;
    }
}

/** Where each written line went; null for one that was written more than once. */
function placesIn(side: Side): Map<string, Place | null> {
    const put = new Map<string, Place | null>();
    side.gaps.forEach((lines, gap) =>
        lines.forEach((line, at) => put.set(line, put.has(line) ? null : { gap, at }))
    );
    return put;
}

/**
 * `mover` moved the line; what `editor` made of it goes to the new place.
 * False when both reworded it, which is not for a program to settle.
 */
function follow(
    mover: Side,
    editor: Side,
    i: number,
    to: Place,
    was: string,
    join: (moved: string, edited: string) => string | null
): boolean {
    const fate = editor.fates[i];
    const moved = mover.gaps[to.gap][to.at];
    if (fate.kind === 'changed') {
        const text = moved === was ? fate.text : join(moved, fate.text);
        if (text === null) return false;
        mover.gaps[to.gap][to.at] = text;
        editor.fates[i] = { kind: 'same' };
    } else if (fate.kind !== 'same' && moved === was) {
        // Taken out there, only moved here: moving a line is not writing it.
        mover.gaps[to.gap][to.at] = TAKEN;
    }
    mover.fates[i] = { kind: 'gone' };
    return true;
}

// ── Two additions in one place ───────────────────────

const TIMED_RE = /^\s*[-*]\s+(?:\[.\]\s+)?(\d{1,2}:\d{2})\b/;

/**
 * What both sides wrote between the same two lines: one after the other, what
 * they share once. Entries that begin with an hour go in order of the hour.
 */
function together(first: string[], second: string[], apart: boolean): string[] {
    if (first.length === 0) return second;
    if (second.length === 0) return first;

    // Lines that hang under the line above stay under it.
    const hang = (lines: string[]) => {
        const at = lines.findIndex((line) => !/^\s+\S/.test(line));
        return at < 0 ? lines.length : at;
    };
    const [a, b] = [hang(first), hang(second)];
    const under = union(first.slice(0, a), second.slice(0, b), false);
    const rest = [first.slice(a), second.slice(b)];

    const timed = rest.map(entriesOf);
    if (timed[0] && timed[1]) {
        const said = new Set(timed[0].map((entry) => entry.text));
        const all = [...timed[0], ...timed[1].filter((entry) => !said.has(entry.text))];
        // A stable sort: two entries of one minute stay as they were.
        all.sort((x, y) => x.minutes - y.minutes);
        return [...under, ...all.flatMap((entry) => entry.text.split('\n'))];
    }
    return [...under, ...union(rest[0], rest[1], apart)];
}

/** Lines as entries by the hour, or null when they are not all that. */
function entriesOf(lines: string[]): Array<{ minutes: number; text: string }> | null {
    const out: Array<{ minutes: number; text: string }> = [];
    for (const line of lines) {
        const time = /^\s/.test(line) ? null : TIMED_RE.exec(line);
        const last = out[out.length - 1];
        if (time) {
            const [h, m] = time[1].split(':').map(Number);
            out.push({ minutes: h * 60 + m, text: line });
        } else if (last && /^\s+\S/.test(line)) last.text += `\n${line}`;
        else return null;
    }
    return out.length > 0 ? out : null;
}

/** Plain text, which the next line of plain text would join. */
const isProse = (line = ''): boolean => /^\s*[^\s#>|*+-]/.test(line) && !/^\s*\d+[.)]\s/.test(line);

function union(first: string[], second: string[], apart: boolean): string[] {
    const out: string[] = [];
    let [mine, theirs]: string[][] = [[], []];
    const flush = () => {
        const run = apart && isProse(mine[mine.length - 1]) && isProse(theirs[0]);
        out.push(...mine, ...(run ? [''] : []), ...theirs);
        [mine, theirs] = [[], []];
    };
    for (const hunk of diffLines(first, second)) {
        if (hunk.kind === 'differ') {
            mine.push(...hunk.mine);
            theirs.push(...hunk.theirs);
        } else if (hunk.lines.every((line) => line.trim() === '')) {
            // A blank line is not something both wrote, it is what keeps two
            // paragraphs apart: each keeps its own.
            mine.push(...hunk.lines);
            theirs.push(...hunk.lines);
        } else {
            flush();
            out.push(...hunk.lines);
        }
    }
    flush();
    return out;
}
