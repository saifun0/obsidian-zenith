import React, { type FC } from 'react';
import { Plus } from 'lucide-react';
import type { CustomFieldProps } from '../schema/types';
import { intlLocale } from '../../core/i18n';

import { ICON } from '../../components/shared/iconSize';

/**
 * A corner of Zenith in the accent and the density being chosen. Drawn with
 * the tokens the views themselves use, so it answers the settings at once.
 * A picture: nothing in it can be pressed.
 */
export const LookSample: FC<CustomFieldProps> = ({ t }) => {
    const today = new Date().toLocaleDateString(intlLocale(t.locale), {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });
    return (
        <div className="zenith-look" aria-hidden="true">
            <div className="zenith-look__head">
                <span className="zenith-look__date">{today}</span>
                <span className="zenith-look__add">
                    <Plus size={ICON.sm} />
                    {t('settings.sample.add')}
                </span>
            </div>
            {(['first', 'second', 'third'] as const).map((id, i) => (
                <div key={id} className={`zenith-look__row${i === 1 ? ' is-now' : ''}`}>
                    <span className="zenith-look__time">
                        {i === 2
                            ? t('date.yesterday').toLocaleLowerCase(intlLocale(t.locale))
                            : ['9:30', '10:00'][i]}
                    </span>
                    <span className="zenith-look__box" />
                    <span>{t(`settings.sample.${id}`)}</span>
                </div>
            ))}
        </div>
    );
};
