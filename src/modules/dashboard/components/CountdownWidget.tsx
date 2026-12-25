import React, { useMemo, useState, type FC } from 'react';
import { Plus, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation, type Translator } from '../../../core/i18n';
import { useNow } from '../../../core/useNow';
import { toLocalIsoDate } from '../../../core/dateUtils';
import { isoToDate } from '../../../core/calendarDates';
import { useZenithStore } from '../../../store';
import { DateField } from '../../../components/ui/fields';
import { Dashes } from '../../../components/shared/Dashes';
import { useWidgetConfig } from '../widgetConfig';
import { WidgetEmpty } from './WidgetEmpty';
import type { DashboardWidgetProps, WidgetSettingsProps } from '../widgets';
import {
    daysUntil,
    hijriCountdowns,
    ownCountdowns,
    projectCountdowns,
    taskCountdowns,
    upcoming,
    type Countdown,
    type OwnEvent,
} from '../services/countdowns';

import { ICON } from '../../../components/shared/iconSize';
interface CountdownConfig extends Record<string, unknown> {
    tasks: boolean;
    /** The tag that puts a dated task on this card. */
    tag: string;
    projects: boolean;
    /** Unset until chosen: then on exactly when the prayer module is. */
    hijri: boolean | null;
    events: OwnEvent[];
}

export const DEFAULT_COUNTDOWN_TAG = 'countdown';

function normalizeCountdownConfig(raw: Record<string, unknown> | undefined): CountdownConfig {
    const events = Array.isArray(raw?.events)
        ? (raw.events as unknown[]).flatMap((e): OwnEvent[] => {
              if (!e || typeof e !== 'object') return [];
              const { title, date, yearly } = e as Record<string, unknown>;
              if (typeof title !== 'string' || typeof date !== 'string') return [];
              return [{ title, date, yearly: yearly === true }];
          })
        : [];
    return {
        tasks: raw?.tasks !== false,
        tag: typeof raw?.tag === 'string' ? raw.tag : DEFAULT_COUNTDOWN_TAG,
        projects: raw?.projects !== false,
        hijri: typeof raw?.hijri === 'boolean' ? raw.hijri : null,
        events,
    };
}

/** Dates under the first one before the card says how many more there are. */
const ROWS = 5;

/** The days the row of dashes counts down: four weeks, a dash a day. */
const DASHED_DAYS = 28;

function title(c: Countdown, t: Translator): string {
    return c.hijri ? t(`countdown.hijri.${c.hijri}`) : c.title;
}

function inDays(days: number, t: Translator): string {
    if (days === 0) return t('countdown.today');
    if (days === 1) return t('countdown.tomorrow');
    return t.plural('countdown.days', days);
}

/**
 * Days until what is coming: dates the user typed in the card's settings,
 * tasks tagged for it, projects' target dates and — for whoever keeps the
 * prayer module — Ramadan and the two Eids.
 *
 * The soonest is the card's figure, because it is the one being waited for,
 * and its last four weeks go by as dashes. The rest are lines under it.
 * Anything that comes from a note opens it.
 */
export const CountdownWidget: FC<DashboardWidgetProps> = ({
    instanceId = 'dashboard.countdowns',
}) => {
    const t = useTranslation();
    const { app } = useApp();
    const [config] = useWidgetConfig(instanceId, normalizeCountdownConfig);
    const tasks = useZenithStore((s) => s.tasks);
    const projects = useZenithStore((s) => s.projects);
    const offset = useZenithStore((s) => s.settings.prayerHijriOffset);
    const prayerOn = useZenithStore((s) => s.settings.activeModuleIds.includes('prayer'));
    const today = toLocalIsoDate(useNow(60 * 60_000));
    const hijriOn = config.hijri ?? prayerOn;
    const [allShown, setAllShown] = useState(false);

    // The Hijri walk converts up to a year of days; once a day is plenty.
    const hijri = useMemo(
        () => (hijriOn ? hijriCountdowns(today, offset) : []),
        [hijriOn, today, offset]
    );
    const all = upcoming(
        [
            ownCountdowns(config.events, today),
            hijri,
            config.projects ? projectCountdowns(projects, today) : [],
            config.tasks ? taskCountdowns(tasks, config.tag, today) : [],
        ],
        Number.MAX_SAFE_INTEGER
    );

    if (all.length === 0) {
        return <WidgetEmpty settings>{t('countdown.empty')}</WidgetEmpty>;
    }

    const [lead, ...rest] = all;
    const rows = allShown || rest.length <= ROWS + 1 ? rest : rest.slice(0, ROWS);
    const more = rest.length - rows.length;
    const dateOf = (c: Countdown) =>
        isoToDate(c.date)
            .toLocaleDateString(intlLocale(t.locale), { day: 'numeric', month: 'short' })
            .replace(/\.$/, '');
    const open = (c: Countdown) => void app.workspace.openLinkText(c.path ?? '', '', false);

    const leadDays = daysUntil(lead.date, today);
    const leadBody = (
        <>
            {leadDays > 1 ? (
                <>
                    <b>{leadDays}</b>
                    <span>
                        {t.plural('countdown.unit', leadDays)} · {title(lead, t)}
                    </span>
                </>
            ) : (
                <>
                    <b className="is-word">{inDays(leadDays, t)}</b>
                    <span>{title(lead, t)}</span>
                </>
            )}
        </>
    );

    return (
        <>
            {lead.path ? (
                <button
                    type="button"
                    className="zenith-wfact zenith-countdowns__lead"
                    onClick={() => open(lead)}
                >
                    {leadBody}
                </button>
            ) : (
                <div className="zenith-wfact zenith-countdowns__lead">{leadBody}</div>
            )}
            {leadDays <= DASHED_DAYS && (
                <Dashes done={DASHED_DAYS - leadDays} total={DASHED_DAYS} />
            )}

            {rows.length > 0 && (
                <ul className="zenith-wlist zenith-countdowns__rest">
                    {rows.map((c) => {
                        const body = (
                            <>
                                <span className="zenith-wline__name">{title(c, t)}</span>
                                <span className="zenith-wline__ink">{dateOf(c)}</span>
                                <span className="zenith-countdowns__days">
                                    {inDays(daysUntil(c.date, today), t)}
                                </span>
                            </>
                        );
                        return (
                            <li key={c.key}>
                                {c.path ? (
                                    <button
                                        type="button"
                                        className="zenith-wline"
                                        onClick={() => open(c)}
                                    >
                                        {body}
                                    </button>
                                ) : (
                                    <div className="zenith-wline">{body}</div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
            {more > 0 && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-wmore"
                    onClick={() => setAllShown(true)}
                >
                    {t('tasks.lines.more', { count: more })}
                </button>
            )}
        </>
    );
};

/** A text field in the settings must not start a drag. */
const stop = (e: React.PointerEvent) => e.stopPropagation();

export const CountdownSettings: FC<WidgetSettingsProps> = ({ instanceId }) => {
    const t = useTranslation();
    const [config, setConfig] = useWidgetConfig(instanceId, normalizeCountdownConfig);
    const prayerOn = useZenithStore((s) => s.settings.activeModuleIds.includes('prayer'));
    const hijriOn = config.hijri ?? prayerOn;

    const sources: Array<{ key: 'tasks' | 'projects' | 'hijri'; on: boolean }> = [
        { key: 'tasks', on: config.tasks },
        { key: 'projects', on: config.projects },
        { key: 'hijri', on: hijriOn },
    ];

    const setEvent = (i: number, patch: Partial<OwnEvent>) =>
        setConfig({ events: config.events.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

    return (
        <>
            <div className="zenith-widget-settings__row">
                <span className="zenith-widget-settings__label">{t('countdown.sources')}</span>
                <span className="zenith-widget-settings__presets">
                    {sources.map(({ key, on }) => (
                        <button
                            key={key}
                            className={on ? 'is-active' : ''}
                            aria-pressed={on}
                            onClick={() => setConfig({ [key]: !on })}
                        >
                            {t(`countdown.source.${key}`)}
                        </button>
                    ))}
                </span>
            </div>

            {config.tasks && (
                <div className="zenith-widget-settings__row">
                    <span className="zenith-widget-settings__label">{t('countdown.tag')}</span>
                    <input
                        type="text"
                        className="zenith-input zenith-input--sm is-mono zenith-countdowns__tag"
                        value={config.tag}
                        placeholder={DEFAULT_COUNTDOWN_TAG}
                        spellCheck={false}
                        onChange={(e) => setConfig({ tag: e.target.value })}
                        onPointerDown={stop}
                    />
                </div>
            )}

            <div className="zenith-countdowns__events">
                {config.events.map((event, i) => (
                    <div key={i} className="zenith-countdowns__event">
                        <input
                            type="text"
                            className="zenith-input zenith-input--sm"
                            value={event.title}
                            placeholder={t('countdown.event.title')}
                            onChange={(e) => setEvent(i, { title: e.target.value })}
                            onPointerDown={stop}
                        />
                        <span onPointerDown={stop}>
                            <DateField
                                size="sm"
                                clearable={false}
                                value={event.date}
                                onChange={(date) => setEvent(i, { date })}
                            />
                        </span>
                        <button
                            type="button"
                            className={`zenith-countdowns__yearly${event.yearly ? ' is-active' : ''}`}
                            aria-pressed={!!event.yearly}
                            onClick={() => setEvent(i, { yearly: !event.yearly })}
                        >
                            {t('countdown.event.yearly')}
                        </button>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--md zenith-countdowns__remove"
                            aria-label={t('countdown.event.remove')}
                            title={t('countdown.event.remove')}
                            onClick={() =>
                                setConfig({ events: config.events.filter((_, j) => j !== i) })
                            }
                        >
                            <X size={ICON.xs} />
                        </button>
                    </div>
                ))}
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--md zenith-countdowns__add"
                    onClick={() =>
                        setConfig({
                            events: [
                                ...config.events,
                                { title: '', date: toLocalIsoDate(new Date()) },
                            ],
                        })
                    }
                >
                    <Plus size={ICON.xs} />
                    {t('countdown.event.add')}
                </button>
            </div>
        </>
    );
};
