import React, { useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { useZenithStore } from '../../store';
import type ZenithPlugin from '../../main';
import { useTranslation } from '../i18n';
import { getTodayString } from '../dateUtils';
import { openDialog } from '../openDialog';
import { DynamicIcon } from '../../components/shared/DynamicIcon';
import { Modal } from '../../components/shared/Modal';
import { ZenithMark } from '../../settings/components/ZenithMark';
import { applyProfile } from './profileActions';
import { TEMPLATES, templateProfile } from './templates';

import { ICON } from '../../components/shared/iconSize';

/** The order they are offered in: from the least to all of it. */
const ORDER = ['minimum', 'planning', 'habits', 'reading', 'study', 'prayer', 'everything'];

/** What is marked when the window opens. */
const SUGGESTED = 'planning';

/**
 * The first thing a fresh install shows: pick how you will use Zenith.
 *
 * A template is marked and then applied — there is nothing yet to lose, and
 * "put it back" is in Settings → Profiles all the same. Closing the window, or
 * skipping it, is an answer too: it is not asked again on this device.
 *
 * Only ever for a config that started empty. Anyone upgrading was already
 * using Zenith their own way, and a snapshot of that way is waiting in their
 * profiles instead.
 */
export const FirstRunWindow: FC<{ onClose: () => void }> = ({ onClose }) => {
    const t = useTranslation();
    const [picked, setPicked] = useState(SUGGESTED);

    const done = () => {
        useZenithStore.getState().updateSettings({ profilesOnboarded: true });
        onClose();
    };

    const apply = () => {
        const tpl = TEMPLATES.find((x) => x.id === picked);
        if (!tpl) return;
        const name = t(`profiles.template.${picked}`);
        applyProfile(templateProfile(tpl, name, getTodayString()), 'replace', true, name);
        new Notice(t('profiles.firstRun.done', { name }));
        done();
    };

    return (
        <Modal
            title="Zenith"
            header={null}
            closeOn="paper"
            onClose={done}
            size="lg"
            className="zenith-first-run"
            quietStart
            footer={
                <>
                    <span className="zenith-dialog__aside">{t('profiles.firstRun.files')}</span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-first-run__skip"
                        onClick={done}
                    >
                        {t('profiles.firstRun.skip')}
                    </button>
                    <button type="button" className="zenith-btn zenith-btn--cta" onClick={apply}>
                        {t('profiles.apply')}
                    </button>
                </>
            }
        >
            <header className="zenith-first-run__head">
                <ZenithMark size={56} className="zenith-first-run__mark" />
                <h1>Zenith</h1>
                <p>{t('profiles.firstRun.lead')}</p>
            </header>
            <div
                className="zenith-first-run__grid"
                role="radiogroup"
                aria-label={t('profiles.templates')}
            >
                {ORDER.map((id) => TEMPLATES.find((tpl) => tpl.id === id)).map(
                    (tpl) =>
                        tpl && (
                            <button
                                key={tpl.id}
                                type="button"
                                role="radio"
                                aria-checked={tpl.id === picked}
                                className={`zenith-first-run__card is-${tpl.id} ${tpl.id === picked ? 'is-on' : ''}`}
                                onClick={() => setPicked(tpl.id)}
                                onDoubleClick={apply}
                            >
                                <span className="zenith-first-run__dot" aria-hidden="true" />
                                <span className="zenith-first-run__glyphs" aria-hidden="true">
                                    {tpl.glyphs.map((name) => (
                                        <DynamicIcon key={name} name={name} size={ICON.md} />
                                    ))}
                                </span>
                                <span className="zenith-first-run__name">
                                    {t(`profiles.template.${tpl.id}`)}
                                </span>
                                <span className="zenith-first-run__desc">
                                    {t(`profiles.template.${tpl.id}.desc`)}
                                </span>
                            </button>
                        )
                )}
            </div>
        </Modal>
    );
};

export function openFirstRun(plugin: ZenithPlugin): void {
    openDialog(plugin, (close) => <FirstRunWindow onClose={close} />);
}
