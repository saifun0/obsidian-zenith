import React, {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type CSSProperties,
    type FC,
} from 'react';
import { ClipboardPaste, Pencil, Sparkles } from 'lucide-react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { addDays, dayTitle, isoToDate, startOfWeek } from '../../../core/calendarDates';
import { PageHead } from '../../../components/shared';
import { useZenithStore } from '../../../store';
import { slotOf, timeOf } from '../studyModel';
import {
    anchorFor,
    dayState,
    lessonsOn,
    shownDays,
    slotsOf,
    weekLessons,
    weekOfCycle,
    type DayLesson,
} from '../studyTime';
import { dayName, useStudyNow, useStudyOptions, useStudySchedule, weekName } from '../useStudy';
import {
    DayBand,
    LessonRow,
    PreviewBadge,
    RoomPill,
    StudySetup,
    copyPrompt,
    lessonMeta,
    rowState,
} from './parts';
import { NowCard } from './NowCard';
import { ImportDialog } from './ImportDialog';
import { EditorDialog } from './EditorDialog';
import { LessonDialog } from './LessonDialog';

/** Below this the week grid's columns get too narrow to read; the days stack instead. */
const GRID_MIN = 760;

type Dialog =
    | { kind: 'import' }
    | { kind: 'edit'; lessonId?: string }
    | { kind: 'lesson'; id: string; date: string }
    | null;

/** A bell's column is this wide at least, and this far from the next (study.css). */
const BELL_COLUMN_PX = 128;
const BELL_GAP_PX = 24;

/**
 * The bell timetable, the way a school prints it: numbered, in columns, read
 * down. As many columns as fit the width, and the rows that divides the bells
 * into — counted here, because a grid filled downwards has to be told its
 * rows, and how many columns fit is not something a stylesheet can pass on.
 */
const BellsList: FC<{ bells: ReadonlyArray<{ n: number; start: string; end: string }> }> = ({
    bells,
}) => {
    const list = useRef<HTMLOListElement>(null);
    const [columns, setColumns] = useState(1);
    useLayoutEffect(() => {
        const el = list.current;
        if (!el) return;
        const read = () => {
            const cs = getComputedStyle(el);
            const width =
                el.clientWidth -
                (parseFloat(cs.paddingLeft) || 0) -
                (parseFloat(cs.paddingRight) || 0);
            const fit = Math.max(
                1,
                Math.floor((width + BELL_GAP_PX) / (BELL_COLUMN_PX + BELL_GAP_PX))
            );
            setColumns((prev) => (prev === fit ? prev : fit));
        };
        read();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(read);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    return (
        <ol
            ref={list}
            style={
                {
                    '--zenith-bells-cols': columns,
                    '--zenith-bells-rows': Math.ceil(bells.length / columns),
                } as CSSProperties
            }
        >
            {bells.map((b) => (
                <li key={b.n}>
                    <b>{b.n}</b>
                    {b.start}–{b.end}
                </li>
            ))}
        </ol>
    );
};

/**
 * The timetable, whole: today at the top, then the week — as the paper grid
 * it was copied from on a wide pane, as a list of days on a phone, where a
 * grid of seven narrow columns is unreadable.
 *
 * With a two-week cycle the week shown can be switched, and the week that is
 * current says so; if Zenith has the cycle the wrong way round, one click
 * swaps it.
 */
export const StudyApp: FC = () => {
    const t = useTranslation();
    const schedule = useStudySchedule();
    const opts = useStudyOptions();
    const weekStyle = useZenithStore((s) => s.settings.studyWeekNames);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const { today, now, preview } = useStudyNow();
    const current = weekOfCycle(today, opts);
    const [shown, setShown] = useState<1 | 2>(current);
    const [dialog, setDialog] = useState<Dialog>(null);

    const rootRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const el = rootRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    useEffect(() => setShown(current), [current]);

    const week = opts.twoWeeks ? shown : 1;
    // The other week of a cycle is next week — that is when its dates fall.
    const monday = addDays(startOfWeek(today, 'mon'), opts.twoWeeks && week !== current ? 7 : 0);
    const byDay = weekLessons(schedule, week, opts);
    const days = shownDays(schedule);
    const total = [...byDay.values()].reduce((sum, list) => sum + slotsOf(list).length, 0);
    const todayLessons = lessonsOn(schedule, today, opts);
    const grid = width >= GRID_MIN && schedule.bells.length > 0;

    const open = (item: DayLesson, date: string) =>
        setDialog({ kind: 'lesson', id: item.lesson.id, date });

    // The line under the day: which week of the cycle it is, and how full.
    const tally = schedule.lessons.length
        ? [
              opts.twoWeeks && weekName(t, current, weekStyle),
              t.plural('study.weekLessons', total),
              preview && <PreviewBadge now={now} />,
          ]
        : undefined;

    return (
        <div className="zenith-study zenith-study-view" ref={rootRef}>
            {/* Headed by the day, as the Tasks page is: the timetable is read
                from today, and the tab above already says "Study". */}
            <PageHead
                title={dayTitle(today, intlLocale(t.locale))}
                tally={tally}
                tools={[
                    {
                        id: 'prompt',
                        icon: Sparkles,
                        glyph: 'sparkles',
                        label: t('study.copyPrompt'),
                        onClick: () => void copyPrompt(t),
                    },
                    {
                        id: 'import',
                        icon: ClipboardPaste,
                        glyph: 'clipboard-paste',
                        label: t('study.import'),
                        onClick: () => setDialog({ kind: 'import' }),
                    },
                    {
                        id: 'edit',
                        icon: Pencil,
                        glyph: 'pencil',
                        label: t('study.edit'),
                        onClick: () => setDialog({ kind: 'edit' }),
                    },
                ]}
            />

            {!schedule.lessons.length ? (
                <StudySetup
                    onImport={() => setDialog({ kind: 'import' })}
                    onEdit={() => setDialog({ kind: 'edit' })}
                />
            ) : (
                <>
                    <section className="zenith-study-view__today">
                        <NowCard schedule={schedule} opts={opts} today={today} now={now} roomy />
                        {['before', 'during', 'break'].includes(
                            dayState(todayLessons, now).kind
                        ) && <DayBand lessons={todayLessons} now={now} />}
                    </section>

                    {opts.twoWeeks && (
                        <div className="zenith-study-view__weekbar">
                            {/* The two weeks as words, the one shown underlined —
                                the way the Tasks page turns between its lists.
                                It was a filled segment in the accent, the
                                loudest thing on the page. */}
                            <div
                                className="zenith-study-view__weeks"
                                role="group"
                                aria-label={t('study.field.week')}
                            >
                                {([1, 2] as const).map((w) => (
                                    <button
                                        key={w}
                                        type="button"
                                        className={`zenith-btn zenith-btn--word zenith-study-view__week${shown === w ? ' is-on' : ''}`}
                                        aria-pressed={shown === w}
                                        onClick={() => setShown(w)}
                                    >
                                        {weekName(t, w, weekStyle)}
                                        {w === current && ` · ${t('study.week.current')}`}
                                    </button>
                                ))}
                            </div>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--link zenith-btn--inline zenith-study-view__swap"
                                onClick={() =>
                                    updateSettings({
                                        studyWeekAnchor: anchorFor(today, current === 1 ? 2 : 1),
                                    })
                                }
                            >
                                {t('study.week.swap')}
                            </button>
                        </div>
                    )}

                    {grid ? (
                        <WeekGrid
                            days={days}
                            monday={monday}
                            today={today}
                            now={week === current ? now : null}
                            byDay={byDay}
                            onOpen={open}
                        />
                    ) : (
                        <div className="zenith-study-view__days">
                            {days.map((day) => {
                                const date = addDays(monday, day - 1);
                                const items = byDay.get(day) ?? [];
                                const isToday = date === today;
                                const state = isToday ? dayState(items, now) : null;
                                const nextStart =
                                    state && (state.kind === 'before' || state.kind === 'break')
                                        ? state.next.start
                                        : state?.kind === 'during'
                                          ? (state.next?.start ?? null)
                                          : null;
                                return (
                                    <section
                                        key={day}
                                        className={`zenith-study-view__day${isToday ? ' is-today' : ''}`}
                                    >
                                        <h3>
                                            {dayName(day, t.locale)}
                                            <span>
                                                {isoToDate(date).toLocaleDateString(
                                                    intlLocale(t.locale),
                                                    {
                                                        day: 'numeric',
                                                        month: 'long',
                                                    }
                                                )}
                                            </span>
                                            {isToday && <em>{t('study.today')}</em>}
                                        </h3>
                                        {items.length ? (
                                            items.map((item) => (
                                                <LessonRow
                                                    key={item.lesson.id}
                                                    item={item}
                                                    state={
                                                        isToday
                                                            ? rowState(item, now, nextStart)
                                                            : 'later'
                                                    }
                                                    showTeacher
                                                    onClick={() => open(item, date)}
                                                />
                                            ))
                                        ) : (
                                            <p className="zenith-study-view__none">
                                                {t('study.noClasses')}
                                            </p>
                                        )}
                                    </section>
                                );
                            })}
                        </div>
                    )}

                    {!grid && schedule.bells.length > 0 && (
                        <section className="zenith-study-view__bells">
                            <h3>{t('study.bells')}</h3>
                            <BellsList bells={schedule.bells} />
                        </section>
                    )}
                </>
            )}

            {dialog?.kind === 'import' && <ImportDialog onClose={() => setDialog(null)} />}
            {dialog?.kind === 'edit' && (
                <EditorDialog focusLessonId={dialog.lessonId} onClose={() => setDialog(null)} />
            )}
            {dialog?.kind === 'lesson' && (
                <LessonDialog
                    lessonId={dialog.id}
                    date={dialog.date}
                    onClose={() => setDialog(null)}
                    onEdit={(lessonId) => setDialog({ kind: 'edit', lessonId })}
                />
            )}
        </div>
    );
};

/**
 * The paper timetable: a row per bell, a column per day. A class whose own
 * time falls in no bell goes in a last row of its own rather than being
 * squeezed into the nearest one.
 *
 * Calm before complete: every tile in a row is the row's height, a subject
 * gets two lines (the whole of it is in the tooltip) and the room sits at the
 * tile's foot, so rooms line up across the week. A bell nobody has class at
 * this week shrinks to its times.
 */
const WeekGrid: FC<{
    days: number[];
    monday: string;
    today: string;
    now: number | null;
    byDay: Map<number, DayLesson[]>;
    onOpen: (item: DayLesson, date: string) => void;
}> = ({ days, monday, today, now, byDay, onOpen }) => {
    const t = useTranslation();
    const schedule = useStudySchedule();
    const { bells } = schedule;
    const offGrid = days.some((d) =>
        (byDay.get(d) ?? []).some((i) => slotOf(i.lesson, bells) === undefined)
    );
    const rows: Array<{ key: string; label: React.ReactNode; slot?: number }> = [
        ...bells.map((b) => ({
            key: `b${b.n}`,
            slot: b.n,
            label: (
                <>
                    <b>{b.n}</b>
                    <span>{b.start}</span>
                    <span>{b.end}</span>
                </>
            ),
        })),
        ...(offGrid ? [{ key: 'other', label: <span>{t('study.otherTime')}</span> }] : []),
    ];

    return (
        <div
            className="zenith-study-grid"
            lang={t.locale}
            style={{ ['--study-days' as string]: days.length }}
        >
            <span className="zenith-study-grid__corner" />
            {days.map((day) => {
                const date = addDays(monday, day - 1);
                return (
                    <span
                        key={day}
                        className={`zenith-study-grid__head${date === today ? ' is-today' : ''}`}
                    >
                        {dayName(day, t.locale, 'short')}
                        <b>{isoToDate(date).getDate()}</b>
                    </span>
                );
            })}
            {rows.map((row) => {
                const inRow = (day: number) =>
                    (byDay.get(day) ?? []).filter((i) => slotOf(i.lesson, bells) === row.slot);
                const empty = days.every((day) => !inRow(day).length);
                return (
                    <React.Fragment key={row.key}>
                        <span className={`zenith-study-grid__slot${empty ? ' is-empty' : ''}`}>
                            {row.label}
                        </span>
                        {days.map((day) => {
                            const date = addDays(monday, day - 1);
                            const isToday = date === today;
                            const items = inRow(day);
                            return (
                                <div
                                    key={day}
                                    className={`zenith-study-grid__cell${isToday ? ' is-today' : ''}${empty ? ' is-empty' : ''}`}
                                >
                                    {items.map((item) => {
                                        const live =
                                            isToday &&
                                            now !== null &&
                                            item.start <= now &&
                                            now < item.end;
                                        const past = isToday && now !== null && item.end <= now;
                                        return (
                                            <button
                                                key={item.lesson.id}
                                                type="button"
                                                className={`zenith-study-cell is-kind-${item.lesson.kind}${live ? ' is-now' : ''}${past ? ' is-past' : ''}`}
                                                onClick={() => onOpen(item, date)}
                                                title={[item.lesson.subject, item.lesson.teacher]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            >
                                                <span className="zenith-study-cell__subject">
                                                    {item.lesson.subject}
                                                </span>
                                                <span className="zenith-study-cell__meta">
                                                    {lessonMeta(item.lesson, t)}
                                                </span>
                                                {row.slot === undefined && (
                                                    <span className="zenith-study-cell__meta">
                                                        {timeOf(item.start)}–{timeOf(item.end)}
                                                    </span>
                                                )}
                                                <RoomPill room={item.lesson.room} />
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </React.Fragment>
                );
            })}
        </div>
    );
};
