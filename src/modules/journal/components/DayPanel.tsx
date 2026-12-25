import React, { Fragment, useMemo, type FC, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Plus } from 'lucide-react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { partAt, type JournalTracker } from '../../../core/journalConfig';
import type { JournalEntry, TrackerValue } from '../../../store/journalSlice';
import type { Task } from '../../../store/taskSlice';
import { useFeature } from '../../../core/useFeature';
import { ICON } from '../../../components/shared/iconSize';
import { Rolling } from '../../../components/shared/Rolling';
import { TaskLines } from '../../tasks/components/TaskLines';
import { keptOn, type HabitStreak } from '../services/habitMonth';
import { proseOf } from '../services/journalParser';
import { dayTitle } from '../services/journalDates';
import type { YearAgo } from '../services/yearAgo';
import { DayMark } from './DayMark';
import { DayNote } from './DayNote';
import { YearAgoCard } from './YearAgoCard';

/** How much of the day's writing the panel shows; the rest is the note's. */
const DAY_PREVIEW_CHARS = 600;
/** The day's tasks before "3 more". */
const TASKS_SHOWN = 4;

interface DayPanelProps {
    date: string;
    entry?: JournalEntry;
    trackers: JournalTracker[];
    /** Tasks due on this day, or living in this day's note. */
    tasks: Task[];
    /** Each habit's current run as of this day, by tracker id. */
    streaks?: Map<string, HabitStreak>;
    /** The same day in an earlier year. */
    ago?: YearAgo | null;
    /** A phone's page: the day is its title already, and the month stands under it. */
    narrow?: boolean;
    children?: ReactNode;
    onOpen: (date?: string) => void;
    onCreate: () => void;
    onWrite: (text: string) => Promise<boolean>;
    onTrackerChange: (tracker: JournalTracker, next: TrackerValue | null) => void;
    onShiftDay: (delta: number) => void;
}

/**
 * The selected day: its marks, what was written, its tasks, and the same day a
 * year ago.
 *
 * The marks are live even for a day with no note yet — they create one,
 * because "I forgot to log yesterday" is the single most common reason to be
 * looking at a past day.
 */
export const DayPanel: FC<DayPanelProps> = ({
    date,
    entry,
    trackers,
    tasks,
    streaks,
    ago,
    narrow,
    children,
    onOpen,
    onCreate,
    onWrite,
    onTrackerChange,
    onShiftDay,
}) => {
    const t = useTranslation();
    const wordsOn = useFeature('journal.wordCount');
    const locale = intlLocale(t.locale);
    const { kept, total } = keptOn(entry, trackers);
    const prose = useMemo(
        () => proseOf(entry?.body ?? '').slice(0, DAY_PREVIEW_CHARS),
        [entry?.body]
    );
    const openTasks = tasks.filter((x) => x.status !== 'done' && x.status !== 'cancelled').length;

    const marks = (
        <section className="zenith-jday__marks">
            <h2 className="zenith-jday__section-title">
                {t('journal.trackers')}
                {total > 0 &&
                    (kept === total ? (
                        <small className="is-full">{t('journal.marks.all')}</small>
                    ) : (
                        <small>
                            <Rolling value={kept} /> {t('journal.marks.of', { total })}
                        </small>
                    ))}
            </h2>
            {trackers.length === 0 && (
                <p className="zenith-jday__empty">{t('journal.noTrackers')}</p>
            )}
            {trackers.map((tracker, i) => {
                const part = partAt(trackers, i);
                return (
                    <Fragment key={tracker.id}>
                        {part !== undefined && (
                            <h3 className="zenith-jday__part">
                                {t(`journal.part.${part ?? 'any'}`)}
                            </h3>
                        )}
                        <DayMark
                            tracker={tracker}
                            value={entry?.values[tracker.id]}
                            streak={streaks?.get(tracker.id)}
                            onChange={(next) => onTrackerChange(tracker, next)}
                        />
                    </Fragment>
                );
            })}
        </section>
    );
    const note = (
        <section className="zenith-jday__written">
            <h2 className="zenith-jday__section-title">
                {t('journal.preview')}
                {wordsOn && !!entry?.words && (
                    <small>{t.plural('journal.words', entry.words)}</small>
                )}
            </h2>
            <DayNote key={date} prose={prose} onOpen={() => onOpen()} onWrite={onWrite} />
        </section>
    );
    const todo = tasks.length > 0 && (
        <section>
            <h2 className="zenith-jday__section-title">
                {t('journal.dayTasks')}
                {openTasks > 0 && (
                    <small>
                        <Rolling value={openTasks} />
                    </small>
                )}
            </h2>
            <TaskLines key={date} tasks={tasks} day={date} limit={TASKS_SHOWN} />
        </section>
    );
    const then = ago && (
        <YearAgoCard
            ago={ago}
            scale={trackers.find((tracker) => tracker.kind === 'scale')}
            onOpen={onOpen}
        />
    );

    if (narrow) {
        return (
            <div className="zenith-jday is-narrow">
                {marks}
                {note}
                {todo}
                {children}
                {then}
            </div>
        );
    }
    return (
        <div className="zenith-jday">
            <header className="zenith-jday__head">
                <h2 className="zenith-jday__title">{dayTitle(date, locale)}</h2>
                <div className="zenith-jday__arrows">
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                        aria-label={t('journal.prevDay')}
                        title={t('journal.prevDay')}
                        onClick={() => onShiftDay(-1)}
                    >
                        <ChevronLeft size={ICON.md} />
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                        aria-label={t('journal.nextDay')}
                        title={t('journal.nextDay')}
                        onClick={() => onShiftDay(1)}
                    >
                        <ChevronRight size={ICON.md} />
                    </button>
                </div>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline zenith-btn--md"
                    onClick={entry ? () => onOpen() : onCreate}
                >
                    {entry ? <ExternalLink size={ICON.sm} /> : <Plus size={ICON.sm} />}
                    {t(entry ? 'journal.openNote' : 'journal.createNote')}
                </button>
            </header>
            <div className="zenith-jday__body">
                <div>
                    {marks}
                    {then}
                </div>
                <div>
                    {note}
                    {todo}
                </div>
            </div>
        </div>
    );
};
