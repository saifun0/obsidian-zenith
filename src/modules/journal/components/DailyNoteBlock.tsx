import React, { useMemo, type FC } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import type { JournalTracker } from '../../../core/journalConfig';
import { usableTrackers } from '../services/usableTrackers';
import type { TrackerValue } from '../../../store/journalSlice';
import { Rolling } from '../../../components/shared/Rolling';
import { entriesByDate } from '../services/journalStats';
import { keptOn } from '../services/habitMonth';
import { setTrackerValue, openDailyNote } from '../services/journalActions';
import { addDays, buildDateMatcher, relativeNotePath, dayTitle } from '../services/journalDates';
import { TrackerMarks } from './TrackerMarks';
import { DailyPrompt } from './DailyPrompt';
import { useFeature } from '../../../core/useFeature';

import { ICON } from '../../../components/shared/iconSize';
interface DailyNoteBlockProps {
    /** Vault path of the note the block was rendered in. */
    sourcePath: string;
}

/**
 * The `zenith-daily` code block: the day's check-in, rendered inside the note
 * itself.
 *
 * The date comes from the note the block sits in, not from the clock, so
 * opening a note from last Tuesday and ticking a habit records it against last
 * Tuesday. The ‹ › buttons walk to the neighbouring days, creating those notes
 * on demand — which is what makes a journal browsable without leaving the
 * editor.
 */
export const DailyNoteBlock: FC<DailyNoteBlockProps> = ({ sourcePath }) => {
    const t = useTranslation();
    const on = useFeature('journal.dailyBlock');
    // Switched off, the block says so in one quiet line rather than going
    // blank: an empty space in the note would look like something broke.
    if (!on) return <div className="zenith-dblock__off">{t('journal.block.off')}</div>;
    return <DailyNoteBody sourcePath={sourcePath} />;
};

const DailyNoteBody: FC<DailyNoteBlockProps> = ({ sourcePath }) => {
    const t = useTranslation();
    const wordsOn = useFeature('journal.wordCount');
    const promptOn = useFeature('journal.dailyPrompt');
    const { app } = useApp();
    const entries = useZenithStore((s) => s.journalEntries);
    const settings = useZenithStore((s) => s.settings);

    const today = getTodayString();
    const locale = intlLocale(t.locale);
    const byDate = useMemo(() => entriesByDate(entries), [entries]);

    /**
     * Which day this note is. The parsed entry is the most reliable answer (it
     * already reconciled frontmatter against the filename); the pattern is the
     * fallback for a note the parser hasn't reached yet, and today's date is
     * the last resort for a block pasted somewhere that isn't a daily note at
     * all — where recording against today is the only sensible reading.
     */
    const date = useMemo(() => {
        const parsed = entries.find((e) => e.filePath === sourcePath);
        if (parsed) return parsed.date;

        const relative = relativeNotePath(sourcePath, settings.journalFolderPath);
        const matched = relative ? buildDateMatcher(settings.journalDateFormat)(relative) : null;
        return matched ?? today;
    }, [entries, sourcePath, settings.journalFolderPath, settings.journalDateFormat, today]);

    const entry = byDate.get(date);
    const trackers = usableTrackers(settings);
    const { kept, total } = keptOn(entry, trackers);

    const change = (tracker: JournalTracker, next: TrackerValue | null) =>
        void setTrackerValue(app, settings, date, tracker.id, next);

    const go = (target: string) => void openDailyNote(app, settings, target);

    return (
        <div className="zenith-dblock">
            <div className="zenith-dblock__head">
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-dblock__nav"
                    aria-label={t('journal.prevDay')}
                    title={t('journal.prevDay')}
                    onClick={() => go(addDays(date, -1))}
                >
                    <ChevronLeft size={ICON.md} />
                </button>

                <span className="zenith-dblock__date">{dayTitle(date, locale)}</span>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-dblock__nav"
                    aria-label={t('journal.nextDay')}
                    title={t('journal.nextDay')}
                    onClick={() => go(addDays(date, 1))}
                >
                    <ChevronRight size={ICON.md} />
                </button>
                {date !== today && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        onClick={() => go(today)}
                    >
                        {t('journal.today')}
                    </button>
                )}
                <span className="zenith-dblock__meta">
                    {entry && wordsOn && entry.words > 0 && (
                        <span>{t.plural('journal.words', entry.words)}</span>
                    )}
                    {total > 0 && (
                        <span>
                            <Rolling value={kept} /> {t('journal.marks.of', { total })}
                        </span>
                    )}
                </span>
            </div>

            {total > 0 ? (
                <TrackerMarks trackers={trackers} values={entry?.values ?? {}} onChange={change} />
            ) : (
                <p className="zenith-wempty">{t('journal.noTrackers')}</p>
            )}

            {promptOn && <DailyPrompt date={date} />}
        </div>
    );
};
