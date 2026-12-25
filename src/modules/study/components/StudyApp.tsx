import React, { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Platform } from 'obsidian';
import { ChevronDown, MapPin, NotebookPen, Pencil } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { commaList } from '../../../core/commaList';
import { openDialog } from '../../../core/openDialog';
import { addDays, dayTitle, isoToDate, startOfWeek } from '../../../core/calendarDates';
import { PageHead } from '../../../components/shared';
import { DayLine, type DayLinePart } from '../../../components/shared/DayLine';
import { ICON } from '../../../components/shared/iconSize';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { TaskEditorModal } from '../../tasks/components/TaskEditorModal';
import { timeOf } from '../studyModel';
import {
    anchorFor,
    lessonsOn,
    shownDays,
    slotsOf,
    weekLessons,
    weekOfCycle,
    type DayLesson,
} from '../studyTime';
import { dueFor, homeworkOf, type Homework } from '../homework';
import { dayName, useStudyNow, useStudyOptions, useStudySchedule, weekName } from '../useStudy';
import { PreviewBadge, StudySetup, copyPrompt, lessonMeta, rowState } from './parts';
import { NowCard, slotTitle } from './NowCard';
import { ImportDialog } from './ImportDialog';
import { EditorDialog } from './EditorDialog';
import { LessonDialog } from './LessonDialog';

/** Below this the week's columns get too narrow to read; the days stack instead. */
const COLUMNS_MIN = 720;

type Dialog =
    | { kind: 'import' }
    | { kind: 'edit'; lessonId?: string }
    | { kind: 'lesson'; id: string; date: string }
    | null;

/** A day of the week shown: its classes, and the first of each subject, which carries what is due. */
interface WeekDay {
    day: number;
    date: string;
    items: DayLesson[];
}

/**
 * The timetable, whole: what is on now or next, the line of the day, then the
 * week: a column a day where there is room, a list from today on where there
 * is not.
 *
 * With a two-week cycle the week shown can be switched, and the week that is
 * current says so; if Zenith has the cycle the wrong way round, one click
 * swaps it.
 */
export const StudyApp: FC = () => {
    const t = useTranslation();
    const { plugin } = useApp();
    const schedule = useStudySchedule();
    const opts = useStudyOptions();
    const tasks = useZenithStore((s) => s.tasks);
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

    const homework = useMemo(
        () =>
            homeworkOf(
                tasks,
                schedule.lessons.map((l) => l.subject)
            ),
        [tasks, schedule]
    );

    const week = opts.twoWeeks ? shown : 1;
    // The other week of a cycle is next week — that is when its dates fall.
    const monday = addDays(startOfWeek(today, 'mon'), opts.twoWeeks && week !== current ? 7 : 0);
    const byDay = weekLessons(schedule, week, opts);
    const days: WeekDay[] = shownDays(schedule).map((day) => ({
        day,
        date: addDays(monday, day - 1),
        items: byDay.get(day) ?? [],
    }));
    const thisWeek = weekLessons(schedule, current, opts);
    const total = [...thisWeek.values()].reduce((sum, list) => sum + slotsOf(list).length, 0);
    const todays = lessonsOn(schedule, today, opts);
    const todaySlots = slotsOf(todays);
    const columns = width >= COLUMNS_MIN;
    const ahead = homework.filter((h) => h.date >= today).length;

    const openLesson = (item: DayLesson, date: string) =>
        setDialog({ kind: 'lesson', id: item.lesson.id, date });
    const openTask = (task: Task) =>
        openDialog(plugin, (close) => (
            <TaskEditorModal
                editTask={task}
                onClose={close}
                onSaved={() => plugin.dataService.reloadTasks()}
            />
        ));
    const edit = () => setDialog({ kind: 'edit' });

    const parts: DayLinePart[] = todaySlots.map((slot) => ({
        key: `${slot[0].start}-${slot[0].end}`,
        start: slot[0].start,
        end: slot[0].end,
        tone: slot[0].start <= now && now < slot[0].end ? 'now' : 'class',
        label: slotTitle(slot[0], todays),
        title: `${timeOf(slot[0].start)}–${timeOf(slot[0].end)}, ${slotTitle(slot[0], todays)}`,
    }));

    return (
        <div className="zenith-study zenith-study-view" ref={rootRef}>
            {/* Headed by the day, as the Tasks page is: the timetable is read
                from today, and the tab above already says "Study". */}
            <PageHead
                title={
                    Platform.isPhone
                        ? isoToDate(today).toLocaleDateString(intlLocale(t.locale), {
                              day: 'numeric',
                              month: 'long',
                          })
                        : dayTitle(today, intlLocale(t.locale))
                }
                lead={
                    schedule.lessons.length
                        ? commaList(t, [
                              opts.twoWeeks && weekName(t, current, weekStyle),
                              t.plural('study.dayCount', total),
                              todaySlots.length
                                  ? t('study.lead.today', { count: todaySlots.length })
                                  : t('study.lead.free'),
                              ahead > 0 && t.plural('study.lead.homework', ahead),
                          ])
                        : undefined
                }
                tally={preview ? [<PreviewBadge key="preview" now={now} />] : undefined}
                main={
                    schedule.lessons.length ? (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            onClick={edit}
                        >
                            <Pencil size={ICON.sm} />
                            {t('study.lesson.edit')}
                        </button>
                    ) : undefined
                }
                more={t('study.menu')}
                menu={[
                    {
                        id: 'timetable',
                        actions: [
                            Platform.isPhone && {
                                id: 'edit',
                                title: t('study.edit'),
                                icon: 'pencil',
                                run: edit,
                            },
                            {
                                id: 'import',
                                title: t('study.import'),
                                icon: 'clipboard-paste',
                                run: () => setDialog({ kind: 'import' }),
                            },
                            {
                                id: 'prompt',
                                title: t('study.copyPrompt'),
                                icon: 'copy',
                                run: () => void copyPrompt(t),
                            },
                        ].filter((x) => !!x),
                    },
                ]}
            />

            {!schedule.lessons.length ? (
                <StudySetup onImport={() => setDialog({ kind: 'import' })} onEdit={edit} />
            ) : (
                <>
                    <div className="zenith-study-view__today">
                        <NowCard
                            schedule={schedule}
                            opts={opts}
                            today={today}
                            now={now}
                            homework={homework}
                            onOpenTask={openTask}
                        />
                        {parts.length > 0 && (
                            <DayLine
                                parts={parts}
                                now={now}
                                size={columns ? 'full' : 'small'}
                                label={t('study.line')}
                            />
                        )}
                    </div>

                    <section className="zenith-study-view__week">
                        {opts.twoWeeks && (
                            <header>
                                <div
                                    className="zenith-wordtabs"
                                    role="group"
                                    aria-label={t('study.field.week')}
                                >
                                    {([1, 2] as const).map((w) => (
                                        <button
                                            key={w}
                                            type="button"
                                            className={`zenith-wordtabs__tab ${shown === w ? 'is-on' : ''}`}
                                            aria-pressed={shown === w}
                                            onClick={() => setShown(w)}
                                        >
                                            {commaList(t, [
                                                weekName(t, w, weekStyle),
                                                w === current && t('study.week.current'),
                                            ])}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--word zenith-study-view__swap"
                                    onClick={() =>
                                        updateSettings({
                                            studyWeekAnchor: anchorFor(
                                                today,
                                                current === 1 ? 2 : 1
                                            ),
                                        })
                                    }
                                >
                                    {t('study.week.swap')}
                                </button>
                            </header>
                        )}
                        {columns ? (
                            <WeekColumns
                                key={week}
                                days={days}
                                today={today}
                                now={now}
                                homework={homework}
                                onOpen={openLesson}
                            />
                        ) : (
                            <WeekList
                                key={week}
                                days={days}
                                today={today}
                                now={now}
                                homework={homework}
                                onOpen={openLesson}
                            />
                        )}
                    </section>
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
                    homework={homework}
                    onOpenTask={openTask}
                    onClose={() => setDialog(null)}
                    onEdit={(lessonId) => setDialog({ kind: 'edit', lessonId })}
                />
            )}
        </div>
    );
};

interface WeekProps {
    days: WeekDay[];
    today: string;
    now: number;
    homework: readonly Homework[];
    onOpen: (item: DayLesson, date: string) => void;
}

/** What is due for a class, told once a day: on the subject's first class of it. */
function dueOn(day: WeekDay, item: DayLesson, homework: readonly Homework[]): Homework[] {
    const first = day.items.find((i) => i.lesson.subject === item.lesson.subject);
    return first === item ? dueFor(homework, item.lesson.subject, day.date) : [];
}

const dayNumber = (date: string): number => isoToDate(date).getDate();

const Due: FC<{ due: readonly Homework[] }> = ({ due }) => (
    <>
        {due.map((h) => (
            <span key={h.task.id} className="zenith-study-due">
                <NotebookPen size={ICON.sm} aria-hidden="true" />
                {h.text.charAt(0).toUpperCase() + h.text.slice(1)}
            </span>
        ))}
    </>
);

/** The week as columns: a day each, its classes as cards under it. */
const WeekColumns: FC<WeekProps> = ({ days, today, now, homework, onOpen }) => {
    const t = useTranslation();
    return (
        <div
            className="zenith-study-week"
            lang={t.locale}
            style={{ '--study-days': days.length } as React.CSSProperties}
        >
            {days.map((day) => {
                const isToday = day.date === today;
                return (
                    <section key={day.day} className={isToday ? 'is-today' : undefined}>
                        <h3>
                            {dayNumber(day.date)}{' '}
                            <small>{dayName(day.day, t.locale, 'short')}</small>
                        </h3>
                        {day.items.map((item) => (
                            <button
                                key={item.lesson.id}
                                type="button"
                                className={`zenith-study-card ${isToday ? `is-${rowState(item, now, null)}` : ''}`}
                                onClick={() => onOpen(item, day.date)}
                                title={commaList(t, [item.lesson.subject, item.lesson.teacher])}
                            >
                                <i>
                                    {timeOf(item.start)}–{timeOf(item.end)}
                                </i>
                                <b>{item.lesson.subject}</b>
                                <span>{lessonMeta(item.lesson, t)}</span>
                                {item.lesson.room && (
                                    <span className="zenith-study-card__room">
                                        <MapPin size={ICON.xs} aria-hidden="true" />
                                        {item.lesson.room}
                                    </span>
                                )}
                                <Due due={dueOn(day, item, homework)} />
                            </button>
                        ))}
                        {day.items.length === 0 && (
                            <p className="zenith-study-week__none">{t('study.noClasses')}</p>
                        )}
                    </section>
                );
            })}
        </div>
    );
};

/** The week as lines, from today on: the days gone by are folded above. */
const WeekList: FC<WeekProps> = ({ days, today, now, homework, onOpen }) => {
    const t = useTranslation();
    const [pastOpen, setPastOpen] = useState(false);
    const busy = days.filter((d) => d.items.length > 0);
    const past = busy.filter((d) => d.date < today);
    const ahead = busy.filter((d) => d.date >= today);

    const row = (day: WeekDay) => (
        <section key={day.day} className={day.date === today ? 'is-today' : undefined}>
            <h3>
                {dayNumber(day.date)}{' '}
                <small>
                    {(day.date === today
                        ? t('study.today')
                        : dayName(day.day, t.locale)
                    ).toLocaleLowerCase(t.locale)}
                </small>
            </h3>
            {day.items.map((item) => (
                <button
                    key={item.lesson.id}
                    type="button"
                    className={`zenith-study-line ${day.date === today ? `is-${rowState(item, now, null)}` : ''}`}
                    onClick={() => onOpen(item, day.date)}
                >
                    <i>{timeOf(item.start)}</i>
                    <span className="zenith-study-line__main">
                        <b>{item.lesson.subject}</b>
                        <span>{lessonMeta(item.lesson, t)}</span>
                        <Due due={dueOn(day, item, homework)} />
                    </span>
                    <span>{item.lesson.room}</span>
                </button>
            ))}
        </section>
    );

    return (
        <div className="zenith-study-list">
            {past.length > 0 && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word"
                    aria-expanded={pastOpen}
                    onClick={() => setPastOpen(!pastOpen)}
                >
                    <ChevronDown size={ICON.sm} className={pastOpen ? 'is-open' : undefined} />
                    {t.plural('study.pastDays', past.length)}
                </button>
            )}
            {pastOpen && past.map(row)}
            {ahead.map(row)}
            {ahead.length === 0 && <p className="zenith-study-week__none">{t('study.weekOver')}</p>}
        </div>
    );
};
