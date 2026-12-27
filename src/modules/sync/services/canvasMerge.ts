import { parseCanvas, reinsert, serializeCanvas } from './canvasFormat';
import type { CanvasData, CanvasEdge, CanvasNode, PreservedEntry } from './canvasFormat';
import { mergeMarkdown, type MergeNote, type MergeOptions, type MergeOutcome } from './conflictResolve';

/**
 * Reconcile two versions of a `.canvas` file by structure rather than by line.
 *
 * A canvas is JSON, and `mergeMarkdown` sees JSON as prose: the moment both
 * devices touch a canvas its lines differ on both sides, the merger correctly
 * refuses, and the user gets two files to reconcile by hand. That is safe but
 * far too blunt, because the common case is not a conflict at all — two devices
 * that moved different cards have made two independent edits to one document.
 *
 * Nodes and edges carry stable ids, which is what makes a real merge possible:
 * work can be matched up instead of guessed at from position in the file.
 *
 * With the version both sides last agreed on (`MergeOptions#base`) every card
 * is judged against what it was: see {@link mergeWithBase}.
 *
 * WHAT IT CANNOT DO WITHOUT ONE — a first sync, storage the system cleared.
 * That is a two-way merge, and two facts follow from it.
 *
 * A node on one side only is ambiguous: added here, or deleted there. It is
 * kept. Restoring a card someone deleted is visible and one keystroke to undo;
 * dropping a card someone drew is invisible and permanent.
 *
 * A node that differs on both sides cannot be told apart from a node only one
 * side touched, so `prefer` picks a winner and the other side's version of that
 * node is lost. Two devices that each moved a different card will therefore
 * keep one set of positions rather than both. That is the same bargain
 * `mergeMarkdown` already strikes on frontmatter scalars, and it buys the thing
 * a line merge cannot do at all: cards and arrows added on either side all
 * survive, instead of the whole file being refused.
 */

type Side = 'local' | 'remote';

function sameShape(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

/** Merge one id-keyed collection, preferring `opts.prefer` on a real clash. */
function mergeById<T extends { id: string }>(
    local: readonly T[],
    remote: readonly T[],
    prefer: Side,
    onClash: (item: T) => void
): T[] {
    const remoteById = new Map(remote.map((item) => [item.id, item]));
    const seen = new Set<string>();
    const merged: T[] = [];

    // Local order first: node order is Obsidian's z-order, and the side the
    // user is looking at should keep its stacking.
    for (const mine of local) {
        seen.add(mine.id);
        const theirs = remoteById.get(mine.id);
        if (!theirs || sameShape(mine, theirs)) {
            merged.push(mine);
            continue;
        }
        onClash(mine);
        merged.push(prefer === 'local' ? mine : theirs);
    }

    for (const theirs of remote) {
        if (!seen.has(theirs.id)) merged.push(theirs);
    }

    return merged;
}

/**
 * What neither side's parser understood — another plugin's nodes, a newer
 * Obsidian's — from both sides: local's where they stood, remote's that local
 * does not have after everything else. Writing the merge without them deleted
 * them from the file.
 */
function mergePreserved(
    local: readonly PreservedEntry[],
    remote: readonly PreservedEntry[],
    keptCount: number
): PreservedEntry[] {
    const idOf = (value: unknown) =>
        value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string'
            ? (value as { id: string }).id
            : null;
    const localIds = new Set(local.map((e) => idOf(e.value)).filter((id): id is string => !!id));
    const localShapes = new Set(local.map((e) => JSON.stringify(e.value)));
    const out = [...local];
    let at = keptCount + local.length;
    for (const entry of remote) {
        const id = idOf(entry.value);
        if (id ? localIds.has(id) : localShapes.has(JSON.stringify(entry.value))) continue;
        out.push({ at: at++, value: entry.value });
    }
    return out;
}

// ── Knowing the common version ───────────────────────

type Item = Record<string, unknown>;

/** One card or arrow in the end, and whether it is still there. */
interface Settled {
    value: unknown;
    kept: boolean;
}

/** Moved or resized is one change: half of it from each side is neither's. */
const PLACE = ['x', 'y', 'width', 'height'];

/**
 * Every card and arrow against what it was, field by field: one moved here and
 * recoloured there is two edits. What was deleted on one side and not touched
 * on the other is gone; what was touched stays, and so does a card some arrow
 * that stays is tied to — Obsidian refuses a whole canvas over a loose arrow.
 *
 * Null when a card's text, or a label, was written two ways.
 */
function mergeWithBase(
    base: CanvasData,
    mine: CanvasData,
    theirs: CanvasData,
    prefer: Side,
    notes: MergeNote[]
): CanvasData | null {
    const all = [base, mine, theirs];
    const nodesOf = all.map((data) => byKey(reinsert(data.nodes, data.preserved?.nodes ?? [])));
    const edgesOf = all.map((data) => byKey(reinsert(data.edges, data.preserved?.edges ?? [])));
    const nodes = settleItems(nodesOf, 'node', prefer, notes);
    const edges = nodes && settleItems(edgesOf, 'edge', prefer, notes);
    const rest = edges && mergeFields(base.rest, mine.rest ?? {}, theirs.rest ?? {}, prefer);
    if (!rest) return null;

    for (const { value, kept } of edges.values()) {
        if (!kept || !isItem(value)) continue;
        for (const end of [value.fromNode, value.toNode]) {
            const node = nodes.get(end as string);
            if (node) node.kept = true;
        }
    }
    return {
        // Read by the parser on both sides, known or not, and written as read.
        nodes: inOrder(nodes, nodesOf, prefer) as CanvasNode[],
        edges: inOrder(edges, edgesOf, prefer) as CanvasEdge[],
        rest: rest.value,
    };
}

const isItem = (value: unknown): value is Item =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const byKey = (items: readonly unknown[]): Map<string, unknown> =>
    new Map(
        items.map((item) => [
            isItem(item) && typeof item.id === 'string' ? item.id : JSON.stringify(item),
            item,
        ])
    );

function settleItems(
    [base, mine, theirs]: Array<Map<string, unknown>>,
    kind: 'node' | 'edge',
    prefer: Side,
    notes: MergeNote[]
): Map<string, Settled> | null {
    const out = new Map<string, Settled>();
    for (const key of new Set([...mine.keys(), ...theirs.keys()])) {
        const [b, l, r] = [base.get(key), mine.get(key), theirs.get(key)];
        if (l === undefined || r === undefined) {
            const value = l ?? r;
            out.set(key, { value, kept: b === undefined || !sameShape(value, b) });
            continue;
        }
        if (!isItem(l) || !isItem(r)) {
            out.set(key, { value: l, kept: true });
            continue;
        }
        const merged = mergeFields(isItem(b) ? b : undefined, l, r, prefer);
        if (!merged) return null;
        if (merged.clash) notes.push({ kind, key, detail: describe(l, kind) });
        out.set(key, { value: merged.value, kept: true });
    }
    return out;
}

function mergeFields(
    base: Item | undefined,
    mine: Item,
    theirs: Item,
    prefer: Side
): { value: Item; clash: boolean } | null {
    if (base && sameShape(theirs, base)) return { value: mine, clash: false };
    if (base && sameShape(mine, base)) return { value: theirs, clash: false };
    // Turned into a note on one side and edited on the other: the edit has
    // nowhere to go in what the card has become.
    if (mine.type !== theirs.type) return null;

    const value: Item = {};
    let clash = false;
    const place = (item: Item | undefined) => item && PLACE.map((key) => item[key]);
    for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
        const placed = PLACE.includes(key);
        const [b, l, r] = [base, mine, theirs].map((item) => (placed ? place(item) : item?.[key]));
        let side: Item;
        if (sameShape(l, r) || sameShape(r, b)) side = mine;
        else if (sameShape(l, b)) side = theirs;
        else if (l === undefined || r === undefined) side = l === undefined ? theirs : mine;
        else if (key === 'label') return null;
        else if (key === 'text' && typeof l === 'string' && typeof r === 'string') {
            const text = mergeMarkdown(l, r, { base: typeof b === 'string' ? b : null, prefer });
            if (text.kind === 'unmergeable') return null;
            value[key] = text.kind === 'merged' ? text.text : l;
            continue;
        } else {
            side = prefer === 'local' ? mine : theirs;
            clash = true;
        }
        if (side[key] !== undefined) value[key] = side[key];
    }
    return { value, clash };
}

/**
 * File order is what lies on top of what. The side that changed it leads; when
 * neither or both did, the earlier edit, so both devices write the same file.
 */
function inOrder(
    settled: Map<string, Settled>,
    [base, mine, theirs]: Array<Map<string, unknown>>,
    prefer: Side
): unknown[] {
    const shared = (side: Map<string, unknown>) =>
        [...side.keys()].filter((key) => base.has(key) && mine.has(key) && theirs.has(key)).join();
    const [mineMoved, theirsMoved] = [mine, theirs].map((side) => shared(side) !== shared(base));
    const mineLeads = mineMoved === theirsMoved ? prefer === 'remote' : mineMoved;
    const [first, second] = mineLeads ? [mine, theirs] : [theirs, mine];
    return [...new Set([...first.keys(), ...second.keys()])].flatMap((key) => {
        const item = settled.get(key);
        return item?.kept ? [item.value] : [];
    });
}

const describe = (item: Item, kind: 'node' | 'edge'): string => {
    const named = [item.text, item.file, item.url, item.label].find((v) => typeof v === 'string');
    const line = named?.trim().split(/\r?\n/)[0].slice(0, 60);
    return line || (kind === 'edge' ? 'arrow' : 'card');
};

function describeNode(node: CanvasNode): string {
    if (node.type === 'text') return node.text.trim().split(/\r?\n/)[0].slice(0, 60) || 'card';
    if (node.type === 'file') return node.file;
    if (node.type === 'link') return node.url;
    return node.label?.trim() || 'group';
}

export function mergeCanvas(local: string, remote: string, opts: MergeOptions): MergeOutcome {
    let mine: CanvasData;
    let theirs: CanvasData;
    try {
        mine = parseCanvas(local);
        theirs = parseCanvas(remote);
    } catch {
        // Corrupt on one side: keeping both copies is the only honest answer.
        return { kind: 'unmergeable', reason: 'not_canvas' };
    }

    if (serializeCanvas(mine) === serializeCanvas(theirs)) return { kind: 'identical' };

    const notes: MergeNote[] = [];
    const base = typeof opts.base === 'string' ? readBase(opts.base) : null;
    if (base) {
        const whole = mergeWithBase(base, mine, theirs, opts.prefer, notes);
        return whole
            ? { kind: 'merged', text: serializeCanvas(whole), notes }
            : { kind: 'unmergeable', reason: 'prose_diverged' };
    }
    const nodes = mergeById<CanvasNode>(mine.nodes, theirs.nodes, opts.prefer, (node) =>
        notes.push({ kind: 'node', key: node.id, detail: describeNode(node) })
    );

    // No dangling-edge filter is needed here, and adding one would be dead
    // code: `parseCanvas` drops edges with a missing endpoint on the way in,
    // and nodes are only ever unioned, so every endpoint that arrived survives.
    // Obsidian rejects a whole canvas over one dangling edge, so the guarantee
    // matters — it just belongs in the parser, where it already is.
    const edges = mergeById<CanvasEdge>(mine.edges, theirs.edges, opts.prefer, (edge) =>
        notes.push({ kind: 'edge', key: edge.id, detail: edge.label?.trim() || 'arrow' })
    );

    // Deliberately not short-circuiting when the result equals the local side:
    // `identical` means the two inputs agreed, and reporting it because the
    // merge happened to resolve local's way would tell the engine a different
    // thing than what occurred.
    const preserved = {
        nodes: mergePreserved(mine.preserved?.nodes ?? [], theirs.preserved?.nodes ?? [], nodes.length),
        edges: mergePreserved(mine.preserved?.edges ?? [], theirs.preserved?.edges ?? [], edges.length),
    };
    const rest =
        opts.prefer === 'local'
            ? { ...theirs.rest, ...mine.rest }
            : { ...mine.rest, ...theirs.rest };
    return { kind: 'merged', text: serializeCanvas({ nodes, edges, preserved, rest }), notes };
}

function readBase(text: string): CanvasData | null {
    try {
        return parseCanvas(text);
    } catch {
        return null;
    }
}
