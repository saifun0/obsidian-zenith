import React, { useMemo, type FC } from 'react';
import { Menu } from 'obsidian';
import { Check, Clock, ExternalLink, X } from 'lucide-react';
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
import { showMenuAt } from '../menuAt';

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
 * Every action is a visible button rather than something revealed on hover,
 * because this opens on a phone as often as anywhere, and a phone has no
 * hover. Snoozing asks how long through Obsidian's own menu for the same
 * reason — it is the one popup that already works under a thumb.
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

    const snooze = (record: NotificationRecord, e: React.MouseEvent) => {
        const menu = new Menu();
        for (const choice of SNOOZES) {
            menu.addItem((item) =>
                item
                    .setTitle(t(`notify.snooze.${choice}`))
                    .onClick(() => center.snooze(record, choice))
            );
        }
        showMenuAt(menu, e);
    };

    const row = (record: NotificationRecord, isToday: boolean) => (
        <li
            key={record.id}
            className={`zenith-notify__item ${record.readAt ? '' : 'is-unread'} ${
                record.missed ? 'is-missed' : ''
            }`}
        >
            <div className="zenith-notify__text">
                <span className="zenith-notify__title">{displayTitle(record, t)}</span>
                {record.body && <span className="zenith-notify__body">{record.body}</span>}
                <span className="zenith-notify__meta">
                    {when(record, isToday, t)}
                    {record.missed && (
                        <span className="zenith-notify__missed">{t('notify.missed')}</span>
                    )}
                </span>
            </div>
            <div className="zenith-notify__actions">
                {record.open && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-notify__action"
                        aria-label={t('notify.open')}
                        title={t('notify.open')}
                        onClick={() => void center.open(record)}
                    >
                        <ExternalLink size={ICON.sm} />
                    </button>
                )}
                {center.canComplete(record) && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-notify__action"
                        aria-label={t('notify.complete')}
                        title={t('notify.complete')}
                        onClick={() => void center.complete(record)}
                    >
                        <Check size={ICON.sm} />
                    </button>
                )}
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-notify__action"
                    aria-label={t('notify.snooze')}
                    title={t('notify.snooze')}
                    onClick={(e) => snooze(record, e)}
                >
                    <Clock size={ICON.sm} />
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-notify__action"
                    aria-label={t('notify.dismiss')}
                    title={t('notify.dismiss')}
                    onClick={() => center.dismiss(record)}
                >
                    <X size={ICON.sm} />
                </button>
            </div>
        </li>
    );

    if (today.length === 0 && earlier.length === 0) {
        return <PageEmpty lead={t('notify.empty')} />;
    }

    return (
        <div className="zenith-notify">
            <div className="zenith-notify__bar">
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                    onClick={() => update((s) => markAllRead(s, Date.now()))}
                >
                    {t('notify.markAllRead')}
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                    onClick={() => update((s) => clearRead(s, Date.now()))}
                >
                    {t('notify.clearRead')}
                </button>
            </div>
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
        </div>
    );
};
