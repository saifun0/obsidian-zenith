import React, { useState } from 'react';
import { MapPin, Crosshair } from 'lucide-react';
import { useZenithStore } from '../../../store';
import { resolveLocale, useTranslation } from '../../../core/i18n';
import { devicePosition, reverseGeocode } from '../../../services/geocode';

import { ICON } from '../../../components/shared/iconSize';
import { PageEmpty } from '../../../components/shared/PageEmpty';
import { FailLine } from '../../../components/shared/FailLine';
import { WidgetEmpty } from '../../dashboard/components/WidgetEmpty';
/**
 * What the widget shows before it knows where you are.
 *
 * Prayer times are wrong — not approximate, wrong — without coordinates, so
 * this asks rather than guessing. The device button is offered because it is
 * one tap and needs no typing; the settings page is where the city search
 * lives, and the answer is stored so this is a one-time interruption.
 *
 * On the page it is the page's empty state; on a card, the card's.
 */
export const PrayerNoPlace: React.FC<{ card?: boolean }> = ({ card = false }) => {
    const t = useTranslation();
    const language = useZenithStore((s) => s.settings.language);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const [status, setStatus] = useState<'idle' | 'locating' | 'denied'>('idle');

    const detect = async () => {
        setStatus('locating');
        const fix = await devicePosition();
        if (!fix) {
            setStatus('denied');
            return;
        }
        const named = await reverseGeocode(fix.lat, fix.lon, resolveLocale(language));
        updateSettings({
            prayerPlace: { lat: fix.lat, lon: fix.lon, name: t('settings.place.here'), ...named },
        });
        setStatus('idle');
    };

    const button = (
        <button
            type="button"
            className={`zenith-btn zenith-btn--outline${card ? ' zenith-btn--sm' : ''}`}
            onClick={() => void detect()}
            disabled={status === 'locating'}
        >
            <Crosshair size={ICON.sm} />
            {status === 'locating' ? t('prayer.locating') : t('prayer.useDevice')}
        </button>
    );
    const denied = status === 'denied' && <FailLine>{t('prayer.denied')}</FailLine>;

    if (card) {
        return (
            <div className="zenith-prayer__empty">
                <WidgetEmpty icon={<MapPin size={ICON.sm} />}>{t('prayer.noPlace')}</WidgetEmpty>
                {button}
                {denied}
            </div>
        );
    }
    return (
        <PageEmpty lead={t('prayer.noPlace')} hint={t('prayer.noPlaceHint')}>
            {button}
            {denied}
        </PageEmpty>
    );
};
