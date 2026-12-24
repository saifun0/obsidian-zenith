import React, { useEffect, useRef, useState, type FC } from 'react';
import { DUR } from '../../core/motion';

/**
 * A figure that changes in sight: the old one goes up, the new one comes from
 * below. Still when it is first drawn, and where motion is off (`ui.css`).
 *
 * For a count beside a name. A figure that is the point of the card runs up
 * to its value instead: `useCountUp`.
 */
export const Rolling: FC<{ value: string | number; className?: string }> = ({
    value,
    className = '',
}) => {
    const text = String(value);
    const shown = useRef(text);
    const [old, setOld] = useState<string | null>(null);

    if (shown.current !== text) {
        setOld(shown.current);
        shown.current = text;
    }
    useEffect(() => {
        if (old === null) return;
        const timer = window.setTimeout(() => setOld(null), DUR.slow);
        return () => window.clearTimeout(timer);
    }, [old, text]);

    return (
        <span className={`zenith-roll ${className}`}>
            <span key={text} className={old === null ? '' : 'zenith-roll__new'}>
                {text}
            </span>
            {old !== null && (
                <span key={`old-${old}`} className="zenith-roll__old" aria-hidden="true">
                    {old}
                </span>
            )}
        </span>
    );
};

/** A sentence with its figures rolling and its words standing still. */
export function rollFigures(text: string): React.ReactNode[] {
    return text
        .split(/(\d+(?::\d+)?)/)
        .map((part, i) => (i % 2 ? <Rolling key={i} value={part} /> : part));
}
