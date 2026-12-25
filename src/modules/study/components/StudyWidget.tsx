import React, { useState, type FC } from 'react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { addDays, isoToDate } from '../../../core/calendarDates';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { ROOM_MEDIUM, useCardNote, useCardRoom } from '../../dashboard/cardRoom';
import { timeOf } from '../studyModel';
import { dayState, isoDay, lessonsOn, nextStudyDay, type DayLesson } from '../studyTime';
import { dayName, duration, useStudyNow, useStudyOptions, useStudySchedule } from '../useStudy';
import { PreviewBadge, StudySetup, lessonMeta, rowState } from './parts';
import { ImportDialog } from './ImportDialog';
import { EditorDialog } from './EditorDialog';

/**
 * Classes on the dashboard: the day's, a line each — when, what, where — with
 * how long there is until the next one in the card's note. Once the day has
 * nothing left the lines are the next day with classes, named above them.
 */
export const StudyWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const { plugin } = useApp();
    const schedule = useStudySchedule();
    const opts = useStudyOptions();
    const { today, now, preview } = useStudyNow();
    const [dialog, setDialog] = useState<'import' | 'edit' | null>(null);
    const { width } = useCardRoom();
    const narrow = width > 0 && width < ROOM_MEDIUM;

    const lessons = lessonsOn(schedule, today, opts);
    const state = dayState(lessons, now);
    const dayOver = state.kind === 'after' || state.kind === 'free';
    const upcoming = dayOver ? nextStudyDay(schedule, today, opts) : null;
    const listed = dayOver ? (upcoming?.lessons ?? []) : lessons;

    const inTime = (minutes: number) => t('study.in', { time: duration(minutes, t) });
    useCardNote(
        !schedule.lessons.length
            ? ''
            : state.kind === 'before'
              ? narrow
                  ? inTime(state.minutesUntil)
                  : t('study.nowFirst', { time: duration(state.minutesUntil, t) }).toLocaleLowerCase(
                        t.locale
                    )
              : state.kind === 'break'
                ? inTime(state.minutesUntil)
                : state.kind === 'during'
                  ? t('study.left', { time: duration(state.minutesLeft, t) })
                  : t(state.kind === 'after' ? 'study.dayDone' : 'study.free').toLocaleLowerCase(
                        t.locale
                    )
    );

    const dialogs = (
        <>
            {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} />}
            {dialog === 'edit' && <EditorDialog onClose={() => setDialog(null)} />}
        </>
    );
    if (!schedule.lessons.length) {
        return (
            <div className="zenith-study zenith-study--widget">
                <StudySetup
                    compact
                    onImport={() => setDialog('import')}
                    onEdit={() => setDialog('edit')}
                />
                {dialogs}
            </div>
        );
    }

    const nextStart =
        state.kind === 'before' || state.kind === 'break'
            ? state.next.start
            : state.kind === 'during'
              ? (state.next?.start ?? null)
              : null;
    const upcomingTitle =
        upcoming &&
        (upcoming.date === addDays(today, 1)
            ? t('study.list.tomorrow')
            : `${dayName(isoDay(upcoming.date), t.locale, 'long')}, ${isoToDate(
                  upcoming.date
              ).toLocaleDateString(intlLocale(t.locale), { day: 'numeric', month: 'long' })}`);

    const open = () => void plugin.moduleManager.get('study')?.activateView();
    const row = (item: DayLesson) => {
        const { lesson } = item;
        const when = narrow
            ? timeOf(item.start)
            : `${timeOf(item.start)}–${timeOf(item.end)}`;
        return (
            <li key={lesson.id}>
                <button
                    type="button"
                    className={`zenith-wline zenith-lesson is-${dayOver ? 'later' : rowState(item, now, nextStart)}${narrow ? ' is-narrow' : ''}`}
                    onClick={open}
                >
                    <span className="zenith-wline__ink">{when}</span>
                    <span className="zenith-wline__name">
                        {lesson.subject}
                        <small> · {lessonMeta(lesson, t)}</small>
                    </span>
                    {lesson.room && <span className="zenith-lesson__room">{lesson.room}</span>}
                </button>
            </li>
        );
    };

    return (
        <>
            {preview && <PreviewBadge now={now} />}
            {upcomingTitle && <p className="zenith-wcap">{upcomingTitle}</p>}
            {listed.length > 0 ? (
                <ul className="zenith-wlist">{listed.map(row)}</ul>
            ) : (
                <p className="zenith-wempty">{t('study.noneAhead')}</p>
            )}
            {dialogs}
        </>
    );
};
