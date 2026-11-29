import { Notice, type App } from 'obsidian';
import type { Priority, TaskStatus } from '../../../core/constants';
import { translatorNow } from '../../../core/i18n';
import type { SubTask, Task } from '../../../store/taskSlice';
import type { TaskAttachment } from './taskDetails';
import { TaskWriter } from './taskWriter';
import { plainTitle } from './titleLinks';

/**
 * Finding, linking and resolving tasks and subtasks across notes.
 *
 * A task link in a detail block is written as an ordinary Obsidian wikilink
 * with an arrow (`→ [[Note#^t8k2m4|Parent › Subtask]]`), so clicking it in
 * Obsidian's own editor lands on the exact checkbox line, and clicking it in
 * Zenith opens the task or subtask directly — even after lines above it move.
 */

export interface LinkableItem {
    /** Unique line key (`filePath:lineNumber`). */
    key: string;
    kind: 'task' | 'subtask';
    /** Raw title as stored on the task/subtask. */
    title: string;
    /** Plain readable title with inline markdown/wikilinks stripped to words. */
    plain: string;
    status: TaskStatus;
    priority?: Priority;
    /** Own tags on a task, or inherited parent tags on a subtask for search. */
    tags: string[];
    dueDate?: string;
    dueTime?: string;
    filePath: string;
    /** Vault path without `.md`. */
    notePath: string;
    /** Basename of the note without `.md`. */
    noteName: string;
    lineNumber: number;
    /** Nesting depth (0 for top-level tasks, 1+ for subtasks). */
    depth: number;
    /** Plain titles of ancestor tasks/subtasks from root down to immediate parent. */
    parents: string[];
    /** Key (`filePath:lineNumber`) of the immediate parent, if a subtask. */
    parentKey?: string;
    /** Keys of ancestor tasks/subtasks from root down to immediate parent (parallel to `parents`). */
    parentKeys: string[];
    /**
     * Whether some ancestor is done or cancelled. A subtask left unticked under a
     * finished task is finished with it, so it counts as closed for linking.
     */
    closedAncestor: boolean;
    /** Existing Obsidian `^block-id` on the line, without the `^`. */
    blockId?: string;
    /** Existing Tasks `🆔` ref on the line. */
    ref?: string;
    task?: Task;
    subtask?: SubTask;
}

export interface LinkableMatch {
    item: LinkableItem;
    /** Visual tree indent level to draw in browse mode (0 in search mode). */
    indentDepth: number;
    /** Whether to render the `parents` trail beside/under the title. */
    showBreadcrumb: boolean;
}

export interface SearchLinkableOptions {
    query: string;
    /** Include `done` and `cancelled` tasks/subtasks. */
    includeClosed?: boolean;
    /** Line key (`filePath:lineNumber`) of the task/subtask being edited, to exclude self. */
    excludeKey?: string;
    /** Existing attachments on the owner, so already-linked items are omitted. */
    existingAttachments?: readonly TaskAttachment[];
    limit?: number;
}

const DEFAULT_LIMIT = 80;

const closed = (status: TaskStatus): boolean => status === 'done' || status === 'cancelled';

/** Whether the item is closed itself or sits under a closed task/subtask. */
export function isClosedItem(item: Pick<LinkableItem, 'status' | 'closedAncestor'>): boolean {
    return closed(item.status) || item.closedAncestor;
}

const stripMd = (path: string): string => path.replace(/\.md$/i, '');

const baseName = (path: string): string => stripMd(path).split('/').pop() ?? stripMd(path);

/** Strip characters that would break `[[target|label]]` parsing in `taskDetails`. */
export function sanitizeWikilinkText(text: string): string {
    return text
        .replace(/[[\]|#\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Clean alias text for `[[target|label]]`, keeping subtask parent context concise. */
export function formatLinkLabel(item: Pick<LinkableItem, 'plain' | 'parents'>): string {
    const own = sanitizeWikilinkText(item.plain);
    if (item.parents.length === 0) return own;
    const cleanParents = item.parents.map(sanitizeWikilinkText).filter(Boolean);
    if (cleanParents.length === 0) return own;
    const full = `${cleanParents.join(' › ')} › ${own}`;
    if (full.length <= 64 || cleanParents.length === 1) return full;
    return `${cleanParents[0]} › … › ${own}`;
}

/** Flatten every task and nested subtask in the store into searchable items. */
export function collectLinkableItems(tasks: readonly Task[]): LinkableItem[] {
    const out: LinkableItem[] = [];

    const walkSubtasks = (
        subs: readonly SubTask[],
        rootTask: Task,
        parents: string[],
        parentKeys: string[],
        ancestorClosed: boolean,
        depth: number
    ) => {
        const notePath = stripMd(rootTask.filePath);
        const noteName = baseName(rootTask.filePath);
        for (const sub of subs) {
            // Skip synthetic goal-step duplicates: `store.tasks` only holds real parsed tasks,
            // while `listedTasks` adds `goal` rows only in view selectors. Guard anyway.
            const key = `${rootTask.filePath}:${sub.lineNumber}`;
            const plain = plainTitle(sub.title).trim() || sub.title.trim();
            out.push({
                key,
                kind: 'subtask',
                title: sub.title,
                plain,
                status: sub.status,
                tags: rootTask.tags,
                dueDate: sub.dueDate ?? rootTask.dueDate,
                dueTime: sub.dueTime,
                filePath: rootTask.filePath,
                notePath,
                noteName,
                lineNumber: sub.lineNumber,
                depth,
                parents,
                parentKey: parentKeys[parentKeys.length - 1],
                parentKeys,
                closedAncestor: ancestorClosed,
                blockId: sub.blockId,
                ref: sub.ref,
                subtask: sub,
            });
            if (sub.subtasks.length > 0) {
                walkSubtasks(
                    sub.subtasks,
                    rootTask,
                    [...parents, plain],
                    [...parentKeys, key],
                    ancestorClosed || closed(sub.status),
                    depth + 1
                );
            }
        }
    };

    for (const task of tasks) {
        if (task.goal) continue;
        const key = `${task.filePath}:${task.lineNumber}`;
        const plain = plainTitle(task.title).trim() || task.title.trim();
        const notePath = stripMd(task.filePath);
        const noteName = baseName(task.filePath);
        out.push({
            key,
            kind: 'task',
            title: task.title,
            plain,
            status: task.status,
            priority: task.priority,
            tags: task.tags,
            dueDate: task.dueDate,
            dueTime: task.dueTime,
            filePath: task.filePath,
            notePath,
            noteName,
            lineNumber: task.lineNumber,
            depth: 0,
            parents: [],
            parentKeys: [],
            closedAncestor: false,
            blockId: task.blockId,
            ref: task.ref,
            task,
        });
        if (task.subtasks.length > 0) {
            walkSubtasks(task.subtasks, task, [plain], [key], closed(task.status), 1);
        }
    }

    return out;
}

/** Parse `#^blockId` and note path out of a wikilink target. */
export function parseTaskLinkTarget(target: string): {
    notePart: string;
    blockId?: string;
    heading?: string;
} {
    const trimmed = target.trim().replace(/^!?\[\[|\]\]$/g, '');
    const hashIdx = trimmed.indexOf('#');
    if (hashIdx < 0) return { notePart: stripMd(trimmed) };
    const notePart = stripMd(trimmed.slice(0, hashIdx));
    const fragment = trimmed.slice(hashIdx + 1).trim();
    if (fragment.startsWith('^')) {
        const blockId = fragment.slice(1).trim();
        return { notePart, blockId: blockId || undefined };
    }
    return { notePart, heading: fragment || undefined };
}

function noteMatches(item: LinkableItem, notePart: string): boolean {
    if (!notePart) return true;
    const want = stripMd(notePart).toLowerCase();
    return (
        item.notePath.toLowerCase() === want ||
        item.filePath.toLowerCase() === want ||
        item.noteName.toLowerCase() === want
    );
}

/**
 * Find the live task or subtask an attachment points to, if it is in the store.
 *
 * Matches `#^blockId` first (surviving renames, line shifts and cross-file
 * moves), then falls back to note + title/alias matching for hand-written links.
 */
export function resolveLinkedTask(
    tasks: readonly Task[],
    attachment: Pick<TaskAttachment, 'kind' | 'target' | 'label'>
): LinkableItem | undefined {
    if (attachment.kind !== 'task') return undefined;
    const items = collectLinkableItems(tasks);
    return resolveFromItems(items, attachment);
}

export function resolveFromItems(
    items: readonly LinkableItem[],
    attachment: Pick<TaskAttachment, 'kind' | 'target' | 'label'>
): LinkableItem | undefined {
    if (attachment.kind !== 'task') return undefined;
    const { notePart, blockId, heading } = parseTaskLinkTarget(attachment.target);

    if (blockId) {
        const exactFile = items.find(
            (it) => it.blockId === blockId && (!notePart || noteMatches(it, notePart))
        );
        if (exactFile) return exactFile;
        const movedFile = items.find((it) => it.blockId === blockId);
        if (movedFile) return movedFile;
    }

    const candidates = notePart ? items.filter((it) => noteMatches(it, notePart)) : items;
    const wantedNames = [attachment.label, heading]
        .filter((s): s is string => !!s?.trim())
        .map((s) => s.trim().toLowerCase());

    for (const want of wantedNames) {
        const byLabel = candidates.find(
            (it) =>
                it.plain.toLowerCase() === want ||
                formatLinkLabel(it).toLowerCase() === want
        );
        if (byLabel) return byLabel;
        // Also match the leaf segment of `Parent › Child`.
        if (want.includes('›')) {
            const leaf = want.split('›').pop()?.trim();
            if (leaf) {
                const hit = candidates.find((it) => it.plain.toLowerCase() === leaf);
                if (hit) return hit;
            }
        }
    }

    return undefined;
}

/** Whether `item` is already linked in `attachments`. */
export function isAlreadyLinked(
    items: readonly LinkableItem[],
    attachments: readonly TaskAttachment[],
    item: LinkableItem
): boolean {
    for (const att of attachments) {
        if (att.kind !== 'task') continue;
        const resolved = resolveFromItems(items, att);
        if (resolved && resolved.key === item.key) return true;
    }
    return false;
}

/** Subsequence fuzzy check for short typos/abbreviations when substring doesn't hit. */
function isSubsequence(needle: string, haystack: string): boolean {
    if (needle.length < 2 || needle.length > haystack.length) return false;
    let i = 0;
    for (let j = 0; j < haystack.length && i < needle.length; j++) {
        if (haystack[j] === needle[i]) i++;
    }
    return i === needle.length;
}

/** Score a candidate against a non-empty search query; returns `null` when it doesn't match. */
function scoreCandidate(item: LinkableItem, rawQuery: string): number | null {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return 0;

    const tokens = q.split(/\s+/).filter(Boolean);
    const titleLower = item.plain.toLowerCase();
    const parentsLower = item.parents.join(' ').toLowerCase();
    const noteLower = item.noteName.toLowerCase();
    const tagsLower = item.tags.map((t) => t.toLowerCase());

    const tagTokens = tokens.filter((tok) => tok.startsWith('#') && tok.length > 1);
    const wordTokens = tokens.filter((tok) => !tok.startsWith('#'));

    // Every `#tag` token must match one of the item's tags.
    for (const tagTok of tagTokens) {
        const wantTag = tagTok.slice(1);
        if (!tagsLower.some((t) => t === wantTag || t.startsWith(`${wantTag}/`) || t.includes(wantTag))) {
            return null;
        }
    }

    if (wordTokens.length === 0) {
        return isClosedItem(item) ? 50 : 100;
    }

    const fullHaystack = `${titleLower} ${parentsLower} ${noteLower} ${tagsLower.join(' ')}`;
    let score = 0;

    // Bonus for full phrase match in title.
    const phrase = wordTokens.join(' ');
    if (titleLower === phrase) score += 1000;
    else if (titleLower.startsWith(phrase)) score += 700;
    else if (titleLower.includes(phrase)) score += 450;

    for (const tok of wordTokens) {
        if (titleLower === tok) {
            score += 300;
        } else if (titleLower.startsWith(tok)) {
            score += 220;
        } else if (
            titleLower.includes(` ${tok}`) ||
            titleLower.includes(`-${tok}`) ||
            titleLower.includes(`/${tok}`)
        ) {
            score += 180;
        } else if (titleLower.includes(tok)) {
            score += 130;
        } else if (parentsLower.includes(tok)) {
            score += 85;
        } else if (tagsLower.some((t) => t.includes(tok))) {
            score += 75;
        } else if (noteLower.includes(tok)) {
            score += 65;
        } else if (wordTokens.length === 1 && isSubsequence(tok, titleLower)) {
            score += 35;
        } else if (!fullHaystack.includes(tok)) {
            return null;
        }
    }

    // Prefer active tasks over closed ones at similar relevance, and slightly
    // prefer in-progress ones when equally matched.
    if (isClosedItem(item)) score -= 40;
    else if (item.status === 'in-progress') score += 20;
    else score += 15;

    return score;
}

/**
 * Filter and rank tasks & subtasks for the task link picker.
 *
 * - Empty query: keeps natural parent → subtask tree order, computing visual
 *   `indentDepth` from visible ancestors and surfacing `showBreadcrumb` when an
 *   open subtask's parent is filtered out.
 * - Non-empty query: ranks across title, parent trail, `#tags` and note name,
 *   showing parent breadcrumbs on all subtasks so identically named steps
 *   ("Review", "Tests") are never ambiguous.
 */
export function searchLinkableItems(
    items: readonly LinkableItem[],
    options: SearchLinkableOptions
): LinkableMatch[] {
    const {
        query,
        includeClosed = false,
        excludeKey,
        existingAttachments = [],
        limit = DEFAULT_LIMIT,
    } = options;

    const trimmed = query.trim();

    const eligible = items.filter((item) => {
        if (excludeKey && item.key === excludeKey) return false;
        if (!includeClosed && isClosedItem(item)) return false;
        if (existingAttachments.length > 0 && isAlreadyLinked(items, existingAttachments, item)) {
            return false;
        }
        return true;
    });

    if (!trimmed) {
        // Order open roots before closed roots when `All` is toggled on, while
        // keeping every root's subtasks directly underneath their root.
        const ordered = includeClosed ? orderRootsOpenFirst(eligible) : eligible;
        const sliced = ordered.slice(0, limit);
        const visibleIndent = new Map<string, number>();
        return sliced.map((item) => {
            const parentIndent = item.parentKey ? visibleIndent.get(item.parentKey) : undefined;
            const indentDepth = parentIndent !== undefined ? parentIndent + 1 : 0;
            visibleIndent.set(item.key, indentDepth);
            return {
                item,
                indentDepth,
                showBreadcrumb: item.depth > 0 && indentDepth === 0,
            };
        });
    }

    const scored: Array<{ item: LinkableItem; score: number }> = [];
    for (const item of eligible) {
        const score = scoreCandidate(item, trimmed);
        if (score !== null) scored.push({ item, score });
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (a.item.depth !== b.item.depth) return a.item.depth - b.item.depth;
        return a.item.plain.localeCompare(b.item.plain);
    });

    return scored.slice(0, limit).map(({ item }) => ({
        item,
        indentDepth: 0,
        showBreadcrumb: item.parents.length > 0,
    }));
}

function orderRootsOpenFirst(items: readonly LinkableItem[]): LinkableItem[] {
    // Group by top-level root slice so subtasks stay under their parent task.
    const openChunk: LinkableItem[] = [];
    const closedChunk: LinkableItem[] = [];
    let currentTarget: LinkableItem[] = openChunk;
    for (const item of items) {
        if (item.depth === 0) {
            currentTarget = isClosedItem(item) ? closedChunk : openChunk;
        }
        currentTarget.push(item);
    }
    return [...openChunk, ...closedChunk];
}

/** A linked task in the list under a task: alone, or a group of links sharing a parent. */
export type TaskLinkNode<T> =
    | {
          type: 'link';
          entry: T;
          item: LinkableItem;
          /** Its title, after whatever parent trail its group already shows. */
          label: string;
      }
    | {
          type: 'group';
          /** Key of the deepest task/subtask named in the header. */
          key: string;
          /** The shared parent trail (`Course › Module`), single-branch chains folded into one. */
          label: string;
          /** Links pointing at the header task itself, when it is linked too. */
          self: Array<{ entry: T; item: LinkableItem }>;
          children: TaskLinkNode<T>[];
      };

interface LinkTrie<T> {
    key: string;
    plain: string;
    line: number;
    links: Array<{ entry: T; item: LinkableItem }>;
    children: Map<string, LinkTrie<T>>;
}

const lineOfKey = (key: string): number => Number(key.slice(key.lastIndexOf(':') + 1)) || 0;

/** `A › B › C`, shortened to `A › … › C` when long (as `formatLinkLabel`). */
function joinTrail(parts: readonly string[]): string {
    const clean = parts.map(sanitizeWikilinkText).filter(Boolean);
    const full = clean.join(' › ');
    if (full.length <= 64 || clean.length <= 2) return full;
    return `${clean[0]} › … › ${clean[clean.length - 1]}`;
}

/**
 * Arrange linked tasks into a tree by their parents, recursively: links that
 * share a parent task (or subtask) gather under it, a parent that only leads
 * on to one branch is folded into its child's header (`Course › Module`), and a
 * link that shares nothing with the others stays a single chip with its trail.
 * Siblings keep their order in the note; top-level entries keep the order given.
 */
export function groupTaskLinks<T>(
    entries: ReadonlyArray<{ entry: T; item: LinkableItem }>
): TaskLinkNode<T>[] {
    const root: LinkTrie<T> = { key: '', plain: '', line: 0, links: [], children: new Map() };

    for (const { entry, item } of entries) {
        const keys = [...item.parentKeys, item.key];
        const labels = [...item.parents, item.plain];
        let node = root;
        keys.forEach((key, i) => {
            let next = node.children.get(key);
            if (!next) {
                next = { key, plain: labels[i] ?? '', line: lineOfKey(key), links: [], children: new Map() };
                node.children.set(key, next);
            }
            node = next;
        });
        node.links.push({ entry, item });
    }

    const sortedChildren = (node: LinkTrie<T>): LinkTrie<T>[] =>
        [...node.children.values()].sort((a, b) => a.line - b.line);

    const render = (node: LinkTrie<T>, prefix: string[]): TaskLinkNode<T>[] => {
        const trail = [...prefix, node.plain];
        if (node.links.length === 0 && node.children.size === 1) {
            return render(node.children.values().next().value as LinkTrie<T>, trail);
        }
        if (node.children.size === 0) {
            const label = joinTrail(trail);
            return node.links.map(({ entry, item }) => ({ type: 'link', entry, item, label }));
        }
        return [
            {
                type: 'group',
                key: node.key,
                label: joinTrail(trail),
                self: node.links,
                children: sortedChildren(node).flatMap((child) => render(child, [])),
            },
        ];
    };

    return [...root.children.values()].flatMap((child) => render(child, []));
}

/** Mint a fresh 6-char block id (`^t...`) unused by any task or subtask in the vault. */
export function newBlockId(tasks: readonly Task[], random: () => number = Math.random): string {
    const used = new Set<string>();
    for (const item of collectLinkableItems(tasks)) {
        if (item.blockId) used.add(item.blockId);
        if (item.ref) used.add(item.ref);
    }
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    for (;;) {
        let id = 't';
        for (let i = 0; i < 5; i++) id += alphabet[Math.floor(random() * alphabet.length)];
        if (!used.has(id)) return id;
    }
}

/** Build the `TaskAttachment` for a chosen task or subtask. */
export function buildTaskAttachment(item: LinkableItem, blockId?: string | null): TaskAttachment {
    const label = formatLinkLabel(item);
    if (blockId) {
        return {
            kind: 'task',
            target: `${item.notePath}#^${blockId}`,
            label: label || undefined,
        };
    }
    const cleanHeading = sanitizeWikilinkText(item.plain);
    return {
        kind: 'task',
        target: cleanHeading ? `${item.notePath}#${cleanHeading}` : item.notePath,
        label: label || undefined,
    };
}

/**
 * Ensure the chosen task/subtask has a `^block-id` in its note (when the note
 * exists in the vault) and return the ready-to-save `TaskAttachment`.
 */
export async function createTaskLinkAttachment(
    app: App,
    tasks: readonly Task[],
    item: LinkableItem
): Promise<TaskAttachment> {
    if (item.blockId) return buildTaskAttachment(item, item.blockId);
    const candidate = newBlockId(tasks);
    const written = await new TaskWriter(app).ensureBlockIdInFile(
        item.filePath,
        item.lineNumber,
        item.title,
        candidate
    );
    return buildTaskAttachment(item, written);
}

/**
 * Link `picked` directly onto an existing task or subtask line from its context
 * menu — stamping `^block-id` on `picked` and appending `→ [[...]]` under `owner`.
 */
export async function linkTaskToLine(
    app: App,
    tasks: readonly Task[],
    owner: { filePath: string; lineNumber: number; title: string },
    picked: LinkableItem
): Promise<boolean> {
    const t = translatorNow();
    try {
        const attachment = await createTaskLinkAttachment(app, tasks, picked);
        const ok = await new TaskWriter(app).appendAttachmentInFile(
            owner.filePath,
            owner.lineNumber,
            owner.title,
            attachment
        );
        if (!ok) new Notice(t('tasks.error.update'));
        return ok;
    } catch (err) {
        console.error('Zenith: failed to link task:', err);
        new Notice(t('tasks.error.save'));
        return false;
    }
}
