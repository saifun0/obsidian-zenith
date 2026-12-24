import React, { useId } from 'react';
import { Box, Settings2 } from 'lucide-react';
import { DynamicIcon } from '../shared/DynamicIcon';
import { useTranslation } from '../../core/i18n';

import { ICON } from '../shared/iconSize';
interface CheckboxCardProps {
    title: string;
    /** Said on hover and to a screen reader: the names carry the list. */
    description: string;
    iconName?: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** When provided, renders a settings (gear) button that calls this. */
    onSettings?: () => void;
}

/** A module: its icon and name, a way into its settings, and the switch. */
export const CheckboxCard: React.FC<CheckboxCardProps> = ({
    title,
    description,
    iconName,
    checked,
    onChange,
    onSettings,
}) => {
    const t = useTranslation();
    const id = useId();

    return (
        <div className={`zenith-checkbox-card ${checked ? 'is-checked' : ''}`}>
            <label className="zenith-checkbox-card__name" htmlFor={id} title={description}>
                <DynamicIcon
                    name={iconName ?? ''}
                    fallback={Box}
                    size={ICON.lg}
                    className="zenith-checkbox-card__icon"
                />
                {title}
            </label>
            {onSettings && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                    aria-label={t('checkboxCard.settings', { name: title })}
                    title={t('checkboxCard.settings', { name: title })}
                    onClick={onSettings}
                >
                    <Settings2 size={ICON.md} />
                </button>
            )}
            <span className="zenith-settings__toggle-label">
                <input
                    type="checkbox"
                    id={id}
                    aria-description={description}
                    checked={checked}
                    onChange={(e) => onChange(e.target.checked)}
                />
            </span>
        </div>
    );
};
