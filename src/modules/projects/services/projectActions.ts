import { Menu, Notice, TFile, type App } from 'obsidian';
import type React from 'react';
import type ZenithPlugin from '../../../main';
import type { Translator } from '../../../core/i18n';
import { ConfirmModal } from '../../../core/ConfirmModal';
import { fillMenu } from '../../../core/viewMenu';
import { showMenuAt } from '../../../core/menuAt';
import { PROJECT_STATUSES, type Project, type ProjectStatus } from '../projectsTypes';
import { ProjectWriter } from './projectWriter';
import { moveProjectIntoFolder, revealFolder } from './projectFolders';

/** What can be done to a project from its row and from its window, written once. */

export function openProjectNote(app: App, project: Project): void {
    void app.workspace.openLinkText(project.filePath, '', false);
}

/** The project's folder in the file tree; its note, where there is no tree to show it in. */
export function revealProject(app: App, project: Project): void {
    if (!project.folderPath || !revealFolder(app, project.folderPath))
        openProjectNote(app, project);
}

export async function setProjectStatus(
    app: App,
    t: Translator,
    project: Project,
    status: ProjectStatus
): Promise<void> {
    const file = app.vault.getAbstractFileByPath(project.filePath);
    if (!(file instanceof TFile) || status === project.status) return;
    try {
        await new ProjectWriter(app).setStatus(file, status);
    } catch (err) {
        console.error('Zenith: failed to change the project status:', err);
        new Notice(t('projects.notice.saveFailed'));
    }
}

/**
 * The project, to the trash: its folder with everything in it when it has one,
 * its note when it is a note by itself. Asked about first, and through
 * `trashFile`, which honours the vault's own "deleted files" setting.
 *
 * @returns whether it is gone.
 */
export async function deleteProject(app: App, t: Translator, project: Project): Promise<boolean> {
    const ok = await new ConfirmModal(app, {
        title: t('projects.sheet.deleteTitle', { name: project.title }),
        body: project.folderPath
            ? t('projects.sheet.deleteFolder', { name: project.folderPath })
            : t('projects.sheet.deleteNote', { name: project.filePath }),
        confirmText: t('common.delete'),
        cancelText: t('common.cancel'),
        danger: true,
    }).ask();
    if (!ok) return false;
    const target = app.vault.getAbstractFileByPath(project.folderPath ?? project.filePath);
    if (!target) return true;
    try {
        await app.fileManager.trashFile(target);
        new Notice(t('projects.notice.deleted'));
        return true;
    } catch (err) {
        console.error('Zenith: failed to delete the project:', err);
        new Notice(t('projects.notice.deleteFailed'));
        return false;
    }
}

interface MenuOptions {
    /** "Edit", on a row; the window is where it leads. */
    onEdit?: () => void;
    /** The five states, on a row; in the window they are a chip of their own. */
    statuses?: boolean;
    /** Called before what leaves the window. */
    leave?: () => void;
}

/** The project's "…". */
export function openProjectMenu(
    plugin: ZenithPlugin,
    t: Translator,
    project: Project,
    e: React.MouseEvent,
    { onEdit, statuses = false, leave }: MenuOptions = {}
): void {
    const { app } = plugin;
    const menu = new Menu();
    fillMenu(menu, [
        {
            id: 'open',
            actions: [
                ...(onEdit
                    ? [{ id: 'edit', title: t('projects.menu.edit'), icon: 'pencil', run: onEdit }]
                    : []),
                {
                    id: 'note',
                    title: t('projects.menu.open'),
                    icon: 'file-text',
                    run: () => {
                        leave?.();
                        openProjectNote(app, project);
                    },
                },
                {
                    id: 'folder',
                    title: t(
                        project.folderPath ? 'projects.menu.reveal' : 'projects.menu.toFolder'
                    ),
                    icon: project.folderPath ? 'folder-open' : 'folder-plus',
                    run: () => {
                        leave?.();
                        if (project.folderPath) revealProject(app, project);
                        else void moveProjectIntoFolder(plugin, project);
                    },
                },
            ],
        },
        {
            id: 'status',
            label: t('projects.menu.status'),
            actions: statuses
                ? PROJECT_STATUSES.map((status) => ({
                      id: status,
                      title: t(`projects.state.${status}`),
                      checked: status === project.status,
                      run: () => void setProjectStatus(app, t, project, status),
                  }))
                : [],
        },
        {
            id: 'delete',
            actions: [
                {
                    id: 'delete',
                    title: t('projects.sheet.delete'),
                    icon: 'trash-2',
                    run: () =>
                        void deleteProject(app, t, project).then((gone) => gone && leave?.()),
                },
            ],
        },
    ]);
    showMenuAt(menu, e);
}
