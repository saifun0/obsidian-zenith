import React, { useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import { useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { useFeature } from '../../../core/useFeature';
import { rollFigures } from '../../../components/shared/Rolling';
import { TaskLines } from '../../tasks/components/TaskLines';
import { readSteps } from '../../tasks/services/stepOrder';
import { TaskWriter } from '../../tasks/services/taskWriter';
import type { Project, ProjectStats } from '../projectsTypes';

/**
 * The project's steps, live: its tasks, wherever they are written, and a line
 * to add one. A new step goes into the project's own note, under the heading
 * its tasks stand under — the least ambiguous way a task belongs to a project.
 */
export const ProjectSteps: FC<{
    project: Project;
    tasks: readonly Task[];
    stats: ProjectStats;
}> = ({ project, tasks, stats }) => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const natural = useFeature('tasks.naturalInput');
    const [text, setText] = useState('');

    const add = async (raw: string) => {
        const { journalWeekStart } = useZenithStore.getState().settings;
        const written = readSteps(raw, natural ? getTodayString() : undefined, journalWeekStart);
        if (written.length === 0) return;
        setText('');
        try {
            const writer = new TaskWriter(app);
            for (const { title, fields } of written) {
                await writer.addTask(
                    '',
                    {
                        title,
                        priority: fields?.priority ?? 'none',
                        tags: [],
                        dueDate: fields?.dueDate ?? undefined,
                        dueTime: fields?.dueTime ?? undefined,
                        dueEndTime: fields?.dueEndTime ?? undefined,
                        recurrence: fields?.recurrence ?? undefined,
                    },
                    { filePath: project.filePath, heading: t('projects.template.tasks') }
                );
            }
        } catch (err) {
            console.error('Zenith: failed to add the task:', err);
            setText(raw);
            new Notice(t('projects.notice.taskFailed'));
        }
        await plugin.dataService.reloadTasks();
    };

    return (
        <section className="zenith-tsheet__section zenith-psteps">
            <h3 className="zenith-tsheet__heading">
                {t('projects.sheet.tasks')}
                {stats.totalTasks > 0 && (
                    <span className="zenith-tsheet__tally">
                        {rollFigures(
                            t('projects.row.count', {
                                done: stats.completedTasks,
                                total: stats.totalTasks,
                            })
                        )}
                    </span>
                )}
            </h3>
            {/* No day of its own: every step says when it is due. */}
            <TaskLines tasks={tasks} day="" limit={12} asGiven />
            <input
                className="zenith-psteps__new"
                placeholder={t('projects.sheet.addStep')}
                aria-label={t('projects.sheet.addStep')}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={(e) => {
                    // A list pasted in becomes a step a line.
                    const pasted = e.clipboardData.getData('text');
                    if (!/\n/.test(pasted.trim())) return;
                    e.preventDefault();
                    void add(`${text}${pasted}`);
                }}
                onKeyDown={(e) => {
                    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
                    e.preventDefault();
                    void add(text);
                }}
            />
        </section>
    );
};
