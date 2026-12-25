import React, { type FC } from 'react';
import { CalendarClock, MapPin, NotebookPen, StickyNote, Trash2, User } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { ConfirmModal } from '../../../core/ConfirmModal';
import { commaList } from '../../../core/commaList';
import { isoToDate } from '../../../core/calendarDates';
import { Modal } from '../../../components/shared/Modal';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { dueFor, type Homework } from '../homework';
import { lessonTimes, timeOf } from '../studyModel';
import { nextOccurrence } from '../studyTime';
import { dayName, useStudyOptions, useStudySchedule, weekName } from '../useStudy';
import { kindLabel } from './parts';
import { useAddHomework } from './useAddHomework';

import { ICON } from '../../../components/shared/iconSize';
/**
 * One class, opened from the timetable: everything about it, when it is
 * next and what is due for it, and the three things to do with it — write
 * down the next task, change it, or take it off the timetable.
 */
export const LessonDialog: FC<{
    lessonId: string;
    /** The day it was opened from, so "next class" counts from there. */
    date: string;
    homework: readonly Homework[];
    onOpenTask: (task: Task) => void;
    onClose: () => void;
    onEdit: (lessonId: string) => void;
}> = ({ lessonId, date, homework, onOpenTask, onClose, onEdit }) => {
    const t = useTranslation();
    const { app } = useApp();
    const schedule = useStudySchedule();
    const opts = useStudyOptions();
    const weekStyle = useZenithStore((s) => s.settings.studyWeekNames);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const homeworkOn = useFeature('study.homework');
    const addHomework = useAddHomework();

    const lesson = schedule.lessons.find((l) => l.id === lessonId);
    if (!lesson) return null;
    const times = lessonTimes(lesson, schedule.bells);
    const next = nextOccurrence(schedule, lesson.subject, date, opts);
    const fmt = (iso: string) =>
        isoToDate(iso).toLocaleDateString(intlLocale(t.locale), {
            weekday: 'short',
            day: 'numeric',
            month: 'long',
        });

    const remove = async () => {
        const yes = await new ConfirmModal(app, {
            title: t('study.lesson.delete'),
            body: t('study.lesson.deleteConfirm', { subject: lesson.subject }),
            confirmText: t('study.deleteLesson'),
            cancelText: t('study.cancel'),
        }).ask();
        if (!yes) return;
        updateSettings({
            studySchedule: {
                ...schedule,
                lessons: schedule.lessons.filter((l) => l.id !== lesson.id),
            },
        });
        onClose();
    };

    const row = (icon: React.ReactNode, value: React.ReactNode) => (
        <div className="zenith-study-lesson__row">
            {icon}
            <span>{value}</span>
        </div>
    );
    const due = dueFor(homework, lesson.subject, date);

    const footer = (
        <>
            {/* An icon only: the least-used action should not take the width the
                two others need on a phone. */}
            <button
                className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-study-lesson__delete"
                onClick={() => void remove()}
                aria-label={t('study.lesson.delete')}
                title={t('study.lesson.delete')}
            >
                <Trash2 size={ICON.md} />
            </button>
            <button className="zenith-btn zenith-btn--word" onClick={() => onEdit(lesson.id)}>
                {t('study.lesson.edit')}
            </button>
            {homeworkOn && (
                <button
                    className="zenith-btn zenith-btn--cta"
                    onClick={() => void addHomework(lesson.subject, date)}
                >
                    <NotebookPen size={ICON.sm} />
                    {t('study.writeHomework')}
                </button>
            )}
        </>
    );

    return (
        <Modal
            onClose={onClose}
            size="md"
            footer={footer}
            className="zenith-study-lesson"
            quietStart
            header={
                <div>
                    <h2 className="zenith-dialog__title">{lesson.subject}</h2>
                    <p className="zenith-study-hint">
                        {commaList(t, [
                            kindLabel(t, lesson.kind),
                            !!lesson.subgroup && t('study.subgroup', { n: lesson.subgroup }),
                        ])}
                    </p>
                </div>
            }
            title={lesson.subject}
        >
            {row(
                <CalendarClock size={ICON.md} />,
                commaList(t, [
                    dayName(lesson.day, t.locale),
                    times && `${timeOf(times.start)}–${timeOf(times.end)}`,
                    lesson.n !== undefined && t('study.pair', { n: lesson.n }),
                    opts.twoWeeks &&
                        (lesson.week
                            ? weekName(t, lesson.week, weekStyle)
                            : t('study.week.every').toLocaleLowerCase(t.locale)),
                ])
            )}
            {lesson.room && row(<MapPin size={ICON.md} />, lesson.room)}
            {lesson.teacher && row(<User size={ICON.md} />, lesson.teacher)}
            {lesson.note && row(<StickyNote size={ICON.md} />, lesson.note)}
            {due.map((h) => (
                <button
                    key={h.task.id}
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-study-lesson__row is-due"
                    onClick={() => onOpenTask(h.task)}
                >
                    <NotebookPen size={ICON.md} aria-hidden="true" />
                    <span>{h.text}</span>
                </button>
            ))}
            <p className="zenith-study-hint">
                {next
                    ? t('study.lesson.next', { date: fmt(next) })
                    : t('study.lesson.homeworkNone')}
            </p>
        </Modal>
    );
};
