import { Notice, Platform } from 'obsidian';
import { useZenithStore } from '../../store';
import { featureEnabled } from '../features';
import { openFileAtLine } from '../openInVault';
import { resolveLocale, translate, translateNow } from '../i18n';
import { ZenithNotice } from '../zenithNotice';
import type { EventSource, Scheduler, SourceEvent } from '../scheduler';
import {
    addRecord,
    DEFAULT_LIFE_MS,
    isOver,
    isQuiet,
    markRead,
    removeRecord,
    snoozeRecord,
    snoozeUntil,
    wakeRecord,
    type NotificationRecord,
    type NotificationState,
    type OpenTarget,
    type SnoozeChoice,
} from './notificationState';
import type ZenithPlugin from '../../main';

/** How long a passing word that could not be shown is still news. */
const PASSING_LIFE_MS = 3 * 3_600_000;

/** What a source is known by, on its notices and in the list. */
export const SOURCE_ICONS: Readonly<Record<string, string>> = {
    prayer: 'moon-star',
    tasks: 'circle-check',
    rituals: 'notebook-pen',
    study: 'graduation-cap',
    timer: 'timer',
};

/** What a source hands over to be told. */
export interface NotificationDraft {
    /** The scheduler event's key — one occurrence, one record. */
    key: string;
    source: string;
    title: string;
    body?: string;
    at: number;
    open?: OpenTarget;
    /** The source registered a way to mark this done. */
    completable?: boolean;
    /** From when on it says nothing any more. Three days, unless said. */
    until?: number;
    /** Of these only the newest stands in the center. */
    group?: string;
    /**
     * Shown and gone, never recorded: "your timer is up", or the morning's
     * count of tasks, which the board shows all day anyway.
     */
    passing?: boolean;
    /**
     * How the center words it, where the notice counts down: "in 10 min" is
     * no longer true by the time the list is opened.
     */
    kept?: { title?: string; body?: string };
}

/** What a source can do with its own notifications beyond opening them. */
export interface SourceActions {
    /** Mark the thing done. Resolves false when it could not be. */
    complete?: (record: NotificationRecord) => Promise<boolean>;
    /** Whether marking it done makes sense yet: a prayer's time has come in. */
    ready?: (record: NotificationRecord) => boolean;
    /** The thing was dealt with elsewhere, so the center has nothing to ask. */
    settled?: (record: NotificationRecord) => boolean;
}

interface SnoozeEvent extends SourceEvent {
    id: string;
}

/**
 * The notification center: where every reminder is recorded, and how it is
 * shown.
 *
 * Two ways out, and they are separate on purpose. A record goes into the
 * center — unless the center is switched off — whether or not anyone saw it
 * pop up; a popup is shown only when the moment is now, the hours are not
 * quiet, and the source is not one the user asked to keep silent. That is
 * what lets "nothing is lost" and "nothing wakes me at night" both be true.
 *
 * On a computer the popup can also be the system's own notification. On a
 * phone it can only ever be inside Obsidian — a plugin cannot reach the phone's
 * notifications — and the settings say so rather than letting anyone expect
 * otherwise.
 */
export class NotificationCenter implements EventSource<SnoozeEvent> {
    readonly id = 'center';
    private readonly actions = new Map<string, SourceActions>();

    constructor(
        private readonly plugin: ZenithPlugin,
        private readonly scheduler: Scheduler
    ) {}

    // ── State ───────────────────────────────────────

    private get state(): NotificationState {
        return useZenithStore.getState().notifications;
    }

    private update(change: (state: NotificationState) => NotificationState): void {
        useZenithStore.getState().updateNotifications(change);
    }

    private get recording(): boolean {
        return featureEnabled(useZenithStore.getState().settings, 'notify.center');
    }

    /** What a source may do with its records, beyond opening them. */
    registerActions(source: string, actions: SourceActions): () => void {
        this.actions.set(source, actions);
        return () => {
            if (this.actions.get(source) === actions) this.actions.delete(source);
        };
    }

    canComplete(record: NotificationRecord): boolean {
        const actions = this.actions.get(record.source);
        return !!record.completable && !!actions?.complete && (actions.ready?.(record) ?? true);
    }

    settled(record: NotificationRecord): boolean {
        return this.actions.get(record.source)?.settled?.(record) ?? false;
    }

    // ── Telling ─────────────────────────────────────

    /**
     * Tell the user about something, now or — `late` — after the fact.
     *
     * Late is recorded as missed and never pops up: "it is time for maghrib",
     * two hours after maghrib, is a wrong statement about the present. With
     * the center off there is nowhere to keep a missed one, which is the one
     * case in which it is dropped.
     */
    notify(draft: NotificationDraft, late: boolean): void {
        const now = Date.now();
        const record: NotificationRecord = {
            id: `${draft.key}@${now}`,
            key: draft.key,
            source: draft.source,
            title: draft.kept?.title ?? draft.title,
            body: draft.kept?.body ?? draft.body,
            at: draft.at,
            createdAt: now,
            open: draft.open,
            completable: draft.completable,
            until: draft.until ?? draft.at + DEFAULT_LIFE_MS,
            ...(draft.group ? { group: draft.group } : {}),
            ...(late ? { missed: true } : {}),
        };
        const shows = !late && this.mayShow(record.source, now);
        // A passing word is not kept once it has been shown, nor when it is
        // late. Held back by quiet hours or by "only in the center", the list
        // is the one place it can be read, for as long as it is still news.
        if (draft.passing && !shows) record.until = draft.at + PASSING_LIFE_MS;
        const keeps = !draft.passing || (!shows && !late);
        // Missed and over already — yesterday's maghrib — is not worth a line.
        if (this.recording && keeps && !isOver(record, now)) {
            this.update((s) => addRecord(s, record, now));
        }
        if (!late) this.popup({ ...record, title: draft.title, body: draft.body });
    }

    /** Whether the hour and the source let anything pop up. */
    private mayShow(source: string, now: number): boolean {
        const { settings } = useZenithStore.getState();
        return (
            !settings.notifyMuted.includes(source) &&
            !isQuiet(now, settings.notifyQuietFrom, settings.notifyQuietTo)
        );
    }

    /** Show it, if the hour and the source allow. */
    private popup(record: NotificationRecord): void {
        const { settings } = useZenithStore.getState();
        if (!this.mayShow(record.source, Date.now())) return;

        // One thing to press. Marking it done, where that can be done from
        // here; putting it off, where it is in the center to come back from.
        const kept = this.state.records.some((r) => r.id === record.id);
        const action = this.canComplete(record)
            ? { label: translateNow('notify.done'), run: () => void this.complete(record) }
            : kept
              ? { label: translateNow('notify.later'), run: () => this.snooze(record, '10m') }
              : undefined;
        new ZenithNotice({
            mark: { icon: SOURCE_ICONS[record.source] ?? 'bell', tone: 'accent' },
            title: record.title,
            body: record.body,
            action,
            onPress: record.open && (() => void this.open(record)),
            timeout: 10_000,
        });

        if (settings.notifySystem && Platform.isDesktopApp) this.system(record);
    }

    /**
     * The operating system's own notification. Asked for once, the first time
     * it is needed; a refusal is respected silently, since the in-app notice
     * has already been shown.
     */
    private system(record: NotificationRecord): void {
        if (typeof window.Notification === 'undefined') return;
        const show = () => {
            const n = new window.Notification(record.title, { body: record.body ?? '' });
            n.onclick = () => {
                window.focus();
                void this.open(record);
            };
        };
        if (window.Notification.permission === 'granted') {
            show();
        } else if (window.Notification.permission === 'default') {
            void window.Notification.requestPermission().then((p) => {
                if (p === 'granted') show();
            });
        }
    }

    // ── Acting on a record ──────────────────────────

    async open(record: NotificationRecord): Promise<void> {
        // Opened is dealt with, unless there is something to be done there: a
        // task stays until it is ticked.
        this.update((s) =>
            record.completable ? markRead(s, record.id, Date.now()) : removeRecord(s, record.id)
        );
        const target = record.open;
        if (!target) return;
        if ('path' in target) {
            await openFileAtLine(this.plugin.app, target.path, target.line);
            return;
        }
        if ('module' in target) {
            await this.plugin.moduleManager.get(target.module)?.activateView();
            return;
        }
        if ('command' in target) {
            (
                this.plugin.app as unknown as {
                    commands: { executeCommandById(id: string): boolean };
                }
            ).commands.executeCommandById(target.command);
            return;
        }
        const { workspace } = this.plugin.app;
        const existing = workspace.getLeavesOfType(target.view);
        if (existing.length > 0) {
            await workspace.revealLeaf(existing[0]);
            return;
        }
        const leaf = workspace.getLeaf('tab');
        await leaf.setViewState({ type: target.view, active: true });
        await workspace.revealLeaf(leaf);
    }

    snooze(record: NotificationRecord, choice: SnoozeChoice): void {
        this.update((s) => snoozeRecord(s, record.id, snoozeUntil(choice, Date.now())));
        this.scheduler.reschedule();
    }

    dismiss(record: NotificationRecord): void {
        this.update((s) => removeRecord(s, record.id));
    }

    async complete(record: NotificationRecord): Promise<void> {
        const complete = this.actions.get(record.source)?.complete;
        if (!complete) return;
        const ok = await complete(record);
        if (ok) this.update((s) => removeRecord(s, record.id));
        else new Notice(translate(resolveLocale(useZenithStore.getState().settings.language), 'notify.completeFailed'));
    }

    // ── Snoozes, as a source of their own ───────────

    events(from: number, to: number): SnoozeEvent[] {
        return this.state.records
            .filter((r) => r.snoozedUntil !== undefined && r.snoozedUntil >= from && r.snoozedUntil < to)
            .map((r) => ({ key: `snooze:${r.id}:${r.snoozedUntil}`, at: r.snoozedUntil!, id: r.id }));
    }

    /**
     * A snooze coming round. Back in the list as unread — and, when its time
     * is now rather than hours ago, shown again.
     */
    deliver(event: SnoozeEvent, late: boolean): void {
        const record = this.state.records.find((r) => r.id === event.id);
        if (!record) return;
        if (this.settled(record)) {
            this.update((s) => removeRecord(s, record.id));
            return;
        }
        this.update((s) => wakeRecord(s, record.id, Date.now()));
        if (!late) this.popup(record);
    }
}
