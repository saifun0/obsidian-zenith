import { Menu } from 'obsidian';
import type { Translator } from '../../../core/i18n';
import type { WeekStart } from '../../../core/calendarDates';
import type { CalendarEntry } from '../services/calendarTasks';
import { canMoveEntry, entryDate, moveTargets } from '../services/calendarMove';

/** What a task's menu on the calendar can do with it. */
export interface EntryMenuActions {
    /** Put it on this day; `null` takes it off the calendar. */
    onMove: (entry: CalendarEntry, to: string | null) => void;
    /** Let the next day picked on the month be the one. */
    onPick: (entry: CalendarEntry) => void;
    onClearTime: (entry: CalendarEntry) => void;
    onOpenNote: (entry: CalendarEntry) => void;
    /** Close it, or open it again. */
    onDone: (entry: CalendarEntry, done: boolean) => void;
    /** Pick it, to be done something to with others. */
    onSelect: (entry: CalendarEntry) => void;
}

/**
 * A task's menu on the calendar — the right-click on a desktop, the long press
 * and the swipe on a phone, where there is no dragging a chip to another day.
 *
 * The days it offers are the ones a task is put off to: today, tomorrow, the
 * weekend, next week; any other is picked on the month itself. A day it is
 * already on is not offered.
 */
export function showEntryMenu(
    t: Translator,
    entry: CalendarEntry,
    at: { x: number; y: number } | MouseEvent,
    today: string,
    weekStart: WeekStart,
    actions: EntryMenuActions
): void {
    const menu = new Menu();
    const { task } = entry;
    const closed = task.status === 'done' || task.status === 'cancelled';

    // A repeat still to come is written nowhere: there is only its note.
    if (entry.ghost) {
        menu.addItem((item) =>
            item
                .setTitle(t('calendar.menu.openNote'))
                .setIcon('file-text')
                .onClick(() => actions.onOpenNote(entry))
        );
        if (at instanceof MouseEvent) menu.showAtMouseEvent(at);
        else menu.showAtPosition(at);
        return;
    }

    // Closing comes first: a block on the hour grid has no circle of its own.
    menu.addItem((item) =>
        item
            .setTitle(t(closed ? 'calendar.swipe.reopen' : 'calendar.menu.done'))
            .setIcon(closed ? 'rotate-ccw' : 'check')
            .onClick(() => actions.onDone(entry, !closed))
    );
    menu.addSeparator();

    if (canMoveEntry(entry)) {
        const to = moveTargets(today, weekStart);
        const days: Array<[string, string, string]> = [
            [to.today, 'tasks.menu.today', 'calendar-check'],
            [to.tomorrow, 'tasks.menu.tomorrow', 'sunrise'],
            [to.weekend, 'calendar.menu.weekend', 'sofa'],
            [to.nextWeek, 'calendar.menu.nextWeek', 'calendar-range'],
        ];
        const seen = new Set<string>([entryDate(entry) ?? '']);
        for (const [day, key, icon] of days) {
            if (seen.has(day)) continue;
            seen.add(day);
            menu.addItem((item) =>
                item
                    .setTitle(t(key))
                    .setIcon(icon)
                    .onClick(() => actions.onMove(entry, day))
            );
        }
        menu.addItem((item) =>
            item
                .setTitle(t('calendar.menu.pick'))
                .setIcon('calendar-search')
                .onClick(() => actions.onPick(entry))
        );
        menu.addItem((item) =>
            item
                .setTitle(t(entry.picked ? 'calendar.menu.unselect' : 'calendar.menu.select'))
                .setIcon('list-checks')
                .onClick(() => actions.onSelect(entry))
        );
        menu.addSeparator();
        if (task.dueTime && entry.kind !== 'start' && entry.kind !== 'scheduled') {
            menu.addItem((item) =>
                item
                    .setTitle(t('calendar.menu.clearTime'))
                    .setIcon('clock')
                    .onClick(() => actions.onClearTime(entry))
            );
        }
        if (entryDate(entry)) {
            menu.addItem((item) =>
                item
                    .setTitle(t('tasks.menu.nodate'))
                    .setIcon('calendar-x')
                    .onClick(() => actions.onMove(entry, null))
            );
        }
        menu.addSeparator();
    }

    menu.addItem((item) =>
        item
            .setTitle(t('calendar.menu.openNote'))
            .setIcon('file-text')
            .onClick(() => actions.onOpenNote(entry))
    );

    if (at instanceof MouseEvent) menu.showAtMouseEvent(at);
    else menu.showAtPosition(at);
}
