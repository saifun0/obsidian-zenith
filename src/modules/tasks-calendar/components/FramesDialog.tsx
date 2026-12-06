import React, { useMemo, useState, type FC } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { Modal } from '../../../components/shared/Modal';
import { TimeField } from '../../../components/ui/fields';
import { ICON } from '../../../components/shared/iconSize';
import { useZenithStore } from '../../../store';
import type { CalendarFrame } from '../../../store/settingsSlice';

const WORK_WEEK = [1, 2, 3, 4, 5];

/**
 * The week's frames, written as a list: a name, the days it is on, from and
 * to. Saved as a whole, so a half-written frame is never drawn mid-edit.
 */
export const FramesDialog: FC<{ onClose: () => void }> = ({ onClose }) => {
    const t = useTranslation();
    const saved = useZenithStore((s) => s.settings.calendarFrames);
    const weekStart = useZenithStore((s) => s.settings.journalWeekStart);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const [frames, setFrames] = useState<CalendarFrame[]>(() =>
        (saved ?? []).map((f) => ({ ...f, days: [...f.days] }))
    );

    // The days in the order the user's week runs, named in their language.
    const days = useMemo(() => {
        const fmt = new Intl.DateTimeFormat(intlLocale(t.locale), { weekday: 'short' });
        // 2023-01-01 was a Sunday: its week names the days 0–6.
        const name = (d: number) => fmt.format(new Date(2023, 0, 1 + d));
        const order = weekStart === 'sun' ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
        return order.map((d) => ({ d, name: name(d) }));
    }, [t.locale, weekStart]);

    const change = (id: string, patch: Partial<CalendarFrame>) =>
        setFrames((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));

    const add = () =>
        setFrames((list) => [
            ...list,
            {
                id: `f${Date.now().toString(36)}`,
                title: '',
                days: [...WORK_WEEK],
                start: '09:00',
                end: '11:00',
            },
        ]);

    const save = () => {
        updateSettings({
            calendarFrames: frames.filter((f) => f.title.trim() && f.days.length > 0),
        });
        onClose();
    };

    const footer = (
        <>
            <button type="button" className="zenith-btn zenith-btn--outline" onClick={onClose}>
                {t('common.cancel')}
            </button>
            <button type="button" className="zenith-btn zenith-btn--cta" onClick={save}>
                {t('common.save')}
            </button>
        </>
    );

    return (
        <Modal
            title={t('calendar.frames')}
            onClose={onClose}
            size="md"
            footer={footer}
            className="zenith-tcal-frames"
        >
            <p className="zenith-tcal-frames__lead">{t('calendar.frames.lead')}</p>
            <ul className="zenith-tcal-frames__list">
                {frames.map((frame) => (
                    <li key={frame.id} className="zenith-tcal-frames__row">
                        <input
                            type="text"
                            className="zenith-input zenith-input--sm zenith-tcal-frames__title"
                            value={frame.title}
                            placeholder={t('calendar.frames.placeholder')}
                            aria-label={t('calendar.frames.name')}
                            onChange={(e) => change(frame.id, { title: e.target.value })}
                        />
                        <span className="zenith-tcal-frames__days" role="group">
                            {days.map(({ d, name }) => {
                                const on = frame.days.includes(d);
                                return (
                                    <button
                                        key={d}
                                        type="button"
                                        className={`zenith-btn zenith-btn--word${on ? ' is-on' : ''}`}
                                        aria-pressed={on}
                                        onClick={() =>
                                            change(frame.id, {
                                                days: on
                                                    ? frame.days.filter((x) => x !== d)
                                                    : [...frame.days, d],
                                            })
                                        }
                                    >
                                        {name}
                                    </button>
                                );
                            })}
                        </span>
                        <span className="zenith-tcal-frames__time">
                            <TimeField
                                size="sm"
                                value={frame.start}
                                step={15}
                                aria-label={t('calendar.frames.from')}
                                onChange={(start) => change(frame.id, { start })}
                            />
                            –
                            <TimeField
                                size="sm"
                                value={frame.end}
                                step={15}
                                aria-label={t('calendar.frames.to')}
                                onChange={(end) => change(frame.id, { end })}
                            />
                        </span>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                            aria-label={t('calendar.frames.remove')}
                            title={t('calendar.frames.remove')}
                            onClick={() =>
                                setFrames((list) => list.filter((f) => f.id !== frame.id))
                            }
                        >
                            <Trash2 size={ICON.sm} />
                        </button>
                    </li>
                ))}
            </ul>
            <button type="button" className="zenith-btn zenith-btn--ghost" onClick={add}>
                <Plus size={ICON.sm} />
                {t('calendar.frames.add')}
            </button>
        </Modal>
    );
};
