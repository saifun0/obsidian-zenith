import React, { useMemo, useState, type FC } from 'react';
import { Check, Clock, X, type LucideIcon } from 'lucide-react';
import { useZenithStore } from '../../store';
import { intlLocale, useTranslation, type Translator } from '../i18n';
import { useNow } from '../useNow';
import type { NotificationCenter } from './NotificationCenter';
import {
    clearRead,
    markAllRead,
    splitByDay,
    visibleRecords,
    type NotificationRecord,
    type SnoozeChoice,
} from './notificationState';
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

function when(record: NotificationRecord, today: boolean, t: Translator): string {
    const locale = intlLocale(t.locale);
    const date = new Date(record.at);
    const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    if (today) return time;
    return `${date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}, ${time}`;
}

/**
 * The center's list: today, then earlier.
 *
 * A row opens what it is about. Its buttons are always there rather than
 * revealed on hover, because this is read on a phone as often as anywhere, and
 * a phone has no hover; "later" asks how much later right under the row.
 */
export const NotificationList: FC<{ center: NotificationCenter }> = ({ center }) => {
    const t = useTranslation();
    const state = useZenithStore((s) => s.notifications);
    const update = useZenithStore((s) => s.updateNotifications);
    const now = useNow(60_000).getTime();

    const { today, earlier } = useMemo(
        () => splitByDay(visibleRecords(state, now), now),
        [state, now]
    );

    const settings = useZenithStore((s) => s.settings);
    /** The one whose "remind me in…" stands open under it. */
    const [asking, setAsking] = useState<string | null>(null);

    // Seen by being on screen, so "Clear" takes everything the list shows.
    const clear = () => update((s) => clearRead(markAllRead(s, Date.now()), Date.now()));

    const row = (record: NotificationRecord, isToday: boolean) => {
        const source = `notify.from.${record.source}`;
        const about = commaList(t, [
            t.has(source) && t(source),
            record.body,
            when(record, isToday, t),
            record.missed && t('notify.missed'),
        ]);
        const words = (
            <>
                <span className="zenith-notify__title">{displayTitle(record, t)}</span>
                <span className="zenith-notify__meta">{about}</span>
            </>
        );
        const act = (key: string, Icon: LucideIcon, run: () => void, on = false) => (
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                aria-label={t(key)}
                aria-expanded={key === 'notify.snooze' ? on : undefined}
                title={t(key)}
                onClick={run}
            >
                <Icon size={ICON.md} />
            </button>
        );
        return (
            <li
                key={record.id}
                className={`zenith-notify__item ${record.readAt ? '' : 'is-unread'}`}
                data-row={record.id}
            >
                {record.open ? (
                    <button
                        type="button"
                        className="zenith-notify__text is-link"
                        title={t('notify.open')}
                        onClick={() => void center.open(record)}
                    >
                        {words}
                    </button>
                ) : (
                    <div className="zenith-notify__text">{words}</div>
                )}
                <div className="zenith-notify__actions">
                    {act(
                        'notify.snooze',
                        Clock,
                        () => setAsking((id) => (id === record.id ? null : record.id)),
                        asking === record.id
                    )}
                    {center.canComplete(record) &&
                        act('notify.complete', Check, () => void center.complete(record))}
                    {act('notify.dismiss', X, () => center.dismiss(record))}
                </div>
                {asking === record.id && (
                    <div className="zenith-notify__snooze">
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
                    </div>
                )}
            </li>
        );
    };

    const { notifyQuietFrom: from, notifyQuietTo: to } = settings;
    const quiet = from >= 0 && from !== to;
    const empty = today.length === 0 && earlier.length === 0;
    const hour = (h: number) => `${h}:00`;

    return (
        <div className="zenith-notify">
            {empty && <PageEmpty lead={t('notify.empty')} />}
            {today.length > 0 && (
                <section>
                    <h3 className="zenith-notify__day">{t('notify.today')}</h3>
                    <ul className="zenith-notify__list">{today.map((r) => row(r, true))}</ul>
                </section>
            )}
            {earlier.length > 0 && (
                <section>
                    <h3 className="zenith-notify__day">{t('notify.earlier')}</h3>
                    <ul className="zenith-notify__list">{earlier.map((r) => row(r, false))}</ul>
                </section>
            )}
            {(quiet || !empty) && (
                <footer className="zenith-window__foot">
                    <span>
                        {quiet && t('notify.quietHours', { from: hour(from), to: hour(to) })}
                    </span>
                    {!empty && (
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
