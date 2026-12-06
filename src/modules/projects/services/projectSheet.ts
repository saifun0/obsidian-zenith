import { addDays, addMonths } from '../../../core/calendarDates';

/** The spans a deadline can be set to in one tap. */
export type DeadlineSpan = 'week' | 'month' | 'quarter';

/**
 * A deadline a span after the project starts — or after today, for a project
 * with no start date or one that has already begun.
 *
 * From the start rather than always from today because a project planned for
 * November that is "a month long" ends in December, not in a month from now;
 * from today once the start is behind us, because "another month" of a project
 * under way means a month from now.
 */
export function quickDeadline(span: DeadlineSpan, today: string, start?: string): string {
    const from = start && start > today ? start : today;
    if (span === 'week') return addDays(from, 7);
    return addMonths(from, span === 'month' ? 1 : 3);
}

/** Whole days from one ISO date to another; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
    const [y1, m1, d1] = from.split('-').map(Number);
    const [y2, m2, d2] = to.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/**
 * The first steps typed into the sheet, as the tasks they will become: one per
 * line, blanks dropped, and a line pasted with a list marker already on it
 * (`- `, `* `, `1. `, `- [ ] `) taken as the text after the marker, so a list
 * copied from somewhere else does not arrive as `- [ ] - [ ] Buy paint`.
 */
export function cleanSteps(steps: readonly string[]): string[] {
    return steps
        .flatMap((s) => s.split(/\r?\n/))
        .map((s) =>
            s
                .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '')
                .replace(/^\s*\[.\]\s+/, '')
                .trim()
        )
        .filter(Boolean);
}
