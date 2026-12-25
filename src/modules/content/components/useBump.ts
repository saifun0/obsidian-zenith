import { useCallback } from 'react';
import { Notice } from 'obsidian';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { useZenithStore } from '../../../store';
import { bumpProgress } from '../services/contentActions';

/** "One more episode", wherever it is pressed; nothing where there is no more. */
export function useBump(
    item: ContentItem,
    type: ContentTypeConfig,
    onDone?: (item: ContentItem) => void
): (() => void) | undefined {
    const { app } = useApp();
    const t = useTranslation();
    const quickOn = useFeature('content.quickIncrement');
    const patchContentItem = useZenithStore((s) => s.patchContentItem);
    const bump = useCallback(() => {
        void (async () => {
            try {
                const patch = await bumpProgress(app, item, 1);
                if (!patch) return;
                if (patch.status === 'completed') onDone?.(item);
                patchContentItem(item.id, patch);
            } catch (err) {
                console.error('Zenith: content action failed:', err);
                new Notice(t('content.error.progress'));
            }
        })();
    }, [app, item, onDone, patchContentItem, t]);
    const can =
        quickOn &&
        type.fields.includes('progress') &&
        item.status === 'in-progress' &&
        (!item.progressTotal || (item.progressCurrent ?? 0) < item.progressTotal);
    return can ? bump : undefined;
}
