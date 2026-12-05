import { QuickAddTaskModal } from './QuickAddTaskModal';
import type ZenithPlugin from '../../main';
import { translateNow } from '../../core/i18n';
import { useZenithStore } from '../../store';

/**
 * Register the global "Quick add task" command in the command palette.
 *
 * Available regardless of which view is active, so a task can be captured from
 * anywhere. The modal writes to today's daily note or the configured tasks
 * folder (see `resolveTaskTarget`); the DataService reacts to the file change
 * and refreshes the store.
 */
export function registerQuickAddTaskCommand(plugin: ZenithPlugin): void {
    plugin.addCommand({
        id: 'quick-add-task',
        name: translateNow('command.quick-add-task'),
        // Offered only while the Tasks module is on: registered by the plugin
        // so the hotkey survives the switch, it went on adding tasks with the
        // module off.
        checkCallback: (checking) => {
            if (!useZenithStore.getState().loadedModuleIds.includes('tasks')) return false;
            if (!checking) new QuickAddTaskModal(plugin.app, plugin).open();
            return true;
        },
    });
    // Registered by the plugin rather than the module, so that it outlives the
    // module's switch, but it is a tasks command: Search lists it with them.
    plugin.moduleManager.getLedger().markCommand('tasks', 'quick-add-task');
}
