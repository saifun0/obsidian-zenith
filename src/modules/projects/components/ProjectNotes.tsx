import React, { useMemo, type FC } from 'react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import type { Project } from '../projectsTypes';

const SHOWN = 8;

/** The other notes of the project's folder, the last touched first. */
export const ProjectNotes: FC<{ project: Project; onOpen: (path: string) => void }> = ({
    project,
    onOpen,
}) => {
    const t = useTranslation();
    const { app } = useApp();
    const notes = useMemo(
        () =>
            app.vault
                .getMarkdownFiles()
                .filter(
                    (f) =>
                        f.path !== project.filePath && f.path.startsWith(`${project.folderPath}/`)
                )
                .sort((a, b) => b.stat.mtime - a.stat.mtime),
        [app, project]
    );
    if (notes.length === 0) return null;
    return (
        <section className="zenith-tsheet__section">
            <h3 className="zenith-tsheet__heading">
                {t('projects.sheet.notes')}
                <span className="zenith-tsheet__tally">{notes.length}</span>
            </h3>
            <ul className="zenith-pnotes">
                {notes.slice(0, SHOWN).map((f) => (
                    <li key={f.path}>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--flush"
                            onClick={() => onOpen(f.path)}
                        >
                            <span>{f.basename}</span>
                            <small>
                                {new Date(f.stat.mtime).toLocaleDateString(intlLocale(t.locale), {
                                    day: 'numeric',
                                    month: 'short',
                                })}
                            </small>
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
};
