import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { useListedTasks } from '../../tasks/components/useListedTasks';
import { dayState } from '../services/habitMonth';
import { leftovers } from '../services/rituals';
import { usableTrackers } from '../services/usableTrackers';

/**
 * What the day still asks for, in a sentence: "2 tasks and 2 marks left". Null
 * while `on` is false.
 */
export function useEveningLeft(on: boolean): string | null {
    const t = useTranslation();
    const listed = useListedTasks();
    const settings = useZenithStore((s) => s.settings);
    const entries = useZenithStore((s) => s.journalEntries);
    if (!on) return null;
    const today = getTodayString();
    const entry = entries.find((e) => e.date === today);
    const tasks = leftovers(listed, today, entry?.filePath).length;
    const marks = usableTrackers(settings).filter(
        (tracker) =>
            tracker.mode !== 'quit' &&
            !['done', 'rest'].includes(dayState(tracker, entry, today, today))
    ).length;
    const words = [
        tasks > 0 && t.plural('dashboard.left.tasks', tasks),
        marks > 0 && t.plural('dashboard.left.marks', marks),
    ].filter((x): x is string => !!x);
    if (words.length === 0) return t('dashboard.left.none');
    return t('dashboard.left', { what: words.join(t('dashboard.left.and')) });
}
