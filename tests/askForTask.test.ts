import { describe, expect, it } from 'vitest';
import { useZenithStore } from '../src/store';
import { askForTask } from '../src/modules/tasks/services/taskViewState';

describe('asking the list for a task', () => {
    it('unfolds the task and leaves the request for the list to answer', () => {
        askForTask({ filePath: 'Inbox.md', title: 'Pack the books' });
        const state = useZenithStore.getState();
        expect(state.taskFocus).toBe('Inbox.md::Pack the books');
        expect(state.settings.taskView.open?.[0]).toBe('Inbox.md::Pack the books');
        state.setTaskFocus(null);
    });
});
