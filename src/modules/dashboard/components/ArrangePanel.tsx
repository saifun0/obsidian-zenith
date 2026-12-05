import React, { type FC } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../../core/i18n';

import { ICON } from '../../../components/shared/iconSize';

interface ArrangePanelProps {
    onClose: () => void;
    /** The gallery of widgets. */
    children: React.ReactNode;
}

/**
 * What arranging needs that is not the board itself — the gallery of widgets —
 * in a panel beside it.
 *
 * It used to be a bar under the board, which is the one place a board being
 * arranged cannot be seen from: adding a widget meant scrolling down to the
 * gallery and back up to find where it had landed. Beside the board, the panel
 * and the thing it changes are on screen together.
 */
export const ArrangePanel: FC<ArrangePanelProps> = ({ onClose, children }) => {
    const t = useTranslation();
    return (
        <aside className="zenith-arrange" aria-label={t('dashboard.panel')}>
            <div className="zenith-arrange__head">
                <span className="zenith-arrange__title">{t('dashboard.widgets')}</span>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-arrange__close"
                    onClick={onClose}
                    aria-label={t('common.close')}
                    title={t('common.close')}
                >
                    <X size={ICON.sm} />
                </button>
            </div>
            <div className="zenith-arrange__body">{children}</div>
        </aside>
    );
};
