import React, { type FC } from 'react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { SCALE_MAX, coerceTrackerValue, type JournalTracker } from '../../../core/journalConfig';
import { isoToDate } from '../services/journalDates';
import type { YearAgo } from '../services/yearAgo';

/** The same day a year ago, in what was written then and how it felt. */
export const YearAgoCard: FC<{
    ago: YearAgo;
    /** The first scale, normally the mood. */
    scale?: JournalTracker;
    onOpen: (date: string) => void;
}> = ({ ago, scale, onOpen }) => {
    const t = useTranslation();
    const { entry, years, prose } = ago;
    const date = new Intl.DateTimeFormat(intlLocale(t.locale), {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    })
        .format(isoToDate(entry.date))
        // "24 сентября 2025 г." — the year needs no telling that it is one.
        .replace(/\s*г\.$/, '');
    const score = scale && coerceTrackerValue(scale.kind, entry.values[scale.id]);

    return (
        <section className="zenith-jago">
            <header>
                <h3 className="zenith-jday__section-title">
                    {years === 1 ? t('journal.ago') : t.plural('journal.agoYears', years)}
                </h3>
                <span>{date}</span>
            </header>
            <p title={t('journal.openNote')} onClick={() => onOpen(entry.date)}>
                {prose}
            </p>
            {scale && typeof score === 'number' && (
                <div className="zenith-jago__mood" style={{ color: scale.color }}>
                    {Array.from({ length: SCALE_MAX }, (_, i) => (
                        <i key={i} className={i < score ? 'is-on' : ''} />
                    ))}
                    <span>{scale.label.toLocaleLowerCase(intlLocale(t.locale))}</span>
                </div>
            )}
        </section>
    );
};
