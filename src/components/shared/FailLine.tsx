import React, { type FC, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '../../core/i18n';
import { ICON } from './iconSize';

/**
 * Something that should have come and did not: one line, the mark in the
 * colour of trouble, the words in the page's own, and — where trying again
 * can help — "Try again" beside them.
 *
 * There were three looks for this: a red banner in sync, red text in the
 * import dialog, a pictogram over a grey sentence and an outlined button in
 * the weather card. Read the same way everywhere, a failure is recognised
 * before it is read.
 */
export const FailLine: FC<{
    onRetry?: () => void;
    className?: string;
    children: ReactNode;
}> = ({ onRetry, className = '', children }) => {
    const t = useTranslation();
    return (
        <p className={`zenith-fail ${className}`.trim()} role="alert">
            <AlertTriangle size={ICON.sm} aria-hidden="true" />
            <span>{children}</span>
            {onRetry && (
                <button type="button" className="zenith-btn zenith-btn--link" onClick={onRetry}>
                    {t('common.tryAgain')}
                </button>
            )}
        </p>
    );
};
