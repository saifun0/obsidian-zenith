import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { ICON } from './iconSize';

interface IconButtonProps {
    icon: LucideIcon;
    onClick?: () => void;
    tooltip?: string;
    size?: 'sm' | 'md' | 'lg';
    variant?: 'default' | 'ghost' | 'danger';
    disabled?: boolean;
    className?: string;
}

/** The vocabulary's own steps (ui.css): 24, 28 and 32px, each with its glyph. */
const SIZES = {
    sm: { kind: ' zenith-btn--sm', icon: ICON.sm },
    md: { kind: ' zenith-btn--md', icon: ICON.md },
    lg: { kind: '', icon: ICON.lg },
} as const;

/** "default" is the one meant to look like a control rather than a glyph. */
const VARIANTS = {
    default: 'zenith-btn--outline',
    ghost: 'zenith-btn--ghost',
    danger: 'zenith-btn--danger',
} as const;

/**
 * Icon-only button with a lucide-react icon and a tooltip: a `zenith-btn`
 * glyph, so it is drawn by the same rules as every other one.
 */
export const IconButton: React.FC<IconButtonProps> = ({
    icon: Icon,
    onClick,
    tooltip,
    size = 'md',
    variant = 'default',
    disabled = false,
    className = '',
}) => {
    const step = SIZES[size];

    return (
        <button
            type="button"
            className={`zenith-btn ${VARIANTS[variant]} zenith-btn--icon${step.kind} ${className}`}
            onClick={onClick}
            disabled={disabled}
            aria-label={tooltip}
            title={tooltip}
        >
            <Icon size={step.icon} />
        </button>
    );
};
