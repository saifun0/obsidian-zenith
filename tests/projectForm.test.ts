import { describe, it, expect, beforeAll } from 'vitest';
import { projectBody, projectFileName } from '../src/modules/projects/services/projectWriter';
import {
    cleanSteps,
    daysBetween,
    quickDeadline,
} from '../src/modules/projects/services/projectSheet';
import { startLabel } from '../src/modules/projects/services/projectStats';
import {
    FOLDED_GROUPS,
    groupByTag,
    groupProjects,
    nextStep,
    sortProjects,
    stepMarks,
} from '../src/modules/projects/services/projectRows';
import { timelineBar, timelineRange } from '../src/modules/projects/services/projectTimeline';
import type { Task } from '../src/store/taskSlice';
import {
    registerTranslations,
    translate,
    translatePlural,
    type Locale,
    type Translator,
} from '../src/core/i18n';
import { projectsTranslations } from '../src/modules/projects/i18n';
import type { Project } from '../src/modules/projects/projectsTypes';

/**
 * The three pure pieces the project form and card rest on.
 *
 * Each one exists because the old behaviour was wrong in a way nobody could
 * see: a title became a file name by not being checked at all, a start date
 * was parsed and never drawn, and the grid sorted alphabetically beside a
 * widget that sorted by deadline.
 */

beforeAll(() => registerTranslations('projects', projectsTranslations));

/** A real translator, so these cases also check the keys exist in both dictionaries. */
function makeT(locale: Locale): Translator {
    const t = ((key: string, params?: Record<string, string | number>) =>
        translate(locale, key, params)) as Translator;
    t.plural = (key, count, params) => translatePlural(locale, key, count, params);
    t.has = () => true;
    t.locale = locale;
    return t;
}

const TODAY = Date.parse('2026-09-20T09:00:00');

function project(over: Partial<Project> = {}): Project {
    return {
        id: 'p.md',
        filePath: '20 Projects/p.md',
        fileName: 'p.md',
        title: 'P',
        status: 'active',
        priority: 'medium',
        tags: [],
        taskTags: [],
        tasks: [],
        stats: {
            totalTasks: 0,
            completedTasks: 0,
            inProgressTasks: 0,
            progressPercent: 0,
            isOverdue: false,
        },
        ...over,
    };
}

describe('a title becomes a file name', () => {
    /**
     * Replaced, not rejected. "Q3: launch" is a reasonable thing to call a
     * project, and refusing to create it over a colon would be the plugin
     * defending the file system.
     */
    it('swaps what a file name cannot hold for a dash', () => {
        expect(projectFileName('Q3: launch', 'Project')).toBe('Q3- launch');
        expect(projectFileName(String.raw`a/b\c`, 'Project')).toBe('a-b-c');
        expect(projectFileName('why?*"<>|', 'Project')).toBe('why------');
    });

    /** Obsidian reads these two as link and tag syntax inside a file name. */
    it('swaps the characters Obsidian reads as markup', () => {
        expect(projectFileName('[[wiki]] #tag ^ref', 'Project')).toBe('--wiki-- -tag -ref');
    });

    /** A name starting with a dot is hidden on Unix and invisible in the tree. */
    it('refuses to make a hidden file', () => {
        expect(projectFileName('.secret', 'Project')).toBe('secret');
        expect(projectFileName('  spaced  ', 'Project')).toBe('spaced');
    });

    /**
     * Nothing left to name it after is still a file that has to be called
     * something. The fallback is handed in rather than translated inside,
     * because reaching for the dictionary means reaching for the browser to
     * ask which language it is — which is not a thing a sanitiser should need.
     */
    it('falls back rather than creating ".md"', () => {
        expect(projectFileName('   ', 'Project')).toBe('Project');
        expect(projectFileName('///', 'Project')).toBe('---');
    });
});

describe('a start date, on the days it means something', () => {
    const en = makeT('en');

    /** Most projects are already running, and "started in March" answers nothing. */
    it('says nothing about a project already under way', () => {
        expect(startLabel(project({ startDate: '2026-09-01' }), en, TODAY)).toBeNull();
        expect(startLabel(project({ startDate: '2026-09-20' }), en, TODAY)).toBe('starts today');
    });

    it('counts down to one that has not begun', () => {
        expect(startLabel(project({ startDate: '2026-09-27' }), en, TODAY)).toBe(
            'starts in 7 days'
        );
    });

    /** A countdown on something nobody is doing is a countdown to nothing. */
    it('says nothing for a finished or shelved project', () => {
        const ahead = { startDate: '2026-09-27' } as const;
        expect(startLabel(project({ ...ahead, status: 'completed' }), en, TODAY)).toBeNull();
        expect(startLabel(project({ ...ahead, status: 'archived' }), en, TODAY)).toBeNull();
    });

    it('says nothing when the note gave no start date', () => {
        expect(startLabel(project(), en, TODAY)).toBeNull();
    });
});

describe('the grid sorts the way the widget already did', () => {
    const withDays = (title: string, daysRemaining?: number): Project =>
        project({
            id: title,
            title,
            stats: { ...project().stats, daysRemaining },
        });

    /**
     * Two orders for one set of data in one plugin is not a preference. The
     * view rendered projects in the folder's alphabetical order while the
     * dashboard widget six inches away put the nearest deadline first.
     */
    it('puts the nearest deadline first', () => {
        const out = sortProjects([withDays('late', 30), withDays('soon', 2), withDays('now', 0)]);
        expect(out.map((p) => p.title)).toEqual(['now', 'soon', 'late']);
    });

    /** A project with no date is not urgent — it is undated. */
    it('sends the undated to the end, in alphabetical order', () => {
        const out = sortProjects([withDays('zebra'), withDays('dated', 5), withDays('apple')]);
        expect(out.map((p) => p.title)).toEqual(['dated', 'apple', 'zebra']);
    });

    /** An overdue project is further along the same line, not a separate case. */
    it('keeps overdue projects above the merely due', () => {
        const out = sortProjects([withDays('due', 3), withDays('overdue', -9)]);
        expect(out.map((p) => p.title)).toEqual(['overdue', 'due']);
    });

    it('leaves the array it was handed alone', () => {
        const input = [withDays('b', 9), withDays('a', 1)];
        sortProjects(input);
        expect(input.map((p) => p.title)).toEqual(['b', 'a']);
    });
});

describe('the sheet: deadlines in one tap', () => {
    it('counts from today for a project with no start', () => {
        expect(quickDeadline('week', '2026-09-24')).toBe('2026-10-01');
        expect(quickDeadline('month', '2026-09-24')).toBe('2026-10-24');
        expect(quickDeadline('quarter', '2026-09-24')).toBe('2026-12-24');
    });

    it('counts from a start still ahead — a month-long project in November ends in December', () => {
        expect(quickDeadline('month', '2026-09-24', '2026-11-02')).toBe('2026-12-02');
    });

    it('counts from today once the start is behind', () => {
        expect(quickDeadline('week', '2026-09-24', '2026-03-01')).toBe('2026-10-01');
    });

    it('keeps the 31st inside a shorter month', () => {
        expect(quickDeadline('month', '2026-01-31')).toBe('2026-02-28');
    });

    it('measures whole days, across a clock change', () => {
        expect(daysBetween('2026-03-01', '2026-09-06')).toBe(189);
        expect(daysBetween('2026-10-20', '2026-10-30')).toBe(10);
        expect(daysBetween('2026-09-24', '2026-09-15')).toBe(-9);
    });
});

describe('the sheet: first steps become tasks', () => {
    it('drops blanks and the markers of a pasted list', () => {
        expect(
            cleanSteps([
                '- Measure the walls\n- [ ] Pick the tiles\n\n3. Call the electrician',
                '  ',
            ])
        ).toEqual(['Measure the walls', 'Pick the tiles', 'Call the electrician']);
    });

    it('leaves a step that only starts with a number alone', () => {
        expect(cleanSteps(['2026 budget', '* [x] Order paint'])).toEqual([
            '2026 budget',
            'Order paint',
        ]);
    });

    it('writes them under the tasks heading, and the one placeholder without them', () => {
        expect(projectBody(['Measure', 'Order'])).toContain(
            '## Tasks\n- [ ] Measure\n- [ ] Order\n'
        );
        expect(projectBody([])).toContain('## Tasks\n- [ ] Work out the first step\n');
    });
});

describe('the page reads by status', () => {
    const p = (title: string, status: Project['status'], daysRemaining?: number, mtime = 0) =>
        project({
            id: title,
            title,
            status,
            mtime,
            stats: { ...project().stats, daysRemaining },
        });

    it('puts what is under way first, a finished project never above it', () => {
        const groups = groupProjects([
            p('Marathon', 'completed', -80),
            p('Flat', 'active', 7),
            p('Site', 'in-progress', 21),
            p('Tax', 'paused', 98),
        ]);
        expect(groups.map((g) => g.id)).toEqual(['doing', 'paused', 'completed']);
        expect(groups[0].projects.map((x) => x.title)).toEqual(['Flat', 'Site']);
    });

    it('orders what is over by when it was last touched', () => {
        const groups = groupProjects([
            p('Old', 'archived', undefined, 100),
            p('Recent', 'archived', undefined, 900),
        ]);
        expect(groups[0].projects.map((x) => x.title)).toEqual(['Recent', 'Old']);
    });

    it('starts the finished and the archived folded, and nothing else', () => {
        expect([...FOLDED_GROUPS].sort()).toEqual(['archived', 'completed']);
    });
});

describe('the next step on a card', () => {
    const task = (title: string, status: Task['status']) => ({ id: title, title, status }) as Task;

    it('is the task already started, wherever it is in the note', () => {
        expect(
            nextStep([task('A', 'done'), task('B', 'todo'), task('C', 'in-progress')])?.title
        ).toBe('C');
    });

    it('is otherwise the first not done, in the note’s order', () => {
        expect(nextStep([task('A', 'done'), task('B', 'todo'), task('C', 'todo')])?.title).toBe(
            'B'
        );
    });

    it('is nothing once every task is done or dropped', () => {
        expect(nextStep([task('A', 'done'), task('B', 'cancelled')])).toBeUndefined();
    });
});

describe('the rows by tag', () => {
    it('goes by the first tag, the fullest first, the untagged at the end', () => {
        const p = (title: string, ...tags: string[]) => project({ id: title, title, tags });
        const groups = groupByTag([
            p('A'),
            p('B', 'home'),
            p('C', '#work', 'home'),
            p('D', 'work'),
        ]);
        expect(groups.map((g) => [g.tag, g.projects.map((x) => x.title).join('')])).toEqual([
            ['work', 'CD'],
            ['home', 'B'],
            ['', 'A'],
        ]);
    });
});

describe('the days steps are due on, along the bar', () => {
    const today = '2026-09-24';
    const p = project({ startDate: '2026-09-01', targetDate: '2026-09-30' });
    const range = timelineRange([p], today);
    const bar = timelineBar(p, range, today);
    const due = (dueDate?: string) =>
        ({ id: dueDate, title: 'x', status: 'todo', dueDate }) as Task;

    it('places each day once, in order, and leaves out what is outside', () => {
        const marks = stepMarks(
            [due('2026-09-16'), due('2026-09-06'), due('2026-09-16'), due(), due('2026-12-01')],
            bar,
            range
        );
        expect(marks).toHaveLength(2);
        expect(marks[0]).toBeCloseTo(5 / 30, 2);
        expect(marks[1]).toBeCloseTo(0.5, 2);
    });

    it('has none for a deadline alone', () => {
        const point = timelineBar(project({ targetDate: '2026-09-30' }), range, today);
        expect(stepMarks([due('2026-09-16')], { ...point, end: point.start }, range)).toEqual([]);
    });
});
