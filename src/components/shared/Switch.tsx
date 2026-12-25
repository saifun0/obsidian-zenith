import React, { type FC } from 'react';

/** A switch: a button that says what it turns on and off. */
export const Switch: FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({
    checked,
    onChange,
    label,
}) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`zenith-switch${checked ? ' is-on' : ''}`}
        onClick={() => onChange(!checked)}
    >
        <span className="zenith-switch__knob" />
    </button>
);
