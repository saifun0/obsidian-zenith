import React, { useMemo, type FC } from 'react';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { getTodayString } from '../../../core/dateUtils';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { ROOM_MEDIUM, useCardNote, useCardRoom } from '../../dashboard/cardRoom';
import { usableTrackers } from '../services/usableTrackers';
import { entriesByDate, journalStats } from '../services/journalStats';
import { recentHabits } from '../services/habitMonth';
import { HabitGlance } from './HabitGlance';

/** The days the figures are counted over. */
const WINDOW_DAYS = 30;

/** Days of dots: two weeks, or one where the card is narrow. */
const DAYS = { narrow: 7, wide: 14, whole: 28 };

/**
 * The journal at a glance: a line for every tracker, or — while none are kept
 * — three figures about the writing itself. The run and the days written are
 * the card's note. Read-only: marks are made in the Today card and the journal.
 */
export const JournalStatsWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const wordsOn = useFeature('journal.wordCount');
    const entries = useZenithStore((s) => s.journalEntries);
    const settings = useZenithStore((s) => s.settings);
    const trackers = useMemo(() => usableTrackers(settings), [settings]);
    const weekStart = settings.journalWeekStart;
    const { width } = useCardRoom();
    const days = width >= 900 ? DAYS.whole : width >= ROOM_MEDIUM ? DAYS.wide : DAYS.narrow;

    const today = getTodayString();
    const stats = useMemo(
        () => journalStats(entries, trackers, today, WINDOW_DAYS, weekStart),
        [entries, trackers, today, weekStart]
    );
    const rows = useMemo(
        () => recentHabits(entriesByDate(entries), trackers, today, days, weekStart),
        [entries, trackers, today, days, weekStart]
    );
    useCardNote(
        rows.length
            ? `${t('journal.stats.streakShort')} ${stats.currentStreak} · ${t(
                  'journal.widget.coverage',
                  { count: stats.inRange, days: stats.windowDays }
              )}`
            : ''
    );

    if (rows.length > 0) return <HabitGlance rows={rows} stats={stats.trackers} />;

    const facts = [
        [stats.currentStreak, t.plural('journal.fact.streak', stats.currentStreak)],
        [stats.inRange, t.plural('journal.fact.entries', stats.inRange)],
        ...(wordsOn
            ? [
                  [
                      stats.words.toLocaleString(intlLocale(t.locale)),
                      t.plural('journal.fact.words', stats.words),
                  ],
              ]
            : []),
    ];
    return (
        <dl className="zenith-wfacts">
            {facts.map(([value, label]) => (
                <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                </div>
            ))}
        </dl>
    );
};
