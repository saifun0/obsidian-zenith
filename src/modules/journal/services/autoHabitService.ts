import { Notice, type App } from 'obsidian';
import { featureEnabled } from '../../../core/features';
import { wasEditedHere } from '../../../core/localEdits';
import { getTodayString } from '../../../core/dateUtils';
import { isRestWord, type JournalTracker } from '../../../core/journalConfig';
import { translateNow } from '../../../core/i18n';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { onItemProgress } from '../../content/services/progressEvents';
import {
    autoValue,
    finishedBetween,
    taskKey,
    trackersOfProgress,
    trackersOfTask,
} from './autoHabits';
import { entriesByDate } from './journalStats';
import { fillTrackerValues, setTrackerValue } from './journalActions';
import { usableTrackers } from './usableTrackers';

/**
 * Ticks a habit when the thing itself is done (see `autoHabits`).
 *
 * It listens to the store rather than to the buttons: a task closed from the
 * list, the calendar, the board or by hand in the note is closed all the same.
 *
 * What the user marked is never touched. A value already there stays, and one
 * this service wrote is taken back only with the task that earned it, and only
 * while it still says what was written.
 */
export class AutoHabitService {
    private disposers: Array<() => void> = [];
    /** What was ticked this session, by the task that earned it. */
    private readonly earned = new Map<string, { date: string; trackerId: string }[]>();

    constructor(private readonly app: App) {}

    start(): void {
        this.disposers.push(
            useZenithStore.subscribe(
                (s) => s.tasks,
                (after, before) => this.onTasks(before, after)
            ),
            onItemProgress((item) => {
                const { settings } = useZenithStore.getState();
                const type = settings.contentTypes.find((c) => c.id === item.type);
                const trackers = trackersOfProgress(
                    { id: item.type, label: type?.label ?? item.type },
                    this.trackers()
                );
                for (const tracker of trackers) void this.tick(tracker);
            })
        );
    }

    stop(): void {
        this.disposers.forEach((d) => d());
        this.disposers = [];
        this.earned.clear();
    }

    private trackers(): JournalTracker[] {
        const { settings } = useZenithStore.getState();
        return featureEnabled(settings, 'journal.autoHabits') ? usableTrackers(settings) : [];
    }

    private onTasks(before: readonly Task[], after: readonly Task[]): void {
        const trackers = this.trackers();
        if (trackers.length === 0) return;
        const { finished, reopened } = finishedBetween(before, after, getTodayString());
        for (const task of finished) {
            // Closed on another device: that one has ticked it, in a note
            // that may not have arrived yet.
            if (!wasEditedHere(this.app, task.filePath)) continue;
            for (const tracker of trackersOfTask(task, trackers)) {
                void this.tick(tracker, taskKey(task));
            }
        }
        for (const key of reopened) void this.untick(key);
    }

    private entry(date: string) {
        return entriesByDate(useZenithStore.getState().journalEntries).get(date);
    }

    private async tick(tracker: JournalTracker, by?: string): Promise<void> {
        const date = getTodayString();
        const value = autoValue(tracker);
        const entry = this.entry(date);
        if (value === null || (entry && tracker.id in entry.values)) return;
        if (isRestWord(entry?.texts?.[tracker.id])) return;
        const { settings } = useZenithStore.getState();
        const wrote = await fillTrackerValues(this.app, settings, date, { [tracker.id]: value });
        if (!wrote?.length) return;
        if (by)
            this.earned.set(by, [...(this.earned.get(by) ?? []), { date, trackerId: tracker.id }]);
        new Notice(translateNow('journal.auto.ticked', { name: tracker.label }));
    }

    private async untick(key: string): Promise<void> {
        const marks = this.earned.get(key);
        if (!marks) return;
        this.earned.delete(key);
        const { settings } = useZenithStore.getState();
        for (const { date, trackerId } of marks) {
            const tracker = settings.journalTrackers.find((x) => x.id === trackerId);
            if (!tracker || this.entry(date)?.values[trackerId] !== autoValue(tracker)) continue;
            // Another finished task may have earned the same mark.
            if (
                [...this.earned.values()]
                    .flat()
                    .some((m) => m.date === date && m.trackerId === trackerId)
            )
                continue;
            await setTrackerValue(this.app, settings, date, trackerId, null);
        }
    }
}
