import React, { type FC } from 'react';
import { Check } from 'lucide-react';
import { ICON } from './iconSize';

/** Whether something is picked, drawn. What is pressed is the row it is on. */
export const CheckMark: FC<{ on: boolean; className?: string }> = ({ on, className = '' }) => (
    <span className={`zenith-tick ${on ? 'is-on' : ''} ${className}`} aria-hidden="true">
        {on && <Check size={ICON.xs} strokeWidth={3} />}
    </span>
);
