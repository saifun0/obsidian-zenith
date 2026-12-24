import React, { useEffect, useState } from 'react';
import { Notice } from 'obsidian';
import { RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTranslation } from '../../core/i18n';
import { ConfirmModal } from '../../core/ConfirmModal';
import { planRestore, readBaseline, restoreFiles, type Baseline } from '../../core/testBaseline';

import { ICON } from '../../components/shared/iconSize';

/** The way back to how the test vault was. Drawn only where there is a copy to go back to. */
export const TestVaultReset: React.FC = () => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const [baseline, setBaseline] = useState<Baseline | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let gone = false;
        void readBaseline(app).then((found) => {
            if (!gone) setBaseline(found);
        });
        return () => {
            gone = true;
        };
    }, [app]);
    if (!baseline) return null;

    const reset = async () => {
        if (busy) return;
        setBusy(true);
        try {
            const plan = await planRestore(app, baseline);
            const ok = await new ConfirmModal(app, {
                title: t('settings.about.reset.ask'),
                body: t('settings.about.reset.body', {
                    write: plan.write.length,
                    trash: plan.trash.length,
                }),
                confirmText: t('settings.about.reset.confirm'),
                cancelText: t('common.cancel'),
                danger: true,
            }).ask();
            if (!ok) return;
            const settings = await restoreFiles(app, baseline, plan);
            await plugin.restartWith(settings);
        } catch (err) {
            console.error('Zenith: the test vault could not be put back:', err);
            new Notice(t('settings.about.reset.failed'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <button
            type="button"
            className="zenith-btn zenith-btn--outline"
            disabled={busy}
            onClick={() => void reset()}
        >
            <RotateCcw size={ICON.sm} />
            {t('settings.about.reset')}
        </button>
    );
};
