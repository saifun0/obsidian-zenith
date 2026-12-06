import { createElement } from 'react';
import { openDialog } from '../../core/openDialog';
import { ProjectSheet } from './components/ProjectSheet';
import type { Project } from './projectsTypes';
import type ZenithPlugin from '../../main';

/**
 * Making a project, or changing one.
 *
 * Creating used to be a single click with no dialog at all: a note appeared
 * called "New project", with a deadline of today and a priority of medium
 * because those were the words in the template, and the author found out what
 * they had agreed to by reading the YAML afterwards. Everything the sheet asks
 * for was always in the file — it was just only ever answerable by hand.
 *
 * Opened from outside React — the page's button, the command palette, the
 * dashboard card, Search — so through `openDialog`, which gives the sheet a
 * root of its own. It was an Obsidian `Modal` holding the settings form; it is
 * now drawn as the task sheet is, by the same dialog shell.
 */
export function openProjectSheet(
    plugin: ZenithPlugin,
    project?: Project,
    /** A new project's name, when it was typed before the sheet opened. */
    initialTitle?: string
): void {
    openDialog(plugin, (close) =>
        createElement(ProjectSheet, { project, initialTitle, onClose: close })
    );
}
