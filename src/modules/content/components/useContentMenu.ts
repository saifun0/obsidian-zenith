import React from 'react';
import { Menu, Notice } from 'obsidian';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import type { ContentStatus } from '../../../core/constants';
import { useApp } from '../../../context/AppContext';
import { confirmDelete } from '../../../core/ConfirmModal';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { openFileAtLine } from '../../../core/openInVault';
import {
    bumpProgress,
    deleteItems,
    setItemFavorite,
    setItemsSeries,
    setItemStatus,
} from '../services/contentActions';
import { featureEnabled } from '../../../core/features';
import { askSeriesName } from './seriesPrompt';
import { shortUnit } from '../services/progress';
import { STATUS_ORDER, statusLabel } from '../contentLabels';
import { showMenuAt } from '../../../core/menuAt';

const STATUS_ICON: Record<ContentStatus, string> = {
    backlog: 'inbox',
    'in-progress': 'play',
    'on-hold': 'pause',
    completed: 'check',
    dropped: 'x',
};

/**
 * The right-click menu shared by every representation of a library item.
 *
 * Poster tiles and the "Continue" shelf render differently but mean the same
 * thing, so the same gesture has to offer the same actions on both. Keeping the
 * menu here rather than inside one card component is what makes that true by
 * construction instead of by remembering to update two copies.
 */
export function useContentMenu(
    item: ContentItem,
    type: ContentTypeConfig,
    onOpen: (item: ContentItem) => void
): (e: React.MouseEvent) => void {
    const { app } = useApp();
    const t = useTranslation();
    const patchContentItem = useZenithStore((s) => s.patchContentItem);

    const run = async (fn: () => Promise<unknown>, errorKey: string) => {
        try {
            await fn();
        } catch (err) {
            console.error('Zenith: content action failed:', err);
            new Notice(t(errorKey));
        }
    };

    return (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();

        const tracksProgress = type.fields.includes('progress');
        const current = item.progressCurrent ?? 0;
        const total = item.progressTotal;
        const canBump = tracksProgress && item.status === 'in-progress' && (!total || current < total);

        const changeStatus = (next: ContentStatus) =>
            void run(async () => {
                const patch = await setItemStatus(app, item, next);
                patchContentItem(item.id, patch);
            }, 'content.error.status');

        const bump = (delta: number) =>
            void run(async () => {
                const patch = await bumpProgress(app, item, delta);
                if (patch) patchContentItem(item.id, patch);
            }, 'content.error.progress');

        const menu = new Menu();

        for (const s of STATUS_ORDER) {
            menu.addItem((mi) =>
                mi
                    .setTitle(statusLabel(t, s, item.type))
                    .setIcon(STATUS_ICON[s])
                    .setChecked(item.status === s)
                    .onClick(() => changeStatus(s))
            );
        }

        menu.addSeparator();
        menu.addItem((mi) =>
            mi
                .setTitle(t(item.favorite ? 'content.favorite.remove' : 'content.favorite.add'))
                .setIcon('heart')
                .onClick(() =>
                    void run(async () => {
                        patchContentItem(item.id, await setItemFavorite(app, item, !item.favorite));
                    }, 'content.error.status')
                )
        );

        if (featureEnabled(useZenithStore.getState().settings, 'content.series')) {
            menu.addItem((mi) =>
                mi
                    .setTitle(t('content.series.putIn'))
                    .setIcon('layers')
                    .onClick(() =>
                        void run(async () => {
                            const name = await askSeriesName(app, t, item.series ?? '');
                            if (name) await setItemsSeries(app, [item], name);
                        }, 'content.error.series')
                    )
            );
            if (item.series) {
                menu.addItem((mi) =>
                    mi
                        .setTitle(t('content.series.remove'))
                        .setIcon('unlink')
                        .onClick(() =>
                            void run(() => setItemsSeries(app, [item], undefined), 'content.error.series')
                        )
                );
            }
        }

        if (tracksProgress) {
            menu.addSeparator();
            if (canBump) {
                menu.addItem((mi) =>
                    mi
                        .setTitle(t('content.card.plusOne', { unit: shortUnit(type.progressUnit) }))
                        .setIcon('plus')
                        .onClick(() => bump(1))
                );
            }
            if (current > 0) {
                menu.addItem((mi) =>
                    mi
                        .setTitle(t('content.card.minusOne', { unit: shortUnit(type.progressUnit) }))
                        .setIcon('minus')
                        .onClick(() => bump(-1))
                );
            }
        }

        menu.addSeparator();
        menu.addItem((mi) =>
            mi
                .setTitle(t('content.detail.openDetails'))
                .setIcon('panel-right-open')
                .onClick(() => onOpen(item))
        );
        menu.addItem((mi) =>
            mi
                .setTitle(t('common.openNote'))
                .setIcon('file-text')
                .onClick(() => void openFileAtLine(app, item.filePath))
        );
        menu.addSeparator();
        menu.addItem((mi) =>
            mi
                .setTitle(t('common.delete'))
                .setIcon('trash-2')
                .onClick(() =>
                    void run(async () => {
                        const question = t('content.detail.deleteConfirm', { title: item.title });
                        if (!(await confirmDelete(app, question))) return;
                        if (!(await deleteItems(app, [item]))) new Notice(t('content.error.delete'));
                    }, 'content.error.delete')
                )
        );

        showMenuAt(menu, e);
    };
}
