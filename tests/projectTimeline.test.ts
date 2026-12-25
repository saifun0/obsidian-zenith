import { describe, it, expect } from 'vitest';
import {
    datedProjects,
    placeOf,
    timelineBar,
    timelineMonths,
    timelineRange,
} from '../src/modules/projects/services/projectTimeline';
import type { Project } from '../src/modules/projects/projectsTypes';

/**
 * The line of months the projects page can show instead of its cards: which
 * months it spans, and where each project's bar and late tail fall on it.
 */

const TODAY = '2026-09-24';

function project(over: Partial<Project> = {}): Project {
    return {
        id: 'p.md',
        filePath: 'p.md',
        fileName: 'p.md',
        notes: 0,
        files: 0,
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

describe('the months the line spans', () => {
    it('runs from the first month with a date to the last, in whole months', () => {
        const range = timelineRange(
            [project({ startDate: '2026-07-10', targetDate: '2026-11-03' })],
            TODAY
        );
        expect(range).toEqual({ from: '2026-07-01', to: '2026-11-30', days: 153 });
    });

    it('always has today on it', () => {
        const range = timelineRange([project({ targetDate: '2027-02-01' })], TODAY);
        expect(range.from).toBe('2026-09-01');
        expect(range.to).toBe('2027-02-28');
    });

    it('reaches no further than four months back and half a year ahead', () => {
        const range = timelineRange(
            [project({ startDate: '2023-01-01', targetDate: '2030-01-01' })],
            TODAY
        );
        expect(range.from).toBe('2026-05-01');
        expect(range.to).toBe('2027-03-31');
    });

    it('is three months long at the least', () => {
        const range = timelineRange([], TODAY);
        expect(range.from).toBe('2026-09-01');
        expect(range.to).toBe('2026-11-30');
    });

    it('marks where each month begins, and the new year', () => {
        const range = timelineRange([project({ targetDate: '2027-01-15' })], TODAY);
        const months = timelineMonths(range);
        expect(months.map((m) => m.iso)).toEqual([
            '2026-09-01',
            '2026-10-01',
            '2026-11-01',
            '2026-12-01',
            '2027-01-01',
        ]);
        expect(months[0].at).toBe(0);
        expect(months.filter((m) => m.newYear).map((m) => m.iso)).toEqual(['2027-01-01']);
    });
});

describe('a project on the line', () => {
    const range = timelineRange(
        [project({ startDate: '2026-09-01', targetDate: '2026-10-31' })],
        TODAY
    );

    it('runs from its start to the end of its deadline day', () => {
        const bar = timelineBar(
            project({ startDate: '2026-09-01', targetDate: '2026-10-31' }),
            range,
            TODAY
        );
        expect(bar.start).toBe(0);
        expect(bar.end).toBeCloseTo(placeOf(range, '2026-11-01'));
        expect(bar.late).toBeUndefined();
    });

    it('trails a late tail from its deadline to today', () => {
        const bar = timelineBar(
            project({ startDate: '2026-09-01', targetDate: '2026-09-15' }),
            range,
            TODAY
        );
        expect(bar.late?.start).toBeCloseTo(placeOf(range, '2026-09-16'));
        expect(bar.late?.end).toBeCloseTo(placeOf(range, '2026-09-25'));
    });

    it('has no tail once it is finished, however late it finished', () => {
        const bar = timelineBar(
            project({ status: 'completed', startDate: '2026-09-01', targetDate: '2026-09-15' }),
            range,
            TODAY
        );
        expect(bar.late).toBeUndefined();
    });

    it('is cut at the edge when it began before the line does', () => {
        const bar = timelineBar(
            project({ startDate: '2026-06-01', targetDate: '2026-10-01' }),
            range,
            TODAY
        );
        expect(bar.start).toBe(0);
        expect(bar.cutStart).toBe(true);
    });

    it('is a mark when it has a deadline and no start, and open-ended the other way round', () => {
        expect(timelineBar(project({ targetDate: '2026-10-10' }), range, TODAY).pointOnly).toBe(
            true
        );
        const open = timelineBar(project({ startDate: '2026-09-10' }), range, TODAY);
        expect(open.openEnd).toBe(true);
        expect(open.end).toBe(1);
        expect(open.cutEnd).toBe(false);
    });

    it('leaves out the archived and the undated', () => {
        const kept = datedProjects([
            project({ id: 'a', status: 'archived', targetDate: '2026-10-01' }),
            project({ id: 'b' }),
            project({ id: 'c', startDate: '2026-09-01' }),
        ]);
        expect(kept.map((p) => p.id)).toEqual(['c']);
    });
});
