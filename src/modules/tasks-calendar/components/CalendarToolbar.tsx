import React, { type FC } from 'react';
import {
    CalendarCheck,
    CalendarClock,
    CalendarHeart,
    ChevronLeft,
    ChevronRight,
    Search,
    Settings2,
} from 'lucide-react';
import type { Translator } from '../../../core/i18n';
import { ENTRY_KINDS, type CalendarCounts, type EntryKind } from '../services/calendarTasks';
import { KindIcon, kindKey } from './kindUi';
import { PageHead, PageHeadButton, Popover, usePopover } from '../../../components/shared';

import { ICON } from '../../../components/shared/iconSize';
export type CalendarViewMode = 'year' | 'month' | 'week' | 'day' | 'list';

interface ToolbarProps {
    t: Translator;
    /** The week by the hour, rather than as a diary's spread. */
    weekHours?: boolean;
    /** Open the week's frames, to write them; absent where there is no hour grid. */
    onFrames?: () => void;
    /** Today's open tasks whose hour went by, and the rebuilding of the rest of the day. */
    missed?: number;
    onReplan?: () => void;
    /** The lens is open, or narrowing. */
    lensOn?: boolean;
    onLens?: () => void;
    onWeekHours?: () => void;
    mode: CalendarViewMode;
    title: string;
    /** The title is naming the day, week or month we are living in. */
    atCurrent: boolean;
    counts: CalendarCounts;
    /** Overdue tasks, wherever they were due — a word that leads to them. */
    overdue: number;
    onOverdue?: () => void;
    hideDone: boolean;
    spanDays: boolean;
    showDailyNotes: boolean;
    allHours: boolean;
    /** The views on offer; the words are hidden when there is only one. */
    modes: readonly CalendarViewMode[];
    /** Which of the option switches exist at all — the rest are features that are off. */
    toggles: Record<CalendarToggle, boolean>;
    /** Kind the statistics popover is focusing; everything else dims. */
    focus: EntryKind | null;
    onMode: (mode: CalendarViewMode) => void;
    onStep: (delta: number) => void;
    onToday: () => void;
    onToggle: (key: CalendarToggle) => void;
    onFocus: (kind: EntryKind | null) => void;
}

/** The toolbar's own switches — view state, not plugin settings. */
export type CalendarToggle = 'hideDone' | 'spanDays' | 'showDailyNotes' | 'allHours';

// Widest range first, narrowest last: the words are a zoom.
const MODES: Array<{ id: CalendarViewMode; key: string }> = [
    { id: 'year', key: 'calendar.view.year' },
    { id: 'month', key: 'calendar.view.month' },
    { id: 'week', key: 'calendar.view.week' },
    { id: 'day', key: 'calendar.view.day' },
    { id: 'list', key: 'calendar.view.list' },
];

/**
 * The calendar's head, as every page's: what it is of in the planner's hand
 * with its arrows beside it, one line of words under it, a few marks at the
 * far end.
 *
 * The line under the title is where the views are chosen — as words, the
 * chosen one underlined, as the Tasks page chooses its lists — and what the
 * range holds: how much is open, how much is done, and the overdue, which
 * lead to today's sheet where they can be brought forward. The four views
 * were four icons in a box once, and a clock face and three columns asked
 * the reader to guess which was the day.
 */
export const CalendarToolbar: FC<ToolbarProps> = ({
    t,
    mode,
    title,
    atCurrent,
    counts,
    overdue,
    onOverdue,
    hideDone,
    spanDays,
    showDailyNotes,
    allHours,
    modes,
    toggles,
    focus,
    onMode,
    onStep,
    onToday,
    onToggle,
    onFocus,
    weekHours,
    onWeekHours,
    lensOn,
    onLens,
    onFrames,
    missed = 0,
    onReplan,
}) => {
    const stats = usePopover();
    const opts = usePopover();

    // Nothing to do at all reads differently from "all done" — one is an empty
    // month, the other is a finished one, and the icon says which.
    const StatusIcon =
        counts.remaining > 0
            ? CalendarClock
            : counts.percentDone === 100 && counts.byKind.done > 0
              ? CalendarCheck
              : CalendarHeart;

    type Option = { key: CalendarToggle; on: boolean; label: string; shown?: boolean };
    const options: Option[] = (
        [
            { key: 'hideDone', on: hideDone, label: t('calendar.option.hideDone') },
            { key: 'spanDays', on: spanDays, label: t('calendar.option.spanDays') },
            { key: 'showDailyNotes', on: showDailyNotes, label: t('calendar.option.dailyNotes') },
            {
                key: 'allHours',
                on: allHours,
                label: t('calendar.option.allHours'),
                // Only the two views with an hour grid have any night to show.
                shown: mode === 'week' || mode === 'day',
            },
        ] as Option[]
    ).filter((o) => toggles[o.key] && o.shown !== false);

    const words =
        modes.length > 1 ? (
            <nav className="zenith-tcal__modes" aria-label={t('calendar.viewMode')}>
                {MODES.filter(({ id }) => modes.includes(id)).map(({ id, key }) => (
                    <button
                        key={id}
                        type="button"
                        className={`zenith-btn zenith-btn--word ${mode === id ? 'is-on' : ''}`}
                        aria-pressed={mode === id}
                        onClick={() => onMode(id)}
                    >
                        {t(key)}
                    </button>
                ))}
                {mode === 'week' && onWeekHours && (
                    // The week's two faces, said in the word after it: on
                    // when the hours are drawn.
                    <button
                        type="button"
                        className={`zenith-btn zenith-btn--word zenith-tcal__hours-word ${
                            weekHours ? 'is-on' : ''
                        }`}
                        aria-pressed={!!weekHours}
                        onClick={onWeekHours}
                        title={t('calendar.weekHours.desc')}
                    >
                        {t('calendar.weekHours')}
                    </button>
                )}
            </nav>
        ) : null;

    const total = counts.remaining + counts.byKind.done;

    return (
        <PageHead
            title={title}
            beside={
                <>
                    <PageHeadButton
                        icon={ChevronLeft}
                        label={t('calendar.prev')}
                        onClick={() => onStep(-1)}
                    />
                    <PageHeadButton
                        icon={ChevronRight}
                        label={t('calendar.next')}
                        onClick={() => onStep(1)}
                    />
                </>
            }
            tally={[
                words,
                total > 0 && t.plural('calendar.tally.open', counts.remaining),
                counts.byKind.done > 0 && t('calendar.stats', { percent: counts.percentDone }),
                overdue > 0 &&
                    (onOverdue ? (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--word zenith-tcal__overdue-word"
                            onClick={onOverdue}
                        >
                            {t('calendar.widget.overdue', { count: overdue })}
                        </button>
                    ) : (
                        <span className="zenith-tcal__overdue-word">
                            {t('calendar.widget.overdue', { count: overdue })}
                        </span>
                    )),
                missed > 0 && onReplan && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word zenith-tcal__replan-word"
                        title={t('calendar.replan.desc')}
                        onClick={onReplan}
                    >
                        {t.plural('calendar.replan', missed)}
                    </button>
                ),
            ]}
            tools={[
                ...(onLens
                    ? [
                          {
                              id: 'lens',
                              icon: Search,
                              glyph: 'search',
                              label: t('calendar.lens'),
                              hint: `${t('calendar.lens')} (/)`,
                              pressed: !!lensOn,
                              onClick: onLens,
                          },
                      ]
                    : []),
                {
                    id: 'today',
                    icon: CalendarCheck,
                    glyph: 'calendar-check',
                    label: t('calendar.today'),
                    pressed: atCurrent,
                    onClick: onToday,
                },
            ]}
            // What the two popovers below hold, for the "…" menu.
            menu={[
                {
                    id: 'options',
                    label: t('calendar.options'),
                    actions: [
                        ...options.map((o) => ({
                            id: o.key,
                            title: o.label,
                            checked: o.on,
                            run: () => onToggle(o.key),
                        })),
                        ...(onFrames
                            ? [{ id: 'frames', title: `${t('calendar.frames')}…`, run: onFrames }]
                            : []),
                    ],
                },
                {
                    id: 'focus',
                    label: t('calendar.stats', { percent: counts.percentDone }),
                    actions: ENTRY_KINDS.filter((kind) => counts.byKind[kind] > 0).map((kind) => ({
                        id: kind,
                        title: `${t(kindKey(kind))}, ${counts.byKind[kind]}`,
                        checked: focus === kind,
                        run: () => onFocus(focus === kind ? null : kind),
                    })),
                },
            ]}
        >
            <button
                {...stats.anchorProps}
                type="button"
                className={`zenith-phead__btn ${stats.open || focus ? 'is-on' : ''}`}
                onClick={stats.toggle}
                aria-label={t('calendar.stats', { percent: counts.percentDone })}
                title={t('calendar.stats', { percent: counts.percentDone })}
            >
                <StatusIcon size={ICON.md} />
            </button>
            <Popover
                anchor={stats.anchor}
                open={stats.open}
                onClose={stats.close}
                width={210}
                height={(ENTRY_KINDS.length + 2) * 38}
                align="end"
                label={t('calendar.stats', { percent: counts.percentDone })}
                className="zenith-tcal__pop--stats"
            >
                <div className="zenith-pop__title">
                    {t('calendar.stats', { percent: counts.percentDone })}
                </div>
                {ENTRY_KINDS.map((kind) => {
                    const n = counts.byKind[kind];
                    if (n === 0) return null;
                    return (
                        <button
                            key={kind}
                            type="button"
                            className={`zenith-pop__item is-${kind} ${focus === kind ? 'is-on' : ''}`}
                            onClick={() => onFocus(focus === kind ? null : kind)}
                            aria-pressed={focus === kind}
                        >
                            <KindIcon kind={kind} size={ICON.sm} />
                            <span className="zenith-tcal__pop-label">{t(kindKey(kind))}</span>
                            <span className="zenith-tcal__pop-count">{n}</span>
                        </button>
                    );
                })}
                {focus && (
                    <button
                        type="button"
                        className="zenith-pop__item zenith-tcal__pop-clear"
                        onClick={() => onFocus(null)}
                    >
                        {t('calendar.clearFocus')}
                    </button>
                )}
            </Popover>

            {(options.length > 0 || onFrames) && (
                <>
                    <button
                        {...opts.anchorProps}
                        type="button"
                        className={`zenith-phead__btn ${opts.open ? 'is-on' : ''}`}
                        onClick={opts.toggle}
                        aria-label={t('calendar.options')}
                        title={t('calendar.options')}
                    >
                        <Settings2 size={ICON.md} />
                    </button>
                    <Popover
                        anchor={opts.anchor}
                        open={opts.open}
                        onClose={opts.close}
                        width={260}
                        height={(options.length + (onFrames ? 1 : 0)) * 44 + 8}
                        align="end"
                        label={t('calendar.options')}
                    >
                        {options.map((o) => (
                            <button
                                key={o.key}
                                type="button"
                                className={`zenith-pop__item ${o.on ? 'is-on' : ''}`}
                                onClick={() => onToggle(o.key)}
                                role="menuitemcheckbox"
                                aria-checked={o.on}
                            >
                                <span className="zenith-tcal__pop-check">{o.on ? '✓' : ''}</span>
                                <span className="zenith-tcal__pop-label">{o.label}</span>
                            </button>
                        ))}
                        {onFrames && (
                            <button
                                type="button"
                                className="zenith-pop__item"
                                onClick={() => {
                                    opts.close();
                                    onFrames();
                                }}
                            >
                                <span className="zenith-tcal__pop-check" />
                                <span className="zenith-tcal__pop-label">
                                    {t('calendar.frames')}…
                                </span>
                            </button>
                        )}
                    </Popover>
                </>
            )}
        </PageHead>
    );
};
