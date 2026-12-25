import React, { type FC } from 'react';
import { NotebookPen } from 'lucide-react';
import { intlLocale, useTranslation, type Translator } from '../../../core/i18n';
import { commaList } from '../../../core/commaList';
import { addDays, isoToDate } from '../../../core/calendarDates';
import { useFeature } from '../../../core/useFeature';
import { ICON } from '../../../components/shared/iconSize';
import type { Task } from '../../../store/taskSlice';
import { timeOf, type StudySchedule } from '../studyModel';
import {
    dayState,
    lessonsOn,
    nextStudyDay,
    slotsOf,
    termState,
    type DayLesson,
    type StudyOptions,
} from '../studyTime';
import { dueFor, type Homework } from '../homework';
import { duration } from '../useStudy';
import { kindLabel, lessonMeta } from './parts';
import { useAddHomework } from './useAddHomework';

/** "Tomorrow from 08:30, 3 classes", "Monday from 10:10, 2 classes". */
export function nextDayLine(
    next: { date: string; lessons: DayLesson[] } | null,
    today: string,
    t: Translator
): string {
    if (!next) return t('study.noneAhead');
    const time = timeOf(next.lessons[0].start);
    const day = isoToDate(next.date).toLocaleDateString(intlLocale(t.locale), { weekday: 'long' });
    return commaList(t, [
        next.date === addDays(today, 1)
            ? t('study.tomorrow', { time })
            : t('study.nextDay', { day: day.charAt(0).toUpperCase() + day.slice(1), time }),
        t.plural('study.dayCount', slotsOf(next.lessons).length),
    ]);
}

const sameSlot = (item: DayLesson, lessons: readonly DayLesson[]) =>
    lessons.filter((l) => l.start === item.start && l.end === item.end);

/** Subjects sharing the slot — both subgroups' labs at once — as one title. */
export const slotTitle = (item: DayLesson, lessons: readonly DayLesson[]): string =>
    [...new Set(sameSlot(item, lessons).map((l) => l.lesson.subject))].join(' / ');

/**
 * Where to go, and what it is. A slot two subgroups share names each one's
 * room, so neither has to work out which of the two numbers is theirs.
 */
function placeLine(item: DayLesson, lessons: readonly DayLesson[], t: Translator): string {
    const slot = sameSlot(item, lessons);
    const { n } = item.lesson;
    const when = [
        n !== undefined && t('study.pair', { n }),
        `${timeOf(item.start)}–${timeOf(item.end)}`,
    ];
    if (slot.length === 1) {
        return commaList(t, [...when, lessonMeta(item.lesson, t, { room: true, teacher: true })]);
    }
    const kinds = [...new Set(slot.map((l) => l.lesson.kind))];
    return commaList(t, [
        ...when,
        kinds.length === 1 && kindLabel(t, kinds[0]).toLocaleLowerCase(t.locale),
        ...slot.map(({ lesson }) =>
            [
                lesson.subgroup ? t('study.subgroup', { n: lesson.subgroup }) : lesson.subject,
                lesson.room,
            ]
                .filter(Boolean)
                .join(' ')
        ),
    ]);
}

/**
 * What the day is doing, said the way a student asks it: what is on now and
 * where, how long is left; or what is next, where, and in how long; or when
 * classes start again. With it, what is due for that class and the way to
 * write down the next thing.
 */
export const NowCard: FC<{
    schedule: StudySchedule;
    opts: StudyOptions;
    today: string;
    now: number;
    homework: readonly Homework[];
    onOpenTask: (task: Task) => void;
}> = ({ schedule, opts, today, now, homework, onOpenTask }) => {
    const t = useTranslation();
    const homeworkOn = useFeature('study.homework');
    const addHomework = useAddHomework();
    const term = termState(today, opts);
    const lessons = lessonsOn(schedule, today, opts);
    const state = dayState(lessons, now);

    if (term === 'before' || term === 'after') {
        return (
            <section className="zenith-study-now is-quiet">
                <p className="zenith-study-now__when">{t('study.holiday')}</p>
                <h2>
                    {term === 'before'
                        ? t('study.termBefore', {
                              date: isoToDate(opts.termStart).toLocaleDateString(
                                  intlLocale(t.locale),
                                  { day: 'numeric', month: 'long' }
                              ),
                          })
                        : t('study.termAfter')}
                </h2>
            </section>
        );
    }

    if (state.kind === 'free' || state.kind === 'after') {
        return (
            <section className="zenith-study-now is-quiet">
                <h2>{t(state.kind === 'free' ? 'study.free' : 'study.dayDone')}</h2>
                <p>{nextDayLine(nextStudyDay(schedule, today, opts), today, t)}</p>
            </section>
        );
    }

    const item = state.kind === 'during' ? state.current : state.next;
    const { subject } = item.lesson;
    const due = dueFor(homework, subject, today);
    const when =
        state.kind === 'during'
            ? commaList(t, [
                  t('study.now'),
                  t('study.left', { time: duration(state.minutesLeft, t) }),
              ])
            : t(state.kind === 'break' ? 'study.nowBreak' : 'study.nowFirst', {
                  time: duration(state.minutesUntil, t),
              });
    const then = state.kind === 'during' ? state.next : undefined;

    return (
        <section className="zenith-study-now">
            <div>
                <p className="zenith-study-now__when">{when}</p>
                <h2>{slotTitle(item, lessons)}</h2>
                <p>{placeLine(item, lessons, t)}</p>
                {then && (
                    <p>
                        {t('study.nowThen', { time: timeOf(then.start) })}{' '}
                        {commaList(t, [
                            slotTitle(then, lessons),
                            sameSlot(then, lessons)
                                .map((l) => l.lesson.room)
                                .filter(Boolean)
                                .join(' / '),
                        ])}
                    </p>
                )}
                {due.map((h) => (
                    <button
                        key={h.task.id}
                        type="button"
                        className="zenith-btn zenith-btn--word zenith-study-now__due"
                        onClick={() => onOpenTask(h.task)}
                    >
                        <NotebookPen size={ICON.sm} aria-hidden="true" />
                        {t('study.nowDue', { text: h.text })}
                    </button>
                ))}
            </div>
            {homeworkOn && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline"
                    onClick={() => void addHomework(subject, today)}
                >
                    <NotebookPen size={ICON.sm} />
                    {t('study.writeHomework')}
                </button>
            )}
        </section>
    );
};
