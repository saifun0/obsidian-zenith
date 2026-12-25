import React, { type FC } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../../../components/shared/Modal';
import { Segmented } from '../../../components/shared/Segmented';
import { ICON } from '../../../components/shared/iconSize';
import { useTranslation } from '../../../core/i18n';
import type { WidgetSize } from '../grid/gridTypes';
import type { DashboardWidgetDefinition } from '../widgets';
import { MemberSettings } from './MemberSettings';

interface WidgetSettingsDialogProps {
    def: DashboardWidgetDefinition;
    instanceId: string;
    title: string;
    size: WidgetSize;
    sizes: readonly WidgetSize[];
    onResize: (size: WidgetSize) => void;
    onRemove: () => void;
    /** Open the settings page of the module the widget is from, when it has one. */
    onModuleSettings?: () => void;
    onClose: () => void;
}

/**
 * One card's settings: its name, what the widget itself asks, its width, and
 * the way off the board.
 *
 * They belong to this card rather than to the widget, which is why they are
 * not on a module's settings page: that page cannot say which of three
 * pictures is meant.
 */
export const WidgetSettingsDialog: FC<WidgetSettingsDialogProps> = ({
    def,
    instanceId,
    title,
    size,
    sizes,
    onResize,
    onRemove,
    onModuleSettings,
    onClose,
}) => {
    const t = useTranslation();
    return (
        <Modal
            size="sm"
            title={title}
            onClose={onClose}
            quietStart
            className="zenith-widget-settings"
            footer={
                <>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--danger zenith-widget-settings__remove"
                        onClick={() => {
                            onClose();
                            onRemove();
                        }}
                    >
                        <Trash2 size={ICON.sm} />
                        {t('common.remove')}
                    </button>
                    {onModuleSettings && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost"
                            onClick={() => {
                                onClose();
                                onModuleSettings();
                            }}
                        >
                            {t('dashboard.widget.moduleSettings')}
                        </button>
                    )}
                    <button type="button" className="zenith-btn zenith-btn--cta" onClick={onClose}>
                        {t('dashboard.doneEditing')}
                    </button>
                </>
            }
        >
            <MemberSettings def={def} instanceId={instanceId} />
            {sizes.length > 1 && (
                <div className="zenith-widget-settings__row">
                    <span className="zenith-widget-settings__label">
                        {t('dashboard.widget.preset')}
                    </span>
                    <Segmented
                        label={t('dashboard.widget.preset')}
                        value={size}
                        onChange={onResize}
                        options={sizes.map((id) => ({
                            id,
                            label: t(`dashboard.widget.size.${id}`),
                        }))}
                    />
                </div>
            )}
        </Modal>
    );
};
