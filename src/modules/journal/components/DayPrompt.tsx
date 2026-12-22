import React, { useMemo, useState, type FC } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useTranslation, type Translator } from '../../../core/i18n';
import { undoNotice } from '../../../core/undoNotice';
import { useFeature } from '../../../core/useFeature';
import { ICON } from '../../../components/shared/iconSize';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { plainTitle } from '../../tasks/services/titleLinks';
import { addDays } from '../services/journalDates';
import { entriesByDate } from '../services/journalStats';
import { fillTrackerValues, writeTrackerValues } from '../services/journalActions';
import { FOCUS_KEY } from '../services/rituals';
import { mainTaskOf } from '../services/dayPlan';
import { usableTrackers } from '../services/usableTrackers';
import { EVENING_HOUR, MORNING_UNTIL, missingUsual, type UsualValue } from '../services/usualDay';

export type DayAsk =
    | { kind: 'usual'; id: string; date: string; yesterday: boolean; missing: UsualValue[] }
    | { kind: 'focus'; id: string; date: string; task: Task };

/** Where a refusal is remembered: this device, and only the last one of each kind. */
const SKIP_KEY = 'zenith-day-skipped';

/** "Mood 4": the answer as it will be written. A check says it by being named. */
function said({ tracker, value }: UsualValue): string {
    if (value === true) return tracker.label;
    return [tracker.label, value, tracker.unit]
        .filter((x) => x !== undefined && x !== '')
        .join(' ');
}

/**
 * The one thing worth asking about the day right now, if there is one.
 *
 * One at a time, and only while it can still be answered by pressing once:
 * in the morning what yesterday was left without, then which of today's tasks
 * is the main one; in the evening what today still lacks.
 */
export function useDayAsk(today: string, hour: number, tasks: readonly Task[]): DayAsk | null {
    const { app } = useApp();
    const entries = useZenithStore((s) => s.journalEntries);
    const settings = useZenithStore((s) => s.settings);
    const usualOn = useFeature('journal.usualDay');
    const planOn = useFeature('journal.dayPlan');

    return useMemo(() => {
        const byDate = entriesByDate(entries);
        const trackers = usableTrackers(settings);
        const skipped = (app.loadLocalStorage(SKIP_KEY) ?? {}) as Record<string, string>;
        const asks: DayAsk[] = [];
        const usual = (date: string, yesterday: boolean) => {
            const missing = missingUsual(trackers, byDate, date);
            const id = `usual:${date}`;
            if (missing.length) asks.push({ kind: 'usual', id, date, yesterday, missing });
        };

        if (usualOn && hour < MORNING_UNTIL) usual(addDays(today, -1), true);
        if (planOn && hour < MORNING_UNTIL && !byDate.get(today)?.texts?.[FOCUS_KEY]) {
            const task = mainTaskOf(tasks);
            if (task) asks.push({ kind: 'focus', id: `focus:${today}`, date: today, task });
        }
        if (usualOn && hour >= EVENING_HOUR) usual(today, false);
        return asks.find((ask) => skipped[ask.kind] !== ask.id) ?? null;
    }, [app, entries, settings, usualOn, planOn, hour, today, tasks]);
}

function wording(ask: DayAsk, t: Translator): { text: string; action: string } {
    if (ask.kind === 'focus') {
        return {
            text: t('today.ask.focus', { task: plainTitle(ask.task.title) }),
            action: t('today.ask.choose'),
        };
    }
    const list = ask.missing.map(said).join(', ');
    return {
        text: t(ask.yesterday ? 'today.ask.yesterday' : 'today.ask.today', { list }),
        action: t('today.ask.usual'),
    };
}

/** The line itself: the question with its answer in it, a word to agree with, a cross. */
export const DayPrompt: FC<{ ask: DayAsk }> = ({ ask }) => {
    const t = useTranslation();
    const { app } = useApp();
    const settings = useZenithStore((s) => s.settings);
    const [state, setState] = useState<{ id: string; busy: boolean }>({ id: '', busy: false });
    const { text, action } = wording(ask, t);
    // Pressed or waved away: gone at once, without waiting for the note.
    if (state.id === ask.id && !state.busy) return null;

    const skip = () => {
        const all = (app.loadLocalStorage(SKIP_KEY) ?? {}) as Record<string, string>;
        app.saveLocalStorage(SKIP_KEY, { ...all, [ask.kind]: ask.id });
        setState({ id: ask.id, busy: false });
    };

    const agree = async () => {
        setState({ id: ask.id, busy: true });
        if (ask.kind === 'focus') {
            await writeTrackerValues(app, settings, ask.date, { [FOCUS_KEY]: ask.task.title });
            setState({ id: '', busy: false });
            return;
        }
        const wrote = await fillTrackerValues(
            app,
            settings,
            ask.date,
            Object.fromEntries(ask.missing.map((m) => [m.tracker.id, m.value]))
        );
        setState({ id: '', busy: false });
        if (!wrote?.length) return;
        const list = ask.missing.filter((m) => wrote.includes(m.tracker.id)).map(said);
        undoNotice(t('today.ask.done', { list: list.join(', ') }), () => {
            void writeTrackerValues(
                app,
                settings,
                ask.date,
                Object.fromEntries(wrote.map((key) => [key, null]))
            );
        });
    };

    return (
        <div className="zenith-today__ask">
            <span className="zenith-today__ask-text" title={text}>
                {text}
            </span>
            <button
                type="button"
                className="zenith-btn zenith-btn--sm zenith-today__ask-yes"
                disabled={state.busy}
                onClick={() => void agree()}
            >
                {action}
            </button>
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--fine"
                aria-label={t('today.ask.skip')}
                title={t('today.ask.skip')}
                onClick={skip}
            >
                <X size={ICON.sm} />
            </button>
        </div>
    );
};
