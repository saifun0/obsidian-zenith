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

const SIZES = {
    sm: { button: 28, icon: ICON.md },
    md: { button: 34, icon: ICON.lg },
    // An icon this large is an illustration rather than a step of the scale.
    lg: { button: 40, icon: 24 },
} as const;

/**
 * Icon-only button with lucide-react icon, tooltip, and variant styles.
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
    const dims = SIZES[size];

    return (
        <button
            className={`zenith-icon-btn zenith-icon-btn--${variant} zenith-icon-btn--${size} ${className}`}
            onClick={onClick}
            disabled={disabled}
            aria-label={tooltip}
            title={tooltip}
            style={{ width: dims.button, height: dims.button }}
        >
            <Icon size={dims.icon} />
        </button>
    );
};
