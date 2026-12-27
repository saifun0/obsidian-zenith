import React, { useState, type FC } from 'react';
import {
    Bell,
    Check,
    CircleCheck,
    MoonStar,
    MoreHorizontal,
    NotebookPen,
    type LucideIcon,
} from 'lucide-react';
import { useZenithStore } from '../../store';
import { intlLocale, useTranslation, type Translator } from '../i18n';
import { useNow } from '../useNow';
import type { NotificationCenter } from './NotificationCenter';
import { removeRecord, type NotificationRecord, type SnoozeChoice } from './notificationState';
import { useWaiting } from './useWaiting';
import { commaList } from '../commaList';
import { ICON } from '../../components/shared/iconSize';
import { PageEmpty } from '../../components/shared/PageEmpty';

const SNOOZES: SnoozeChoice[] = ['10m', '1h', 'tomorrow'];

/**
 * Prayer reminders are stored as readable snapshots, so older records keep
 * the language that was active when they were created. Their stable event key
 * lets the list render the same reminder in the currently selected language.
 * User-authored task notifications are deliberately left untouched.
 */
function displayTitle(record: NotificationRecord, t: Translator): string {
    if (record.source !== 'prayer') return record.title;
    const key = record.key.match(/^prayer:\d{4}-\d{2}-\d{2}:(fajr|dhuhr|asr|maghrib|isha)$/);
    const clock = record.title.match(/[—–]\s*(\d{1,2}:\d{2}\s*(?:AM|PM))$/i);
    if (!key || !clock) return record.title;

    const prayer = t(`prayer.${key[1]}`);
    const timeParts = clock[1].match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!timeParts) return record.title;
    let hours = Number(timeParts[1]) % 12;
    if (timeParts[3].toUpperCase() === 'PM') hours += 12;
    const date = new Date(2000, 0, 1, hours, Number(timeParts[2]));
    const time = date.toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' });
    const soon = record.title.match(/\bin\s+(\d+)\s+min(?:ute)?s?\b/i);

    if (record.missed) return t('prayer.notice.at', { prayer, time });
    if (soon) return t('prayer.notice.soon', { prayer, time, count: Number(soon[1]) });
    return t('prayer.notice.now', { prayer, time });
}

/**
 * When it was, less what the words say already: a task's own line names its
 * hour, and "due at 16:00, 16:00" is the same thing twice.
 */
function when(record: NotificationRecord, now: number, t: Translator): string {
    const locale = intlLocale(t.locale);
    const date = new Date(record.at);
    const today = date.toDateString() === new Date(now).toDateString();
    const told = /\d{1,2}[:.]\d{2}/.test(`${record.title} ${record.body ?? ''}`);
    return commaList(t, [
        !today && date.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
        !told && date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
    ]);
}

/** What a source is drawn as where there is nothing to tick. */
const MARKS: Record<string, LucideIcon> = {
    prayer: MoonStar,
    tasks: CircleCheck,
    rituals: NotebookPen,
};

/**
 * What still waits for something, newest first.
 *
 * One list with no days over it: what is over leaves by itself, so there is
 * seldom more here than fits a glance. A row is the state on the left — a ring
 * to tick where it can be ticked from here — the words, which open what they
 * are about, and one mark on the right with the rest of what can be done.
 */
export const NotificationList: FC<{ center: NotificationCenter }> = ({ center }) => {
    const t = useTranslation();
    const update = useZenithStore((s) => s.updateNotifications);
    const now = useNow(60_000).getTime();
    const waiting = useWaiting(center, now);

    const from = useZenithStore((s) => s.settings.notifyQuietFrom);
    const to = useZenithStore((s) => s.settings.notifyQuietTo);
    /** The one whose choices stand open under it. */
    const [asking, setAsking] = useState<string | null>(null);

    const clear = () => update((s) => waiting.reduce((state, r) => removeRecord(state, r.id), s));

    const row = (record: NotificationRecord) => {
        const source = `notify.from.${record.source}`;
        const title = displayTitle(record, t);
        const about = commaList(t, [
            t.has(source) && t(source),
            record.body,
            when(record, now, t),
            record.missed && t('notify.missed'),
        ]);
        const words = (
            <>
                <span className="zenith-notify__title">{title}</span>
                <span className="zenith-notify__meta">{about}</span>
            </>
        );
        const Mark = MARKS[record.source] ?? Bell;
        const open = asking === record.id;
        return (
            <li
                key={record.id}
                className={`zenith-notify__item${record.readAt ? '' : ' is-unread'}`}
            >
                {center.canComplete(record) ? (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--icon zenith-btn--sm zenith-notify__tick"
                        aria-label={`${t('notify.complete')}: ${title}`}
                        title={t('notify.complete')}
                        onClick={() => void center.complete(record)}
                    >
                        <Check size={ICON.sm} />
                    </button>
                ) : (
                    <span className="zenith-notify__mark" aria-hidden="true">
                        <Mark size={ICON.md} />
                    </span>
                )}
                {record.open ? (
                    <button
                        type="button"
                        className="zenith-notify__text"
                        onClick={() => void center.open(record)}
                    >
                        {words}
                    </button>
                ) : (
                    <div className="zenith-notify__text">{words}</div>
                )}
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm"
                    aria-label={t('notify.more')}
                    aria-expanded={open}
                    title={t('notify.more')}
                    onClick={() => setAsking(open ? null : record.id)}
                >
                    <MoreHorizontal size={ICON.md} />
                </button>
                {open && (
                    <div className="zenith-notify__choices">
                        <span>{t('notify.snooze')}</span>
                        {SNOOZES.map((choice) => (
                            <button
                                key={choice}
                                type="button"
                                className="zenith-chip is-sm"
                                onClick={() => {
                                    setAsking(null);
                                    center.snooze(record, choice);
                                }}
                            >
                                {t(`notify.snooze.${choice}`)}
                            </button>
                        ))}
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--word"
                            onClick={() => center.dismiss(record)}
                        >
                            {t('notify.dismiss')}
                        </button>
                    </div>
                )}
            </li>
        );
    };

    const quiet = from >= 0 && from !== to;
    const hour = (h: number) => `${h}:00`;

    return (
        <div className="zenith-notify">
            {waiting.length === 0 ? (
                <PageEmpty lead={t('notify.empty')} />
            ) : (
                <ul className="zenith-notify__list">{waiting.map(row)}</ul>
            )}
            {(quiet || waiting.length > 1) && (
                <footer className="zenith-window__foot">
                    <span>
                        {quiet && t('notify.quietHours', { from: hour(from), to: hour(to) })}
                    </span>
                    {waiting.length > 1 && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost"
                            onClick={clear}
                        >
                            {t('notify.clear')}
                        </button>
                    )}
                </footer>
            )}
        </div>
    );
};
