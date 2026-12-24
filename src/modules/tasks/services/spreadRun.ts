import { Notice, type App } from 'obsidian';
import type ZenithPlugin from '../../../main';
import { intlLocale, translatorNow } from '../../../core/i18n';
import { isoToDate } from '../../../core/calendarDates';
import { getTodayString } from '../../../core/dateUtils';
import { featureEnabled } from '../../../core/features';
import { undoNotice } from '../../../core/undoNotice';
import { useZenithStore } from '../../../store';
import type { ZenithSettings } from '../../../store/settingsSlice';
import type { Task } from '../../../store/taskSlice';
import { calendarClasses } from '../../study/calendarClasses';
import { studyOptions } from '../../study/useStudy';
import { listedTasks } from './goalTree';
import { lateTasks, spreadOverdue, toToday, type SpreadMove } from './spreadOverdue';
import { TaskWriter } from './taskWriter';

/** The tasks the list shows: a goal's own deadline is not a late task to be moved. */
function shown(tasks: Task[], settings: ZenithSettings): Task[] {
    return featureEnabled(settings, 'tasks.goals')
        ? listedTasks(tasks, settings.tasksGoalTag)
        : tasks;
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Minutes a day already holds: its classes, and its tasks with an end or an estimate. */
function minutesOn(tasks: readonly Task[], settings: ZenithSettings): (date: string) => number {
    const classes = settings.activeModuleIds.includes('study')
        ? (date: string) =>
              calendarClasses(settings.studySchedule, [date], studyOptions(settings)).get(date) ??
              []
        : () => [];
    return (date) => {
        let minutes = 0;
        for (const c of classes(date)) minutes += c.end - c.start;
        for (const task of tasks) {
            if (task.dueDate !== date || task.status === 'done' || task.status === 'cancelled')
                continue;
            minutes +=
                task.dueTime && task.dueEndTime
                    ? Math.max(0, minutesOf(task.dueEndTime) - minutesOf(task.dueTime))
                    : (task.timerMinutes ?? 0);
        }
        return minutes;
    };
}

/** "today 3, tomorrow 2, Fri 1" — where they went, before anyone has to look. */
function whereTo(moves: readonly SpreadMove[], today: string): string {
    const t = translatorNow();
    const counts = new Map<string, number>();
    for (const m of moves) counts.set(m.to, (counts.get(m.to) ?? 0) + 1);
    const weekday = new Intl.DateTimeFormat(intlLocale(t.locale), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
    return [...counts]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, n]) => {
            const name =
                day === today
                    ? t('date.today').toLocaleLowerCase(t.locale)
                    : weekday.format(isoToDate(day));
            return `${name} — ${n}`;
        })
        .join(', ');
}

/** Give every overdue task a day ahead, and say where they went, with a way back. */
export async function runSpreadOverdue(app: App, plugin: ZenithPlugin): Promise<void> {
    const t = translatorNow();
    const { tasks, settings } = useZenithStore.getState();
    const today = getTodayString();
    const list = shown(tasks, settings);
    const moves = spreadOverdue(list, today, {
        minutesOn: minutesOn(list, settings),
        dayHours: settings.calendarDayHours,
        // In the evening "today" is not a day with room in it.
        skipToday: new Date().getHours() >= 18,
    });
    if (moves.length === 0) {
        new Notice(t('tasks.spread.none'));
        return;
    }
    await moveAll(app, plugin, moves, today);
}

/** Every one of these late tasks put on today, with a way back. */
export async function runOverdueToToday(
    app: App,
    plugin: ZenithPlugin,
    tasks: readonly Task[]
): Promise<void> {
    const today = getTodayString();
    const moves = toToday(tasks, today);
    if (moves.length > 0) await moveAll(app, plugin, moves, today);
}

/** Write the moves into their notes, and say what was moved and where to. */
async function moveAll(
    app: App,
    plugin: ZenithPlugin,
    moves: readonly SpreadMove[],
    today: string
): Promise<void> {
    const t = translatorNow();
    const writer = new TaskWriter(app);
    const write = async (which: 'patch' | 'undo', from: readonly SpreadMove[]) => {
        const written: SpreadMove[] = [];
        // One after another: several may be lines of one note.
        for (const m of from) {
            try {
                if (
                    await writer.updateTaskInFile(
                        m.task.filePath,
                        m.task.lineNumber,
                        m[which],
                        m.task.title
                    )
                )
                    written.push(m);
            } catch (err) {
                console.error('Zenith: failed to move an overdue task:', err);
            }
        }
        void plugin.dataService.reloadTasks();
        return written;
    };

    const moved = await write('patch', moves);
    if (moved.length < moves.length) new Notice(t('calendar.error.move'));
    if (moved.length === 0) return;
    undoNotice(
        `${t.plural('tasks.spread.done', moved.length)} ${whereTo(moved, today)}`,
        () => {
            void write('undo', moved).then((back) => {
                if (back.length < moved.length) new Notice(t('tasks.undo.failed'));
            });
        },
        10_000
    );
}

/** How many tasks the button would move. */
export function lateCount(tasks: Task[], settings: ZenithSettings, today: string): number {
    return lateTasks(shown(tasks, settings), today).length;
}
