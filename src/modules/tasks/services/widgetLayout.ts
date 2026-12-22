import type { SubTask, Task } from '../../../store/taskSlice';
import type { WidgetSize } from '../../dashboard/grid/gridTypes';

/**
 * What fits in the tasks card, and in what shape.
 *
 * The card is not allowed to scroll — an overview you have to scroll is just a
 * short list with extra steps — so something has to decide what is left out and
 * say so honestly in the "+N more" link. That decision is arithmetic on row
 * heights against the height the card actually has, which makes it worth
 * keeping out of the component and under test.
 *
 * `sm` is the three most urgent tasks and nothing else. `md` and `lg` are the
 * same composition at two sizes: labelled groups — due now, in progress, up
 * next — over the day's progress, `md` stopping at five tasks. Subtasks stay
 * folded behind their tally everywhere, and one task at a time opens.
 */

/** Row heights and spacing, in px, per preset. */
export interface Metrics {
    task: number;
    sub: number;
    more: number;
    /** Gap between task blocks; tighter while a block is expanded. */
    gap: number;
    gapExpanded: number;
    /** Gap between the card's own blocks (heading, list, footer). */
    area: number;
    head: number;
    /** A group label with the gap that follows it. */
    label: number;
    foot: number;
    /** The day's progress along the bottom; none on `sm`. */
    stats: number;
    /** Checkbox edge. */
    box: number;
    /** Room for tags and the repeat beside a title. */
    tags: boolean;
    /** Tasks shown at most, however tall the card is. */
    cap: number;
}

export const METRICS: Record<WidgetSize, Metrics> = {
    sm: { task: 30, sub: 24, more: 20, gap: 6, gapExpanded: 4, area: 8, head: 24, label: 0, foot: 17, stats: 0, box: 16, tags: false, cap: 3 },
    md: { task: 30, sub: 24, more: 20, gap: 3, gapExpanded: 3, area: 8, head: 26, label: 22, foot: 17, stats: 40, box: 16, tags: false, cap: 5 },
    lg: { task: 34, sub: 26, more: 22, gap: 3, gapExpanded: 3, area: 10, head: 28, label: 24, foot: 17, stats: 44, box: 17, tags: true, cap: Infinity },
};

/**
 * The day's progress, for the ink line along the bottom of the card: what was
 * closed today out of what today asked for — closed today, plus what is still
 * due today or already late. Null on a day that asked for nothing.
 */
export function dayProgress(split: Split): { done: number; total: number } | null {
    const done = split.doneToday;
    const total = done + split.burning.length;
    return total > 0 ? { done, total } : null;
}

/** Subtasks previewed per task before the rest collapse into a link. */
export const SUB_PREVIEW = 2;

/**
 * Usable height assumed until the card has been measured.
 *
 * The grid's row height is user-configurable, so the real figure is whatever
 * the card turns out to be — but a first paint against a plausible height beats
 * one against zero, which would render an empty list for a frame.
 */
export const NOMINAL_H: Record<WidgetSize, number> = { sm: 190, md: 190, lg: 460 };

const DAY_MS = 86_400_000;

/** Whole days from `today` to `date`; negative once the date has passed. */
export function daysUntil(date: string, today: string): number {
    return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

/** The ISO date `offset` days after `today`. */
export function isoOf(today: string, offset: number): string {
    return new Date(Date.parse(`${today}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
}

/** Incomplete subtasks — the only ones worth previewing. */
export const openSubs = (task: Task): SubTask[] =>
    task.subtasks.filter((s) => s.status !== 'done' && s.status !== 'cancelled');

export interface Split {
    active: Task[];
    /** Due today, then already past — the only tasks that can be "burning". */
    burning: Task[];
    /**
     * The two halves of `burning`. Today's own come first everywhere: late
     * tasks pile up, and standing at the head of the card they left the day
     * itself in the "+N more".
     */
    today: Task[];
    late: Task[];
    /** Started, and not burning. */
    doing: Task[];
    /** Not started, not burning, soonest first. */
    next: Task[];
    overdue: number;
    dueToday: number;
    inProgress: number;
    /** Finished today, and given up on today. */
    doneToday: number;
    cancelledToday: number;
}

export function splitTasks(tasks: Task[], today: string): Split {
    const active = tasks.filter((t) => t.status === 'todo' || t.status === 'in-progress');
    const due = active.filter((t) => t.dueDate !== undefined && daysUntil(t.dueDate, today) <= 0);
    const late = due.filter((t) => daysUntil(t.dueDate as string, today) < 0);
    const dueToday = due.filter((t) => !late.includes(t));
    const burning = [...dueToday, ...late];
    const rest = active.filter((t) => !burning.includes(t));
    const doing = rest.filter((t) => t.status === 'in-progress');
    // A task with no due date sorts last: '9' is past any ISO year we can store.
    const next = rest
        .filter((t) => t.status === 'todo')
        .sort((a, b) => ((a.dueDate ?? '9') < (b.dueDate ?? '9') ? -1 : 1));
    return {
        active,
        burning,
        today: dueToday,
        late,
        doing,
        next,
        overdue: late.length,
        dueToday: dueToday.length,
        inProgress: doing.length + burning.filter((t) => t.status === 'in-progress').length,
        // Only tasks carrying the day's stamp can be counted — ✅ for finished,
        // ❌ for given up on. One closed by hand without a marker simply doesn't
        // show up here, which is the price of keeping the count in the notes
        // rather than in a database of our own.
        doneToday: tasks.filter((t) => t.status === 'done' && t.doneDate === today).length,
        cancelledToday: tasks.filter((t) => t.status === 'cancelled' && t.cancelledDate === today)
            .length,
    };
}

/** Which group a run of rows belongs to. Translated at render time. */
export type GroupKey = 'today' | 'late' | 'doing' | 'next';

export type Line =
    | { kind: 'task'; key: string; task: Task; height: number }
    | { kind: 'sub'; key: string; task: Task; sub: SubTask; height: number }
    | { kind: 'more'; key: string; count: number; height: number };

export interface Group {
    label: GroupKey;
    count: number;
    lines: Line[];
    /**
     * The group began in the column before this one. Its name is not said a
     * second time; the place it would stand in is kept, so the rows of the two
     * columns stay on the same lines.
     */
    continued?: boolean;
}

/** One column of a card planned in two. Exactly one of the two is filled. */
export interface PlanColumn {
    lines: Line[];
    groups: Group[] | null;
}

export interface Plan {
    /** The flat list of `sm`; empty on the grouped presets. */
    lines: Line[];
    /** Labelled groups (`md`, `lg`); null on `sm` and on an empty day. */
    groups: Group[] | null;
    /** Tasks that did not fit — the honest number behind "+N more". */
    hidden: number;
    /** Vertical gap the rendered rows must use for the maths to hold. */
    gap: number;
    /**
     * The same plan as columns, when the card was planned in two. `lines` and
     * `groups` still hold everything, in reading order.
     */
    columns?: PlanColumn[];
}

/**
 * The card's fixed furniture, as it was actually drawn.
 *
 * `METRICS` says what the heading and the bottom strip are *expected* to cost,
 * and both depend on things this file cannot see: the theme's font and the
 * language of the labels. Neither height depends on what this function
 * decides, which is what makes measuring them safe.
 */
export interface Chrome {
    /** Drawn height of the heading block, in px. Zero falls back to METRICS. */
    head?: number;
    /** Drawn height of the bottom strip, including its rule. */
    stats?: number;
}

export interface PlanInput {
    split: Split;
    size: WidgetSize;
    /** Measured usable height of the card, in px. */
    available: number;
    /** Id of the task whose subtasks are open, if any. */
    expanded: string | null;
    /** What the card's own furniture turned out to cost. See `Chrome`. */
    chrome?: Chrome;
    /**
     * Columns to lay the tasks out in: one, or two in a card wide enough that
     * one line would run its title to one edge and its tags to the other.
     */
    columns?: 1 | 2;
}

/** What splitting a group across the two columns costs, in px, when choosing where to split. */
const SPLIT_INSIDE_GROUP = 6;

export function planWidget({
    split,
    size,
    available,
    expanded,
    chrome,
    columns = 1,
}: PlanInput): Plan {
    const metrics = METRICS[size];
    // A measurement of zero is "not measured yet", never "takes no room".
    const m: Metrics = {
        ...metrics,
        head: chrome?.head && chrome.head > 0 ? chrome.head : metrics.head,
        stats: chrome?.stats && chrome.stats > 0 ? chrome.stats : metrics.stats,
    };
    const gap = expanded !== null ? m.gapExpanded : m.gap;

    /** A task, and its open subtasks when it is the one opened. */
    const blockFor = (task: Task): Line[] => {
        const lines: Line[] = [{ kind: 'task', key: task.id, task, height: m.task }];
        if (expanded !== task.id) return lines;
        const open = openSubs(task);
        for (const sub of open.slice(0, SUB_PREVIEW)) {
            lines.push({ kind: 'sub', key: `${task.id}:${sub.lineNumber}`, task, sub, height: m.sub });
        }
        const rest = open.length - Math.min(open.length, SUB_PREVIEW);
        if (rest > 0) lines.push({ kind: 'more', key: `${task.id}:more`, count: rest, height: m.more });
        return lines;
    };

    const blockHeight = (lines: Line[]): number =>
        lines.reduce((n, l) => n + l.height, 0) + gap * (lines.length - 1);

    const empty: Plan = { lines: [], groups: null, hidden: 0, gap };
    if (split.active.length === 0) return empty;

    if (columns === 2) {
        /* Two columns, read down the first and then down the second, and
           balanced: the same tasks in one column and a half would leave the
           card as tall as one column made it, with half of it empty.

           Where each task stands is decided as if nothing were opened, and an
           opened task does not change it. It did at first: the turn from one
           column to the other was balanced on the heights as drawn, so
           opening a task's subtasks made its column taller, the balance moved,
           and a task from the other column jumped across to even it out —
           under the pointer that had just pressed. Now opening a task only
           makes its own column longer; if that is more than the column holds,
           the tasks at the foot of that column are the ones that give way,
           into the "+N more". Nothing changes sides. */
        const grouped = size !== 'sm';
        interface Unit {
            label: GroupKey | null;
            lines: Line[];
            /** What it costs as drawn — its subtasks included, if it is the one opened. */
            cost: number;
            /** What it costs closed, at the spacing of a card with nothing opened. */
            closed: number;
            open: boolean;
        }
        const sections: Array<[GroupKey | null, Task[]]> = grouped
            ? [
                  ['today', split.today],
                  ['late', split.late],
                  ['doing', split.doing],
                  ['next', split.next],
              ]
            : [[null, [...split.burning, ...split.doing, ...split.next]]];
        const units: Unit[] = sections.flatMap(([label, items]) =>
            items.map((task) => {
                const lines = blockFor(task);
                return {
                    label,
                    lines,
                    cost: lines.reduce((n, l) => n + l.height, 0) + gap * lines.length,
                    closed: m.task + m.gap,
                    open: expanded === task.id,
                };
            })
        );

        /** A column's height: its tasks, and a name over each group — or its place. */
        const heightOf = (col: readonly Unit[], by: 'cost' | 'closed'): number => {
            let h = 0;
            for (let i = 0; i < col.length; i++) {
                h += col[i][by];
                if (!grouped) continue;
                if (i === 0 || col[i].label !== col[i - 1].label) {
                    h += m.label + (i === 0 ? 0 : m.area);
                }
            }
            return h;
        };

        const base = grouped
            ? available - m.head - m.stats - 3 * m.area
            : available - m.head - 2 * m.area;
        const cap = Number.isFinite(m.cap) ? m.cap * 2 : units.length;

        // Where everything stands, closed. As many tasks as two columns hold,
        // and the turn that leaves the taller column shortest — at the end of
        // a group where that costs nearly nothing, and with the longer column
        // first where two turns are as good as each other.
        let kept = 0;
        let turn = 0;
        for (let k = Math.min(units.length, cap); k >= 1; k--) {
            // Something left out has to be said, and saying it costs a line.
            const budget = k < units.length ? base - m.foot - m.area : base;
            let best = -1;
            let bestScore = Infinity;
            for (let s = 1; s <= k; s++) {
                const a = heightOf(units.slice(0, s), 'closed');
                const b = heightOf(units.slice(s, k), 'closed');
                if (a > budget || b > budget) continue;
                const inside = s < k && units[s].label === units[s - 1].label;
                const score = Math.max(a, b) + (inside ? SPLIT_INSIDE_GROUP : 0);
                if (score <= bestScore) {
                    bestScore = score;
                    best = s;
                }
            }
            if (best > 0) {
                kept = k;
                turn = best;
                break;
            }
        }
        // Not even one task fits a column: one is drawn anyway, as in a single
        // column — a card that shows nothing is worse than one a line too tall.
        if (kept === 0) {
            kept = 1;
            turn = 1;
        }

        // Then the opened task, which makes its own column longer and moves
        // nothing. What no longer fits under it leaves from the foot of that
        // column — never the opened task itself.
        const first = units.slice(0, turn);
        const second = units.slice(turn, kept);
        const runsOn = second.length > 0 && second[0].label === first[first.length - 1].label;
        let hidden = units.length - kept;
        for (let again = true; again; ) {
            again = false;
            const budget = hidden > 0 ? base - m.foot - m.area : base;
            for (const col of [first, second]) {
                while (col.length > 1 && heightOf(col, 'cost') > budget) {
                    let i = col.length - 1;
                    while (i >= 0 && col[i].open) i--;
                    if (i < 0) break;
                    col.splice(i, 1);
                    hidden++;
                    again = true;
                }
            }
        }

        const countOf = (label: GroupKey): number => split[label].length;
        const column = (col: readonly Unit[], continued: boolean): PlanColumn => {
            if (!grouped) return { lines: col.flatMap((u) => u.lines), groups: null };
            const groups: Group[] = [];
            col.forEach((unit, i) => {
                const label = unit.label as GroupKey;
                const last = groups[groups.length - 1];
                if (last && last.label === label) {
                    last.lines.push(...unit.lines);
                    return;
                }
                groups.push({
                    label,
                    count: countOf(label),
                    lines: [...unit.lines],
                    ...(i === 0 && continued ? { continued: true } : {}),
                });
            });
            return { lines: [], groups };
        };
        const cols = [column(first, false), ...(second.length ? [column(second, runsOn)] : [])];
        const whole = column([...first, ...second], false);
        return {
            ...empty,
            lines: whole.lines,
            groups: whole.groups && whole.groups.length ? whole.groups : null,
            hidden,
            columns: cols,
        };
    }

    if (size === 'sm') {
        /* The opened task is paid for first, so its subtasks are never the
           part cut — and it stays where it stands. It used to float to the top
           of the list for the same guarantee, which moved the row out from
           under the pointer that had just opened it; the tasks that no longer
           fit now leave from the foot of the list instead, and nothing else
           changes place. */
        const ordered = [...split.burning, ...split.doing, ...split.next];
        const opened = ordered.find((task) => task.id === expanded);
        const fit = (budget: number): { lines: Line[]; hidden: number } => {
            const kept = new Set<string>();
            let used = 0;
            if (opened) {
                used = blockHeight(blockFor(opened));
                kept.add(opened.id);
            }
            for (const task of ordered) {
                if (kept.has(task.id)) continue;
                const cost = blockHeight(blockFor(task)) + (used > 0 ? gap : 0);
                if (kept.size >= m.cap || used + cost > budget) continue;
                used += cost;
                kept.add(task.id);
            }
            return {
                lines: ordered.filter((task) => kept.has(task.id)).flatMap(blockFor),
                hidden: ordered.length - kept.size,
            };
        };
        const free = available - m.head - 2 * m.area;
        let plan = fit(free);
        // Something was left out, so the "+N more" link has to be paid for —
        // and that changes what fits. Lay out again against the smaller box.
        if (plan.hidden > 0) plan = fit(free - m.foot - m.area);
        return { ...empty, lines: plan.lines, hidden: plan.hidden };
    }

    const build = (budget: number): { groups: Group[]; dropped: number } => {
        let left = budget;
        let dropped = 0;
        let shown = 0;
        const out: Group[] = [];
        const section = (label: GroupKey, items: Task[]) => {
            if (items.length === 0) return;
            const collected: Line[] = [];
            for (const task of items) {
                const block = blockFor(task);
                let cost = block.reduce((n, l) => n + l.height, 0) + gap * block.length;
                // A label costs a row too, so a heading never crowds out the
                // tasks under it: the first task of a group pays for it.
                if (collected.length === 0) cost += m.label + (out.length > 0 ? m.area : 0);
                if (shown >= m.cap || cost > left) {
                    dropped++;
                    continue;
                }
                left -= cost;
                shown++;
                collected.push(...block);
            }
            if (collected.length) out.push({ label, count: items.length, lines: collected });
        };
        section('today', split.today);
        section('late', split.late);
        section('doing', split.doing);
        section('next', split.next);
        return { groups: out, dropped };
    };

    const free = available - m.head - m.stats - 3 * m.area;
    let built = build(free);
    if (built.dropped > 0) built = build(free - m.foot - m.area);
    return {
        ...empty,
        groups: built.groups.length ? built.groups : null,
        hidden: built.dropped,
    };
}
