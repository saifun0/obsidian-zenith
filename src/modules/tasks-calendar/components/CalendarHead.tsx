import React, { type FC, type ReactNode } from 'react';
import { Platform } from 'obsidian';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import type { Translator } from '../../../core/i18n';
import type { ViewActionGroup } from '../../../core/viewMenu';
import { ENTRY_KINDS, type CalendarCounts, type EntryKind } from '../services/calendarTasks';
import { PageHead, PageHeadButton } from '../../../components/shared';
import { Segmented } from '../../../components/shared/Segmented';
import { ICON } from '../../../components/shared/iconSize';
import { kindKey } from './kindUi';

export type CalendarViewMode = 'year' | 'month' | 'week' | 'day' | 'list';

/** The view's own switches — view state, not plugin settings. */
export type CalendarToggle = 'hideDone' | 'spanDays' | 'showDailyNotes' | 'allHours';

interface CalendarHeadProps {
    t: Translator;
    mode: CalendarViewMode;
    title: string;
    /** What the range holds, in a sentence. */
    lead?: ReactNode;
    /** The views on offer; no tabs when there is only one. */
    modes: readonly CalendarViewMode[];
    /** The phone's head: the views in a box, the arrows at the far end. */
    narrow: boolean;
    /** The switches that exist, with how each is set. */
    toggles: Partial<Record<CalendarToggle, boolean>>;
    counts: CalendarCounts;
    /** The kind everything else is dimmed for. */
    focus: EntryKind | null;
    /** The week by the hour, rather than as a diary's spread. */
    weekHours: boolean;
    /** The phone's month folded to its week. */
    folded?: boolean;
    /** Today's open tasks whose hour went by. */
    missed: number;
    lensOn: boolean;
    onMode: (mode: CalendarViewMode) => void;
    /** Absent where there is nothing to step: the agenda always starts today. */
    onStep?: (delta: number) => void;
    onToday: () => void;
    onAdd: () => void;
    onToggle: (key: CalendarToggle) => void;
    onFocus: (kind: EntryKind | null) => void;
    onWeekHours: () => void;
    onFold?: () => void;
    onFrames?: () => void;
    /** The day's own note, while the journal keeps one. */
    onOpenNote?: () => void;
    onReplan: () => void;
    onLens: () => void;
    onKeys: () => void;
}

const TOGGLE_KEYS: Record<CalendarToggle, string> = {
    hideDone: 'calendar.option.hideDone',
    spanDays: 'calendar.option.spanDays',
    showDailyNotes: 'calendar.option.dailyNotes',
    allHours: 'calendar.option.allHours',
};

/** What a square of the year is, by its colour. */
const YEAR_LEGEND = ['done', 'open', 'milestone'] as const;

/**
 * The calendar's head, as every page's: what it is of in the planner's hand
 * with its arrows beside it, what is in it as a sentence, the views as words.
 *
 * One button does what the page is mostly opened for — a task written down —
 * and one brings back today. Everything else that can be asked of the calendar
 * is a line of the "…" menu: the row of small marks that used to stand here
 * was five guesses.
 */
export const CalendarHead: FC<CalendarHeadProps> = ({
    t,
    mode,
    title,
    lead,
    modes,
    narrow,
    toggles,
    counts,
    focus,
    weekHours,
    folded,
    missed,
    lensOn,
    onMode,
    onStep,
    onToday,
    onAdd,
    onToggle,
    onFocus,
    onWeekHours,
    onFold,
    onFrames,
    onOpenNote,
    onReplan,
    onLens,
    onKeys,
}) => {
    const hours = mode === 'day' || (mode === 'week' && weekHours);
    const shown = (Object.keys(TOGGLE_KEYS) as CalendarToggle[]).filter(
        (key) => toggles[key] !== undefined && (key !== 'allHours' || hours)
    );

    const menu: ViewActionGroup[] = [
        {
            id: 'go',
            // On the page these two are buttons; in Obsidian's menu, lines.
            actions: Platform.isPhone
                ? [
                      {
                          id: 'today',
                          title: t('date.today'),
                          icon: 'calendar-check',
                          run: onToday,
                      },
                      ...(mode === 'week'
                          ? [
                                {
                                    id: 'hours',
                                    title: t('calendar.weekHours'),
                                    icon: 'clock',
                                    checked: weekHours,
                                    run: onWeekHours,
                                },
                            ]
                          : []),
                      ...(onFold
                          ? [
                                {
                                    id: 'fold',
                                    title: t('calendar.fold.week'),
                                    icon: 'chevrons-down-up',
                                    checked: !!folded,
                                    run: onFold,
                                },
                            ]
                          : []),
                  ]
                : [],
        },
        {
            id: 'options',
            actions: shown.map((key) => ({
                id: key,
                title: t(TOGGLE_KEYS[key]),
                checked: toggles[key],
                run: () => onToggle(key),
            })),
        },
        {
            id: 'day',
            actions: [
                ...(missed > 0
                    ? [
                          {
                              id: 'replan',
                              title: t('calendar.replan'),
                              icon: 'wand-sparkles',
                              run: onReplan,
                          },
                      ]
                    : []),
                ...(onOpenNote
                    ? [
                          {
                              id: 'note',
                              title: t('calendar.openDailyNote'),
                              icon: 'file-text',
                              run: onOpenNote,
                          },
                      ]
                    : []),
                ...(onFrames
                    ? [
                          {
                              id: 'frames',
                              title: `${t('calendar.frames')}…`,
                              icon: 'layout-panel-top',
                              run: onFrames,
                          },
                      ]
                    : []),
            ],
        },
        {
            id: 'focus',
            label: t('calendar.only'),
            actions: ENTRY_KINDS.filter((kind) => counts.byKind[kind] > 0 || focus === kind).map(
                (kind) => ({
                    id: kind,
                    title: `${t(kindKey(kind))}, ${counts.byKind[kind]}`,
                    checked: focus === kind,
                    run: () => onFocus(focus === kind ? null : kind),
                })
            ),
        },
        {
            id: 'keys',
            actions: Platform.isMobile
                ? []
                : [
                      {
                          id: 'keys',
                          title: `${t('calendar.keys.title')}…`,
                          icon: 'keyboard',
                          run: onKeys,
                      },
                  ],
        },
    ];

    const views = modes.map((id) => ({ id, label: t(`calendar.view.${id}`) }));

    return (
        <PageHead
            title={title}
            lead={lead}
            beside={
                onStep && (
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
                )
            }
            tools={[
                {
                    id: 'lens',
                    icon: Search,
                    glyph: 'search',
                    label: t('calendar.lens'),
                    hint: `${t('calendar.lens')} (/)`,
                    pressed: lensOn,
                    onClick: onLens,
                },
            ]}
            menu={menu}
            more={t('calendar.options')}
            main={
                <>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline"
                        onClick={onToday}
                    >
                        {t('date.today')}
                    </button>
                    <button type="button" className="zenith-btn zenith-btn--cta" onClick={onAdd}>
                        <Plus size={ICON.md} />
                        {t('calendar.add')}
                    </button>
                </>
            }
            tabs={
                views.length > 1 && (
                    <>
                        {narrow ? (
                            <Segmented
                                options={views}
                                value={mode}
                                onChange={onMode}
                                label={t('calendar.viewMode')}
                            />
                        ) : (
                            <nav className="zenith-wordtabs" aria-label={t('calendar.viewMode')}>
                                {views.map(({ id, label }) => (
                                    <button
                                        key={id}
                                        type="button"
                                        className={`zenith-wordtabs__tab ${mode === id ? 'is-on' : ''}`}
                                        aria-pressed={mode === id}
                                        onClick={() => onMode(id)}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </nav>
                        )}
                        {mode === 'week' && !narrow && (
                            <Segmented
                                options={[
                                    { id: 'paper', label: t('calendar.weekPaper') },
                                    { id: 'hours', label: t('calendar.weekHours') },
                                ]}
                                value={weekHours ? 'hours' : 'paper'}
                                onChange={onWeekHours}
                                label={t('calendar.view.week')}
                            />
                        )}
                        {mode === 'year' && !narrow && (
                            <div className="zenith-tcal__legend">
                                {YEAR_LEGEND.map((id) => (
                                    <span key={id} className={`is-${id}`}>
                                        {t(`calendar.legend.${id}`)}
                                    </span>
                                ))}
                            </div>
                        )}
                    </>
                )
            }
        />
    );
};
