import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TFile, type App } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useNow } from '../../../core/useNow';
import { useZenithStore } from '../../../store';
import type { DashboardWidgetProps } from '../widgets';
import { ROOM_WIDE, useCardRoom } from '../cardRoom';
import {
    JournalWriter,
    journalConfig,
    type JournalConfig,
} from '../../journal/services/journalWriter';
import { intlLocale, useTranslation, type Translator } from '../../../core/i18n';

import { ICON } from '../../../components/shared/iconSize';
// ── Helpers ──────────────────────────────────────────

function padTwo(n: number): string {
    return n.toString().padStart(2, '0');
}

/**
 * The locale to format dates in.
 *
 * Zenith's own language, not the machine's. The widget used to pass `undefined`
 * to `toLocaleDateString`, which follows the OS — so a Russian interface could
 * show English weekday names, and nothing in settings would explain why.
 */
function dateLocale(t: Translator): string {
    return intlLocale(t.locale, 'en-GB');
}

/** Local `yyyy-mm-dd` key (stable identity for "is this cell today?"). */
function ymd(d: Date): string {
    return `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())}`;
}

/** Monday-first weekday labels (Jan 1 2024 was a Monday). */
function weekdayLabels(locale: string): string[] {
    return Array.from({ length: 7 }, (_, i) =>
        new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' })
    );
}

/** 42 dates (6 weeks) covering `month`, Monday-aligned, with adjacent-month
 *  spill days so every row is full. */
function monthGrid(year: number, month: number): Date[] {
    const first = new Date(year, month, 1);
    const lead = (first.getDay() + 6) % 7; // days shown before the 1st (Mon = 0)
    return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - lead + i));
}

// ── Daily notes ──────────────────────────────────────

/**
 * Opening a day from the calendar goes through the journal's own writer.
 *
 * It used to read the CORE Daily Notes plugin's folder and format instead,
 * which is the wrong place twice over. Zenith's journal is deliberately
 * independent of that plugin — its own folder, pattern and template — so even
 * with the core plugin on and configured, the calendar could file a note
 * somewhere the journal would never look for it. And with the core plugin off,
 * its options object is simply empty: no folder, no format, so every day landed
 * as `YYYY-MM-DD.md` in the vault root.
 *
 * `ensureNote` is the same call the journal view and the check-in widget use.
 * It builds the note from the configured template, creates whatever folders the
 * filename pattern implies, and survives two clicks racing each other.
 */
async function openDailyNote(app: App, writer: JournalWriter, config: JournalConfig, iso: string) {
    const file = await writer.ensureNote(config, iso);
    // A new tab, so the dashboard stays where it was.
    await app.workspace.getLeaf('tab').openFile(file);
}

// ── Mini calendar ────────────────────────────────────

/**
 * A functional month calendar wired to the vault: days with tasks (due /
 * scheduled / start) or an existing daily note get a dot, today is highlighted,
 * ‹ › page through months, the title jumps back to today, and clicking a day
 * opens (creating if needed) its daily note in a new tab.
 *
 * Memoized on `todayStr` so the clock's per-second re-render doesn't touch it;
 * its own state (viewed month, refresh tick) plus the task-store subscription
 * still re-render it when they should.
 */
/**
 * What a day carries, and the way into it: whether it has tasks, whether it
 * has a note, and opening — making, if need be — that note.
 */
function useDays() {
    const { app } = useApp();
    const tasks = useZenithStore((s) => s.tasks);
    const settings = useZenithStore((s) => s.settings);
    // Bumped after creating a note so its dot appears without a full reload.
    const [tick, setTick] = useState(0);

    // Set of `yyyy-mm-dd` that carry at least one task, for the day dots.
    const taskDays = useMemo(() => {
        const set = new Set<string>();
        for (const t of tasks) {
            for (const d of [t.dueDate, t.scheduledDate, t.startDate]) {
                if (d) set.add(d.slice(0, 10));
            }
        }
        return set;
    }, [tasks]);

    const writer = useMemo(() => new JournalWriter(app), [app]);
    // Rebuilt whenever the journal's folder, pattern or template changes, so a
    // setting edited in another pane reaches the calendar without a reload.
    const config = useMemo(() => journalConfig(settings), [settings]);
    const hasNote = (d: Date): boolean => writer.find(config, ymd(d)) instanceof TFile;
    void tick; // `hasNote` reads the vault live; `tick` just forces a recheck.

    const openDay = (d: Date) => {
        void openDailyNote(app, writer, config, ymd(d))
            .then(() => setTick((n) => n + 1))
            .catch((err) => console.error('Zenith: could not open the daily note', err));
    };

    return { taskDays, hasNote, openDay };
}

const MiniCalendar: React.FC<{ todayStr: string }> = React.memo(({ todayStr }) => {
    const t = useTranslation();
    const { taskDays, hasNote, openDay } = useDays();

    const [view, setView] = useState(() => {
        const d = new Date();
        return { y: d.getFullYear(), m: d.getMonth() };
    });

    const locale = dateLocale(t);
    const cells = useMemo(() => monthGrid(view.y, view.m), [view]);
    const weekdays = useMemo(() => weekdayLabels(locale), [locale]);
    // Month and year formatted apart and joined by hand. Asking the locale for
    // both at once gets "август 2026 г." in Russian — correct for prose, and
    // three characters of legal boilerplate in a calendar header.
    const title = useMemo(() => {
        const first = new Date(view.y, view.m, 1);
        return `${first.toLocaleDateString(locale, { month: 'long' })} ${view.y}`;
    }, [view, locale]);

    const shift = (delta: number) =>
        setView((v) => {
            const d = new Date(v.y, v.m + delta, 1);
            return { y: d.getFullYear(), m: d.getMonth() };
        });
    const reset = () => {
        const d = new Date();
        setView({ y: d.getFullYear(), m: d.getMonth() });
    };

    return (
        <div className="zenith-cal">
            {/* Title left, both arrows together on the right. Stranding the
                title between them made two controls that do the same kind of
                thing sit as far apart as the header allowed. */}
            <div className="zenith-cal__head">
                <button className="zenith-cal__title" onClick={reset} title={t('clock.thisMonth')}>
                    {title}
                </button>
                <span className="zenith-cal__nav-group">
                    <button
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm"
                        onClick={() => shift(-1)}
                        aria-label={t('clock.prevMonth')}
                    >
                        <ChevronLeft size={ICON.md} />
                    </button>
                    <button
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm"
                        onClick={() => shift(1)}
                        aria-label={t('clock.nextMonth')}
                    >
                        <ChevronRight size={ICON.md} />
                    </button>
                </span>
            </div>

            <div className="zenith-cal__weekdays" aria-hidden="true">
                {weekdays.map((w, i) => (
                    <span key={i} className={`zenith-cal__wd ${i >= 5 ? 'is-weekend' : ''}`}>
                        {w}
                    </span>
                ))}
            </div>

            <div className="zenith-cal__grid">
                {cells.map((d) => {
                    const key = ymd(d);
                    const dow = (d.getDay() + 6) % 7;
                    const task = taskDays.has(key);
                    const note = hasNote(d);
                    const cls = [
                        'zenith-cal__day',
                        d.getMonth() !== view.m ? 'is-out' : '',
                        key === todayStr ? 'is-today' : '',
                        dow >= 5 ? 'is-weekend' : '',
                    ]
                        .filter(Boolean)
                        .join(' ');
                    return (
                        <button
                            key={key}
                            className={cls}
                            onClick={() => openDay(d)}
                            aria-current={key === todayStr ? 'date' : undefined}
                            title={t('clock.openDay', {
                                date: d.toLocaleDateString(locale, {
                                    day: 'numeric',
                                    month: 'long',
                                }),
                            })}
                        >
                            <span className="zenith-cal__num">{d.getDate()}</span>
                            <span className="zenith-cal__dots">
                                {task && <i className="zenith-cal__dot is-task" />}
                                {note && <i className="zenith-cal__dot is-note" />}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
});
MiniCalendar.displayName = 'MiniCalendar';

// ── Component ────────────────────────────────────────

/**
 * The time and the date. A card the width of the board has the month beside
 * them, each day a way into its note.
 */
export const TimeWidget: React.FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const now = useNow(1000);
    const room = useCardRoom();
    const locale = dateLocale(t);
    const date = now.toLocaleDateString(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });

    return (
        <div className="zenith-clock">
            <div className="zenith-clock__main">
                <span className="zenith-clock__time" role="timer">
                    {now.getHours()}:{padTwo(now.getMinutes())}
                </span>
                <span className="zenith-clock__date">{date}</span>
            </div>
            {room.width >= ROOM_WIDE && <MiniCalendar todayStr={ymd(now)} />}
        </div>
    );
};
