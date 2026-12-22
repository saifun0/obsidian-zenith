import { App, Notice, TFile, TFolder, normalizePath } from 'obsidian';
import { translateNow } from '../../../core/i18n';
import { noteLocalEdit } from '../../../core/localEdits';
import {
    applyTaskPatch,
    buildTaskLine,
    parseTaskText,
    isRecurrenceUnderstood,
    nextRecurrenceDate,
    daysBetweenIso,
    shiftIsoDate,
    type TaskInput,
    type TaskPatch,
} from './taskFormat';
import {
    addToWeek,
    addToWeekCount,
    buildDetailLines,
    detailLines,
    detailRange,
    parseDetails,
    writeDetails,
    type TaskAttachment,
    type TaskDetails,
} from './taskDetails';
import { charFromStatus, type TaskStatus } from '../../../core/constants';
import { getTodayString } from '../../../core/dateUtils';
import {
    moveBlock,
    extractBlock,
    insertBlock,
    insertUnder,
    findBlock,
    nestUnder,
    type DropPosition,
} from './taskMove';
import { insertTextUnderHeading, appendBlock } from '../../../services/markdownSections';
import type { TaskTarget } from './taskTarget';

/** A `- [ ]` / `* [x]` / `[/]` / `[-]` checkbox line (safety check before deleting). */
const CHECKBOX_LINE_RE = /^\s*[-*]\s*\[[^\]]\]/;
/** Splits a checkbox line into: indent+marker, status char, body. */
const CHECKBOX_PARTS_RE = /^(\s*[-*]\s+)\[([^\]])\]\s?(.*)$/;

/** File that new tasks are appended to (inside the configured tasks folder). */
const DEFAULT_TASK_FILE = 'Zenith Inbox.md';

/**
 * The date stamps a status change owns: ✅ when finished, ❌ when given up on.
 * Each status clears the other's, so moving a task back to "to do" leaves no
 * date claiming it ended.
 */
function outcomeStamps(status: TaskStatus, today: string): TaskPatch {
    return {
        doneDate: status === 'done' ? today : null,
        cancelledDate: status === 'cancelled' ? today : null,
    };
}

export type NewTaskInput = TaskInput;

/**
 * TaskWriter — persists task mutations back to the Markdown files in the vault.
 * Uses `vault.process` (atomic read-modify-write) so concurrent edits don't
 * clobber each other.
 */
/**
 * Is this checkbox line still the task the caller was shown?
 *
 * The comparison is of TITLES, not of raw lines. A line legitimately changes
 * without the task changing — a completion date gets stamped, a priority
 * marker is added, a tag is edited elsewhere — and a raw comparison would
 * refuse a delete the user is entitled to, which trains them to ignore the
 * refusal. The title is the part they read and pointed at.
 */
function titlesMatch(body: string, expected: string): boolean {
    const found = parseTaskText(body, { priority: 'none', tags: [] }).title.trim();
    return found === expected.trim();
}

/**
 * The next occurrence of a recurring task, or null if the task doesn't recur
 * or has no date to recur from. Dates are shifted by the same delta so their
 * spacing is preserved.
 *
 * It is the finished line with a few things changed, not a new line built
 * from what was understood of it — so whatever else the line carries comes
 * along. What is left behind is what belonged to the occurrence that was
 * done: its outcome stamp, the time spent on it, its block link and 🆔
 * (another line with the same ones would break every link and dependency on
 * them) and its ⛔, which the Tasks plugin drops for the same reason. A `➕`
 * becomes today, since that is when this one was made.
 */
function recurrenceRollover(body: string, prefix: string, today: string): string | null {
    const parsed = parseTaskText(body, { priority: 'none', tags: [] });
    if (!parsed.recurrence) return null;

    const ref = parsed.dueDate ?? parsed.scheduledDate ?? parsed.startDate;
    if (!ref) return null;

    // `today` matters only to `when done`, which counts from the day of completion.
    const next = nextRecurrenceDate(parsed.recurrence, ref, today);
    if (!next) return null;

    const delta = daysBetweenIso(ref, next);
    const shift = (date: string | undefined) => (date ? shiftIsoDate(date, delta) : undefined);
    return `${prefix}[ ] ${applyTaskPatch(body, {
        dueDate: shift(parsed.dueDate),
        scheduledDate: shift(parsed.scheduledDate),
        startDate: shift(parsed.startDate),
        createdDate: parsed.createdDate ? today : undefined,
        // The hour repeats with the day: a weekly class is at the same time
        // next week, and it stays because nothing here removes it. Time
        // *spent* does not — it belongs to the occurrence that was worked on.
        spentMinutes: null,
        doneDate: null,
        cancelledDate: null,
        id: null,
        dependsOn: null,
        blockLink: null,
    })}`;
}

/**
 * Whether a note is written with Windows line endings: more of its line breaks
 * are `\r\n` than bare `\n`. A mixed file keeps whichever it mostly has.
 */
function usesCrlf(text: string): boolean {
    const crlf = text.match(/\r\n/g)?.length ?? 0;
    if (crlf === 0) return false;
    const all = text.match(/\n/g)?.length ?? 0;
    return crlf >= all - crlf;
}

/** Where {@link TaskWriter.addTask} put a task: enough to take it back. */
export interface AddedTask {
    filePath: string;
    /** The task's line exactly as written. */
    line: string;
}

/**
 * Where the lines a task owns end — `[lineIdx, end)`.
 *
 * A task is its checkbox line and everything indented under it: the
 * description, the attachments, and its subtasks with theirs. Taking a task
 * out of a note means taking all of that. It used to mean the line and its
 * description only, which left the subtasks standing in the note with nothing
 * above them — and a checkbox with no task above it is a task: delete one with
 * two subtasks and the list showed two new tasks in its place.
 *
 * The block is the same one a drag carries (`findBlock`). That knows `-` and
 * `*` bullets; for a `+` one the detail lines are still the task's own.
 */
function ownedEnd(lines: string[], lineIdx: number): number {
    const block = findBlock(lines, lineIdx);
    return block ? block.end + 1 : detailRange(lines, lineIdx).end;
}

export class TaskWriter {
    constructor(private readonly app: App) {}

    /**
     * `vault.process`, with the file's line endings handled once for every edit.
     *
     * Everything below splits on `\n` and matches lines with `$`, which a line
     * ending in `\r` never satisfies — so in a note written on Windows (or
     * checked out by git with autocrlf) the tasks were listed but nothing done
     * to them took: ticking one off, editing it, deleting it all quietly came
     * back false. The edits see the text with plain `\n`, and the file gets its
     * own endings back. An edit that changes nothing leaves the file alone.
     */
    private process(file: TFile, edit: (data: string) => string): Promise<string> {
        return this.app.vault.process(file, (data) => {
            const crlf = usesCrlf(data);
            const plain = crlf ? data.replace(/\r\n/g, '\n') : data;
            const edited = edit(plain);
            if (edited === plain) return data;
            noteLocalEdit(file.path);
            return crlf ? edited.replace(/\r?\n/g, '\r\n') : edited;
        });
    }

    /** A read for line work: the text with plain `\n`, whatever the file uses. */
    private async read(file: TFile): Promise<string> {
        return (await this.app.vault.read(file)).replace(/\r\n/g, '\n');
    }

    /**
     * Set a task's 4-state status.
     *
     * Marking done stamps a ✅ completion date and, for recurring tasks, inserts
     * the next occurrence above; cancelling stamps ❌ instead. Both are the
     * Tasks-plugin conventions, so a note still means the same thing to other
     * readers — and either way the previous stamp is cleared first, so moving a
     * task back to "to do" leaves no date claiming it ended.
     *
     * A line that says `🏁 delete` is removed once done, as the Tasks plugin
     * removes it. Returns true on success.
     */
    async setStatusInFile(
        filePath: string,
        lineNumber: number,
        status: TaskStatus,
        expectedTitle: string
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        let ok = false;
        /** A repeat rule this engine cannot read, met while completing the task. */
        let unreadRule: string | null = null;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;

            const m = lines[idx].match(CHECKBOX_PARTS_RE);
            if (!m) return data;
            // Same catch as `deleteTaskInFile`, for the same reason: a line
            // number is only true of the file as it was last parsed. Stamping
            // the wrong task done writes a completion date into somebody's
            // note for work they did not do — and for a recurring line, adds
            // the next occurrence of a task they never had.
            if (!titlesMatch(m[3], expectedTitle)) return data;

            const [, prefix, , body] = m;
            const today = getTodayString();
            const rule = parseTaskText(body, { priority: 'none', tags: [] }).recurrence;
            if (status === 'done' && rule && !isRecurrenceUnderstood(rule)) unreadRule = rule;
            lines[idx] = `${prefix}[${charFromStatus(status)}] ${applyTaskPatch(
                body,
                outcomeStamps(status, today)
            )}`;

            // No rollover on cancel: a recurrence you gave up on shouldn't
            // reappear tomorrow as though nothing had happened.
            const next = status === 'done' ? recurrenceRollover(body, prefix, today) : null;
            const doneWith =
                status === 'done' &&
                parseTaskText(body, { priority: 'none', tags: [] }).onCompletion === 'delete';

            if (doneWith && next) {
                // The next occurrence takes the finished one's place, and the
                // description under it with it — it is still the same chore.
                lines[idx] = next;
            } else if (doneWith) {
                // Nothing comes after it, so it goes the way a delete goes:
                // with the lines that belong to it, subtasks included.
                lines.splice(idx, ownedEnd(lines, idx) - idx);
            } else if (next) {
                lines.splice(idx, 0, next);
            }
            ok = true;
            return lines.join('\n');
        });
        if (ok && unreadRule) {
            // Done is what was asked for, so the task is done. But the series
            // ends here, and that must not happen without a word: it used to,
            // for every rule the Tasks plugin knows and this engine did not.
            new Notice(translateNow('tasks.recurrence.unread', { rule: unreadRule }), 12_000);
        }
        return ok;
    }

    /**
     * {@link setStatusInFile}, and a way to take it back.
     *
     * The undo puts the whole note back exactly as it was — the stamp, the
     * next occurrence a recurring task inserted, a `🏁 delete` line that went —
     * but only while the note is still exactly what this write left. Anything
     * written since, by hand or by sync, and the undo refuses rather than
     * overwrite it.
     */
    async setStatusUndoable(
        filePath: string,
        lineNumber: number,
        status: TaskStatus,
        expectedTitle: string
    ): Promise<{ ok: boolean; undo?: () => Promise<boolean> }> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return { ok: false };
        const before = await this.app.vault.read(file);
        const ok = await this.setStatusInFile(filePath, lineNumber, status, expectedTitle);
        if (!ok) return { ok };
        const after = await this.app.vault.read(file);
        return {
            ok,
            undo: async () => {
                let restored = false;
                await this.app.vault.process(file, (current) => {
                    if (current !== after) return current;
                    restored = true;
                    return before;
                });
                return restored;
            },
        };
    }

    /**
     * Write a new task.
     *
     * Without a `target` it goes to the default inbox file inside the tasks
     * folder, creating the folder/file when needed. With one — the journal
     * module hands us today's daily note — it's appended to that file instead,
     * under the target's heading when the note has it.
     */
    async addTask(
        folderPath: string,
        input: NewTaskInput,
        target?: TaskTarget | null,
        details?: TaskDetails
    ): Promise<AddedTask> {
        const subtasks = input.subtasks ?? [];
        const line = buildTaskLine(input);
        // Details go between the task and its subtasks, indented to match them.
        const block = [
            line,
            ...(details ? buildDetailLines(details, '\t') : []),
            // Blank ones dropped BEFORE the checkbox is put on: after it,
            // `\t- [ ] ` is never blank, and an empty subtask line was written.
            ...subtasks
                .map((s) => s.trim())
                .filter(Boolean)
                .map((s) => `\t- [ ] ${s}`),
        ].join('\n');

        if (target) {
            const file = this.app.vault.getAbstractFileByPath(target.filePath);
            if (file instanceof TFile) {
                await this.process(file, (data) => {
                    const placed = target.heading
                        ? insertTextUnderHeading(data, target.heading, block)
                        : null;
                    return placed ?? appendBlock(data, block);
                });
                return { filePath: file.path, line };
            }
            // The note vanished between resolving the target and writing —
            // fall through to the inbox rather than dropping the task.
            console.warn(`Zenith: task target "${target.filePath}" is gone; using the inbox.`);
        }

        const folder = folderPath.trim().replace(/\/+$/, '');
        await this.ensureFolder(folder);

        const filePath = normalizePath(
            folder ? `${folder}/${DEFAULT_TASK_FILE}` : DEFAULT_TASK_FILE
        );
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) {
            await this.app.vault.create(filePath, `${block}\n`);
            return { filePath, line };
        }

        await this.process(file, (data) => appendBlock(data, block));
        return { filePath, line };
    }

    /**
     * Take back a task {@link addTask} just wrote — the undo on a notice.
     *
     * Found by its exact line, the last one if the same task was added twice,
     * and removed with whatever sits indented under it. A line that has changed
     * since — ticked, edited — is no longer the one that was added, and is left
     * alone: undo must never take away something the user touched.
     */
    async removeAddedTask(added: AddedTask): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(added.filePath);
        if (!(file instanceof TFile)) return false;
        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lines.map((l) => l.trimEnd()).lastIndexOf(added.line.trimEnd());
            if (idx < 0) return data;
            // The whole block it wrote — the details AND the subtasks. The
            // detail range stops at the first checkbox, and undo left the
            // subtasks behind, now children of whatever stood above.
            const block = findBlock(lines, idx);
            const end = block ? block.end + 1 : detailRange(lines, idx).end;
            lines.splice(idx, end - idx);
            ok = true;
            return lines.join('\n');
        });
        return ok;
    }

    /**
     * Change some of a task's fields in place, keeping its indentation, list
     * marker, status char — and everything on the line the patch does not
     * name. Returns true on success.
     *
     * The patch is laid over the line as it is in the file now, not over the
     * line as it was when the dialog opened: a date stamped on it since, or a
     * tag typed by hand, is not the dialog's to undo.
     *
     * `details` is optional and, when given, replaces the indented block under
     * the line — description and attachments. Omitting it leaves whatever is
     * there alone, so a caller that only means to change the title cannot wipe
     * a description it never loaded.
     */
    async updateTaskInFile(
        filePath: string,
        lineNumber: number,
        patch: TaskPatch,
        expectedTitle: string,
        details?: TaskDetails
    ): Promise<boolean> {
        return this.patchLine(filePath, lineNumber, patch, expectedTitle, details);
    }

    /**
     * Replace just the detail block under a line, leaving the line itself as it
     * is. What the description editor and the attachment list save through.
     */
    async setDetailsInFile(
        filePath: string,
        lineNumber: number,
        details: TaskDetails
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;
            if (!CHECKBOX_LINE_RE.test(lines[idx])) return data;

            ok = true;
            return writeDetails(lines, idx, details).join('\n');
        });
        return ok;
    }

    /**
     * `updateTaskInFile` without the title check, for the subtask editor, which
     * has never asked for one. Everything else about it is the same patch.
     */
    async updateLineExtras(
        filePath: string,
        lineNumber: number,
        patch: TaskPatch,
        details?: TaskDetails
    ): Promise<boolean> {
        return this.patchLine(filePath, lineNumber, patch, null, details);
    }

    /**
     * Ensure a task or subtask line carries an Obsidian `^block-id` at the end
     * of its line, returning the id on the line (keeping an existing one when
     * already present) or `null` when the target line could not be found.
     *
     * Appending a block id changes only that single line in place — line
     * numbers elsewhere in the note never move.
     */
    async ensureBlockIdInFile(
        filePath: string,
        lineNumber: number,
        expectedTitle: string,
        candidateId: string
    ): Promise<string | null> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return null;

        let resolved: string | null = null;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            let idx = lineNumber - 1;
            let m = lines[idx]?.match(CHECKBOX_PARTS_RE) ?? null;
            if (!m || !titlesMatch(m[3], expectedTitle)) {
                idx = lines.findIndex((l) => {
                    const hit = l.match(CHECKBOX_PARTS_RE);
                    return !!hit && titlesMatch(hit[3], expectedTitle);
                });
                if (idx < 0) return data;
                m = lines[idx].match(CHECKBOX_PARTS_RE);
                if (!m) return data;
            }

            const [, prefix, char, body] = m;
            const parsed = parseTaskText(body, { priority: 'none', tags: [] });
            if (parsed.blockId) {
                resolved = parsed.blockId;
                return data;
            }

            const clean = candidateId.trim().replace(/^\^/, '');
            if (!clean) return data;
            lines[idx] = `${prefix}[${char}] ${applyTaskPatch(body, { blockLink: clean })}`;
            resolved = clean;
            return lines.join('\n');
        });
        return resolved;
    }

    /**
     * Append a single attachment to a task or subtask's detail block in one
     * atomic write, leaving its existing description, attachments and weekly
     * logs untouched.
     */
    async appendAttachmentInFile(
        filePath: string,
        lineNumber: number,
        expectedTitle: string,
        attachment: TaskAttachment
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;
            const m = lines[idx].match(CHECKBOX_PARTS_RE);
            if (!m || !titlesMatch(m[3], expectedTitle)) return data;

            const current = parseDetails(detailLines(lines, idx));
            const duplicate = current.attachments.some(
                (a) => a.kind === attachment.kind && a.target === attachment.target
            );
            ok = true;
            if (duplicate) return data;
            return writeDetails(lines, idx, {
                ...current,
                attachments: [...current.attachments, attachment],
            }).join('\n');
        });
        return ok;
    }

    private async patchLine(
        filePath: string,
        lineNumber: number,
        patch: TaskPatch,
        expectedTitle: string | null,
        details?: TaskDetails
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;

            const m = lines[idx].match(CHECKBOX_PARTS_RE);
            if (!m) return data;
            // A stale number does not corrupt a neighbouring task, it rewrites
            // it — and with `details`, replaces its description too.
            if (expectedTitle !== null && !titlesMatch(m[3], expectedTitle)) return data;

            const [, prefix, char, body] = m;
            lines[idx] = `${prefix}[${char}] ${applyTaskPatch(body, patch)}`;
            ok = true;
            // The block is rewritten after the line, so the line's own indent —
            // which the block is measured against — is already the new one.
            return (details ? writeDetails(lines, idx, details) : lines).join('\n');
        });
        return ok;
    }

    /** The body of a checkbox line (everything after `[x] `), or null. */
    async readLineBody(filePath: string, lineNumber: number): Promise<string | null> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return null;
        const data = await this.read(file);
        const m = (data.split('\n')[lineNumber - 1] ?? '').match(CHECKBOX_PARTS_RE);
        return m ? m[3] : null;
    }

    /**
     * Set the `⏱` total on a line, adding the marker when it isn't there yet.
     *
     * Through the same patch as every other edit, so it touches nothing else:
     * the timer stops on a line the user may be editing by hand.
     */
    async setSpentInFile(
        filePath: string,
        lineNumber: number,
        minutes: number,
        week?: string
    ): Promise<boolean> {
        return this.writeSpent(filePath, lineNumber, () => minutes, null, week);
    }

    /**
     * Add time to a line's `⏱` by hand — the "+" of a task that asks for
     * hours — or take some off, with `minutes` below zero; the total never
     * goes under nothing. Checked against the title, as every edit by line
     * number is.
     */
    async addSpentInFile(
        filePath: string,
        lineNumber: number,
        minutes: number,
        expectedTitle: string,
        week?: string
    ): Promise<boolean> {
        return this.writeSpent(filePath, lineNumber, (was) => was + minutes, expectedTitle, week);
    }

    /**
     * The `⏱` total, and — on a line that asks for hours (`🎯 20h/w`,
     * `🎯 100h`) — whatever it gained added to the line under it for the week
     * starting `week`. One write for both, so the two never disagree.
     */
    private async writeSpent(
        filePath: string,
        lineNumber: number,
        next: (was: number) => number,
        expectedTitle: string | null,
        week?: string
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;
            const m = lines[idx].match(CHECKBOX_PARTS_RE);
            if (!m) return data;
            if (expectedTitle !== null && !titlesMatch(m[3], expectedTitle)) return data;

            const [, prefix, char, body] = m;
            const parsed = parseTaskText(body, { priority: 'none', tags: [] });
            const was = parsed.spentMinutes ?? 0;
            const now = Math.max(0, Math.round(next(was)));
            lines[idx] = `${prefix}[${char}] ${applyTaskPatch(body, { spentMinutes: now })}`;
            ok = true;
            // Taken off as well as put in: the week loses what the total loses.
            // Of any task that asks for hours — a week's or in all, the weeks
            // are when it was worked on — and not of a count, whose weeks are
            // of times, not of time.
            const hours = parsed.target && !parsed.target.count;
            if (!week || !hours || now === was) return lines.join('\n');

            const details = parseDetails(detailLines(lines, idx));
            const weeks = addToWeek(details.weeks ?? [], week, now - was);
            return writeDetails(lines, idx, { ...details, weeks }).join('\n');
        });
        return ok;
    }

    /**
     * Times done, of a task that asks for a number of them (`🎯 12`, `🎯 3/w`):
     * `times` more on its `🔢` — or fewer, below zero, never under none — and
     * on its line for the week starting `week` as well. One write for both, as
     * with the hours.
     */
    async addCountInFile(
        filePath: string,
        lineNumber: number,
        times: number,
        expectedTitle: string,
        week?: string
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;
            const m = lines[idx].match(CHECKBOX_PARTS_RE);
            if (!m) return data;
            if (!titlesMatch(m[3], expectedTitle)) return data;

            const [, prefix, char, body] = m;
            const parsed = parseTaskText(body, { priority: 'none', tags: [] });
            const was = parsed.tally ?? 0;
            const now = Math.max(0, Math.round(was + times));
            lines[idx] = `${prefix}[${char}] ${applyTaskPatch(body, { tally: now || null })}`;
            ok = true;
            if (!week || !parsed.target?.count || now === was) return lines.join('\n');

            const details = parseDetails(detailLines(lines, idx));
            const counts = addToWeekCount(details.counts ?? [], week, now - was);
            return writeDetails(lines, idx, { ...details, counts }).join('\n');
        });
        return ok;
    }

    /**
     * Remove a task and the lines that belong to it.
     *
     * `expectedTitle` is not a convenience, it is the safety catch, and it is
     * required so that no caller can quietly do without one. A line number is
     * a fact about the file as it was when it was last parsed, and this method
     * deletes the checkbox line AND its whole indented block — so if the note
     * has since gained a line somewhere above, an unchecked number takes out a
     * different task together with its description, silently, in a file the
     * user is not looking at. The window is small (the vault watcher re-parses
     * on change) and it is wide open exactly when it matters: a note being
     * edited in another pane, or a sync run that has just rewritten it.
     *
     * So the line has to still say what the user was shown before it is
     * destroyed. Comparing the parsed title rather than the raw line is what
     * makes that check survive the things that legitimately change without the
     * task changing — a due date being stamped, a priority marker moving.
     *
     * Returns false on a mismatch, which both callers already treat as "tell
     * them and re-read the file" — the right answer to "the note moved under
     * us".
     */
    async deleteTaskInFile(
        filePath: string,
        lineNumber: number,
        expectedTitle: string
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = lineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;

            const parts = lines[idx].match(CHECKBOX_PARTS_RE);
            if (!parts) return data;
            if (!titlesMatch(parts[3], expectedTitle)) return data;

            // Everything under it goes with it. The description and the
            // attachments left behind would read as loose prose in the middle
            // of a list; the subtasks left behind would read as tasks.
            lines.splice(idx, ownedEnd(lines, idx) - idx);
            ok = true;
            return lines.join('\n');
        });
        return ok;
    }

    /**
     * Insert a new subtask under a parent task, at the end of the parent's
     * existing subtask block, indented one level deeper. Returns true on success.
     */
    async addSubtaskInFile(
        filePath: string,
        parentLineNumber: number,
        title: string,
        /** Fields for the new line besides its title — a day read out of the words, say. */
        fields?: TaskPatch
    ): Promise<boolean> {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) return false;

        const clean = title.trim();
        if (!clean) return false;

        let ok = false;
        await this.process(file, (data) => {
            const lines = data.split('\n');
            const idx = parentLineNumber - 1;
            if (idx < 0 || idx >= lines.length) return data;
            if (!CHECKBOX_LINE_RE.test(lines[idx])) return data;

            const parentIndent = lines[idx].match(/^(\s*)/)?.[1] ?? '';
            const parentWidth = parentIndent.replace(/\t/g, '    ').length;

            // Advance past the parent's existing (deeper-indented) child lines,
            // noting how the first subtask among them is indented.
            let insertAt = idx + 1;
            let siblingIndent: string | null = null;
            while (insertAt < lines.length) {
                const line = lines[insertAt];
                if (line.trim() === '') break;
                const indent = line.match(/^(\s*)/)?.[1] ?? '';
                if (indent.replace(/\t/g, '    ').length <= parentWidth) break;
                if (siblingIndent === null && CHECKBOX_LINE_RE.test(line)) siblingIndent = indent;
                insertAt++;
            }

            // Indented as its siblings are; the first one, a step in from its
            // parent, written the way the parent's own indent is: four spaces
            // under spaces, a tab otherwise.
            const indent =
                siblingIndent ?? parentIndent + (/^ +$/.test(parentIndent) ? '    ' : '\t');
            lines.splice(
                insertAt,
                0,
                `${indent}- [ ] ${fields ? applyTaskPatch(clean, fields) : clean}`
            );
            ok = true;
            return lines.join('\n');
        });
        return ok;
    }

    /**
     * Put a task or a subtask under another — the goals' "move under…" — with
     * everything under it, as the last of the other's steps. Both lines are
     * checked against the titles the caller was shown. Across files the block
     * is written into the target first and only then taken out of the source,
     * as `moveTask` does: twice is a thing the user can fix, nowhere is not.
     */
    async moveUnderInFile(
        source: { filePath: string; lineNumber: number; title: string },
        target: { filePath: string; lineNumber: number; title: string }
    ): Promise<boolean> {
        const from = this.app.vault.getAbstractFileByPath(source.filePath);
        const to = this.app.vault.getAbstractFileByPath(target.filePath);
        if (!(from instanceof TFile) || !(to instanceof TFile)) return false;
        const at = (lines: string[], line: number, title: string) => {
            const m = (lines[line - 1] ?? '').match(CHECKBOX_PARTS_RE);
            return !!m && titlesMatch(m[3], title);
        };

        if (source.filePath === target.filePath) {
            let ok = false;
            await this.process(from, (data) => {
                const lines = data.split('\n');
                if (!at(lines, source.lineNumber, source.title)) return data;
                if (!at(lines, target.lineNumber, target.title)) return data;
                const next = nestUnder(lines, source.lineNumber, target.lineNumber);
                if (!next) return data;
                ok = true;
                return next.join('\n');
            });
            return ok;
        }

        const sourceLines = (await this.read(from)).split('\n');
        if (!at(sourceLines, source.lineNumber, source.title)) return false;
        const moving = extractBlock(sourceLines, source.lineNumber)?.block;
        if (!moving) return false;

        let placed = false;
        await this.process(to, (data) => {
            const lines = data.split('\n');
            if (!at(lines, target.lineNumber, target.title)) return data;
            const next = insertUnder(lines, moving, target.lineNumber);
            if (!next) return data;
            placed = true;
            return next.join('\n');
        });
        if (!placed) return false;

        let removed = false;
        await this.process(from, (data) => {
            const lines = data.split('\n');
            if (!at(lines, source.lineNumber, source.title)) return data;
            const out = extractBlock(lines, source.lineNumber);
            if (!out) return data;
            removed = true;
            return out.rest.join('\n');
        });
        return removed;
    }

    /**
     * Reorder a task by dropping it before/after another one, taking its whole
     * subtree along and adopting the target's indentation.
     *
     * Same-file moves are a single atomic rewrite. Cross-file moves insert into
     * the destination *first* and only then remove from the source: if the
     * second write fails the task exists twice, which the user can fix, rather
     * than nowhere, which they can't.
     */
    async moveTask(
        sourcePath: string,
        sourceLine: number,
        targetPath: string,
        targetLine: number,
        position: DropPosition
    ): Promise<boolean> {
        const source = this.app.vault.getAbstractFileByPath(sourcePath);
        const target = this.app.vault.getAbstractFileByPath(targetPath);
        if (!(source instanceof TFile) || !(target instanceof TFile)) return false;

        if (sourcePath === targetPath) {
            let ok = false;
            await this.process(source, (data) => {
                const result = moveBlock(data.split('\n'), sourceLine, targetLine, position);
                if (!result) return data;
                ok = true;
                return result.lines.join('\n');
            });
            return ok;
        }

        // Cross-file: capture the block before touching either file.
        const sourceData = await this.read(source);
        const lifted = extractBlock(sourceData.split('\n'), sourceLine);
        if (!lifted) return false;

        let inserted = false;
        await this.process(target, (data) => {
            const next = insertBlock(data.split('\n'), lifted.block, targetLine, position);
            if (!next) return data;
            inserted = true;
            return next.join('\n');
        });
        if (!inserted) return false;

        // Re-derive the block from the current source content: an outside edit
        // between the read above and here would make the cached indices wrong.
        let removed = false;
        await this.process(source, (data) => {
            const cut = extractBlock(data.split('\n'), sourceLine);
            if (!cut || cut.block.join('\n') !== lifted.block.join('\n')) return data;
            removed = true;
            return cut.rest.join('\n');
        });
        return removed;
    }

    private async ensureFolder(folder: string): Promise<void> {
        if (!folder) return;
        const existing = this.app.vault.getAbstractFileByPath(folder);
        if (existing instanceof TFolder) return;
        if (existing) return; // Something else already occupies the path.
        try {
            await this.app.vault.createFolder(folder);
        } catch {
            // Folder may have been created concurrently — safe to ignore.
        }
    }
}
