import React, { type ReactNode } from 'react';

interface SegmentedProps<T extends string> {
    options: ReadonlyArray<{ id: T; label: ReactNode }>;
    value: T;
    onChange: (id: T) => void;
    /** What is being chosen, for a screen reader. */
    label: string;
}

/**
 * Two to five faces of one thing, side by side in a box, the chosen one
 * raised. For the page's own sections use the word tabs; this is for how one
 * of them is drawn — and for the sections on a phone, where a finger needs a
 * box to land in.
 */
export function Segmented<T extends string>({
    options,
    value,
    onChange,
    label,
}: SegmentedProps<T>): React.JSX.Element {
    return (
        <div className="zenith-boxtabs" role="group" aria-label={label}>
            {options.map((option) => (
                <button
                    key={option.id}
                    type="button"
                    className={`zenith-boxtabs__tab ${option.id === value ? 'is-on' : ''}`}
                    aria-pressed={option.id === value}
                    onClick={() => option.id !== value && onChange(option.id)}
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
}
