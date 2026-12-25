import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { PromptModal } from '../../../core/PromptModal';
import { isoToDate } from '../../../core/calendarDates';
import { useZenithStore } from '../../../store';
import { TaskWriter } from '../../tasks/services/taskWriter';
import { resolveTaskTarget } from '../../tasks/services/taskTarget';
import { nextOccurrence } from '../studyTime';
import { HOMEWORK_TAG, homeworkTitle } from '../homework';
import { useStudyOptions, useStudySchedule } from '../useStudy';

/**
 * Write down what is due: asks for the words and makes a task of them, due on
 * the day of the subject's next class after `date`.
 */
export function useAddHomework(): (subject: string, date: string) => Promise<void> {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const schedule = useStudySchedule();
    const opts = useStudyOptions();

    return async (subject, date) => {
        const next = nextOccurrence(schedule, subject, date, opts);
        if (!next) {
            new Notice(t('study.lesson.homeworkNone'));
            return;
        }
        const text = await new PromptModal(app, {
            title: t('study.lesson.homeworkPrompt', { subject }),
            confirmText: t('study.save'),
            cancelText: t('study.cancel'),
        }).ask();
        if (!text?.trim()) return;
        const { settings } = useZenithStore.getState();
        const target = await resolveTaskTarget(app, settings);
        await new TaskWriter(app).addTask(
            settings.tasksFolderPath,
            {
                title: homeworkTitle(subject, text),
                priority: 'none',
                tags: [HOMEWORK_TAG],
                dueDate: next,
            },
            target
        );
        void plugin.dataService.reloadTasks();
        new Notice(
            t('study.lesson.homeworkAdded', {
                date: isoToDate(next).toLocaleDateString(intlLocale(t.locale), {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'long',
                }),
            })
        );
    };
}
