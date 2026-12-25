import React, { type CSSProperties, type FC } from 'react';
import { useTranslation } from '../../../core/i18n';
import type { Project } from '../../projects/projectsTypes';
import type { ProjectCount } from '../services/taskProjects';

interface ProjectFilterProps {
    /** The projects with open tasks, and how many each has. */
    counts: ProjectCount[];
    /** Open tasks altogether. */
    all: number;
    chosen?: Project;
    /** By its note; empty for all of them. */
    onChoose: (path: string) => void;
}

/** A long list kept to one project, from the column beside it. */
export const SideProjects: FC<ProjectFilterProps> = ({ counts, all, chosen, onChoose }) => {
    const t = useTranslation();
    return (
        <section className="zenith-tside__part">
            <h3 className="zenith-tside__title">{t('tasks.projects')}</h3>
            <div className="zenith-tprojects">
                <button
                    type="button"
                    className={`zenith-tprojects__one ${chosen ? '' : 'is-on'}`}
                    aria-pressed={!chosen}
                    onClick={() => onChoose('')}
                >
                    <span>{t('tasks.projects.all')}</span>
                    <span>{all}</span>
                </button>
                {counts.map(({ project, tasks }) => (
                    <button
                        key={project.filePath}
                        type="button"
                        className={`zenith-tprojects__one ${project === chosen ? 'is-on' : ''}`}
                        aria-pressed={project === chosen}
                        title={project.title}
                        onClick={() => onChoose(project === chosen ? '' : project.filePath)}
                    >
                        <span
                            className="zenith-tprojects__dot"
                            style={
                                project.color
                                    ? ({ '--project-color': project.color } as CSSProperties)
                                    : undefined
                            }
                        />
                        <span>{project.title}</span>
                        <span>{tasks}</span>
                    </button>
                ))}
            </div>
        </section>
    );
};

/** The same choice where there is no column: a line of chips over the list. */
export const ProjectChips: FC<ProjectFilterProps> = ({ counts, all, chosen, onChoose }) => {
    const t = useTranslation();
    return (
        <div className="zenith-tprojects is-chips" role="group" aria-label={t('tasks.projects')}>
            {[{ project: undefined, tasks: all }, ...counts].map(({ project, tasks }) => (
                <button
                    key={project?.filePath ?? ''}
                    type="button"
                    className={`zenith-chip ${project === chosen ? 'is-accent' : ''}`}
                    aria-pressed={project === chosen}
                    onClick={() => onChoose(project?.filePath ?? '')}
                >
                    <span className="zenith-chip__text">
                        {project?.title ?? t('tasks.tab.all')} {tasks}
                    </span>
                </button>
            ))}
        </div>
    );
};
