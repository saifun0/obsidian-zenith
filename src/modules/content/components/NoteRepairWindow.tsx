import React, { useEffect, useState, type FC } from 'react';
import { TFile, parseYaml } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { openDialog } from '../../../core/openDialog';
import { openFileAtLine } from '../../../core/openInVault';
import { FailLine } from '../../../components/shared/FailLine';
import { Modal } from '../../../components/shared/Modal';
import { checkFront, type FrontError } from '../services/frontCheck';
import type ZenithPlugin from '../../../main';

/** Lines shown on either side of the wrong one. */
const AROUND = 4;

/**
 * A note whose properties do not read: which line, why, and — where there is
 * one sure way to mend it — the button that does. The note is read again on
 * the way in, so what is changed is what stands there now.
 */
const NoteRepairWindow: FC<{ path: string; onClose: () => void }> = ({ path, onClose }) => {
    const t = useTranslation();
    const { app } = useApp();
    const [text, setText] = useState<string | null>(null);
    const [error, setError] = useState<FrontError | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let gone = false;
        const file = app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) return onClose();
        void app.vault.read(file).then((now) => {
            if (gone) return;
            setText(now);
            setError(checkFront(now, parseYaml));
        });
        return () => {
            gone = true;
        };
    }, [app, path, onClose]);

    const open = () => {
        onClose();
        void openFileAtLine(app, path, (error?.line ?? 1) - 1);
    };

    const mend = async () => {
        const file = app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) return;
        let done = false;
        try {
            await app.vault.process(file, (now) => {
                const fixed = checkFront(now, parseYaml)?.fixed;
                done = fixed !== undefined;
                return fixed ?? now;
            });
        } catch (err) {
            console.error('Zenith: could not mend the note', err);
        }
        if (done) onClose();
        else setFailed(true);
    };

    const name = path.split('/').pop() ?? path;
    const lines = text?.split(/\r?\n/) ?? [];
    const from = error ? Math.max(0, error.line - 1 - AROUND) : 0;
    const to = error ? Math.min(lines.length, error.line + AROUND) : 0;

    return (
        <Modal
            title={t('repair.title')}
            size="md"
            quietStart
            onClose={onClose}
            footer={
                <>
                    <button type="button" className="zenith-btn zenith-btn--ghost" onClick={open}>
                        {t('repair.open')}
                    </button>
                    {error?.fixed !== undefined && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--cta"
                            onClick={() => void mend()}
                        >
                            {t(`repair.fix.${error.problem}`)}
                        </button>
                    )}
                </>
            }
        >
            {error && (
                <div className="zenith-repair">
                    <p className="zenith-dialog__sub">
                        {t('repair.where', { name, line: String(error.line) })}
                    </p>
                    <pre style={{ counterReset: `line ${from}` }}>
                        {lines.slice(from, to).map((line, i) => (
                            <code
                                key={i}
                                className={from + i + 1 === error.line ? 'is-wrong' : undefined}
                            >
                                {line || ' '}
                            </code>
                        ))}
                    </pre>
                    <p className="zenith-dialog__sub">
                        {t(`repair.reason.${error.problem}`)} {t('repair.whole')}
                    </p>
                    {failed && <FailLine>{t('repair.failed')}</FailLine>}
                </div>
            )}
            {text !== null && !error && <p className="zenith-dialog__sub">{t('repair.fine')}</p>}
        </Modal>
    );
};

export function openNoteRepair(plugin: ZenithPlugin, path: string): void {
    openDialog(plugin, (close) => <NoteRepairWindow path={path} onClose={close} />);
}
