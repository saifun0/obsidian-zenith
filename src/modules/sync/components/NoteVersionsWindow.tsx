import React, { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useTranslation, type Translator } from '../../../core/i18n';
import { intlLocale } from '../../../core/i18n';
import { vaultModuleFs } from '../../../core/moduleFs';
import { openDialog } from '../../../core/openDialog';
import { FailLine } from '../../../components/shared/FailLine';
import { Modal } from '../../../components/shared/Modal';
import { ICON } from '../../../components/shared/iconSize';
import { diffNotes, joinChoices, type Choice, type NoteHunk } from '../noteDiff';
import type ZenithPlugin from '../../../main';

/** The shared lines shown on either side of a place that differs. */
const AROUND = 3;

interface Versions {
    mine: string;
    theirs: string;
    mineAt: number;
    theirsAt: number;
}

interface NoteVersionsWindowProps {
    /** The note itself, on this device. */
    path: string;
    /** The other version, kept beside it. */
    copyPath: string;
    onClose: () => void;
    /** The two are one note again. */
    onJoined?: () => void;
}

/**
 * Two versions of one note, and which of them is right in each place.
 *
 * Opened for the conflicts Zenith cannot settle by itself. Nothing is written
 * until every place has an answer; then the note takes the joined text and the
 * copy goes to the trash. Both are read again right before that, so an edit
 * made while the window stood open is never written over.
 */
export const NoteVersionsWindow: React.FC<NoteVersionsWindowProps> = ({
    path,
    copyPath,
    onClose,
    onJoined,
}) => {
    const t = useTranslation();
    const { app } = useApp();
    const fs = useMemo(() => vaultModuleFs(app.vault.adapter), [app]);

    const [versions, setVersions] = useState<Versions | null>(null);
    const [choices, setChoices] = useState<ReadonlyMap<number, Choice>>(new Map());
    const [fail, setFail] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const read = async (): Promise<Versions> => {
        const [mine, theirs, a, b] = await Promise.all([
            fs.read(path),
            fs.read(copyPath),
            fs.stat(path),
            fs.stat(copyPath),
        ]);
        return { mine, theirs, mineAt: a?.mtime ?? 0, theirsAt: b?.mtime ?? 0 };
    };

    useEffect(() => {
        let gone = false;
        read()
            .then((v) => !gone && setVersions(v))
            .catch(() => !gone && setFail('versions.unread'));
        return () => {
            gone = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the two paths are what it was opened for
    }, [path, copyPath]);

    const hunks = useMemo(
        () => (versions ? diffNotes(versions.mine, versions.theirs) : []),
        [versions]
    );
    const places = hunks.flatMap((h, i) => (h.kind === 'differ' ? [i] : []));
    const left = places.filter((i) => !choices.has(i)).length;

    const choose = (i: number, choice: Choice) => setChoices((now) => new Map(now).set(i, choice));
    const takeAll = (choice: Choice) =>
        setChoices(new Map(places.map((i): [number, Choice] => [i, choice])));

    const join = async () => {
        if (!versions || left > 0) return;
        const text = joinChoices(hunks, choices, versions.mine);
        if (text === null) return;
        setBusy(true);
        setFail(null);
        try {
            const now = await read();
            if (now.mine !== versions.mine || now.theirs !== versions.theirs) {
                setVersions(now);
                setChoices(new Map());
                setFail('versions.changed');
                return;
            }
            if (text !== now.mine) await fs.write(path, text);
            await fs.trashFile(copyPath);
            onJoined?.();
            onClose();
        } catch {
            setFail('versions.unwritten');
        } finally {
            setBusy(false);
        }
    };

    const names: Record<'mine' | 'theirs', string> = {
        mine: named(t, 'versions.mine', versions?.mineAt ?? 0),
        theirs: named(t, 'versions.theirs', versions?.theirsAt ?? 0),
    };

    return (
        <Modal
            title={t('versions.title')}
            size="lg"
            className="zenith-versions"
            quietStart
            onClose={onClose}
            footer={
                <>
                    {left > 0 && (
                        <span className="zenith-dialog__aside">
                            {t('versions.left', { count: String(left) })}
                        </span>
                    )}
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost"
                        onClick={onClose}
                    >
                        {t('versions.later')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--cta"
                        disabled={!versions || left > 0 || busy}
                        onClick={() => void join()}
                    >
                        {t('versions.join')}
                    </button>
                </>
            }
        >
            <p className="zenith-dialog__sub">
                {path.split('/').pop()}
                {versions && `. ${t.plural('versions.places', places.length)}`}
            </p>
            {fail && <FailLine>{t(fail)}</FailLine>}
            {versions && (
                <div className="zenith-versions__sheet">
                    <div className="zenith-versions__heads">
                        {(['mine', 'theirs'] as const).map((side) => (
                            <div key={side}>
                                <b>{names[side]}</b>
                                {places.length > 0 && (
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--link"
                                        onClick={() => takeAll(side)}
                                    >
                                        {t('versions.takeAll')}
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                    {hunks.map((hunk, i) =>
                        hunk.kind === 'same' ? (
                            <Shared
                                key={i}
                                hunk={hunk}
                                first={i === 0}
                                last={i === hunks.length - 1}
                            />
                        ) : (
                            <div
                                key={i}
                                className="zenith-versions__place"
                                role="group"
                                aria-label={t('versions.title')}
                            >
                                {(['mine', 'theirs'] as const).map((side) => {
                                    const choice = choices.get(i);
                                    const on = choice === side || choice === 'both';
                                    return (
                                        <button
                                            key={side}
                                            type="button"
                                            aria-pressed={on}
                                            className={`zenith-versions__side${on ? ' is-on' : ''}${
                                                choice && !on ? ' is-off' : ''
                                            }`}
                                            onClick={() => choose(i, side)}
                                        >
                                            <small>{names[side]}</small>
                                            {hunk[side].length > 0 ? (
                                                <code>{hunk[side].join('\n') || ' '}</code>
                                            ) : (
                                                <i>{t('versions.absent')}</i>
                                            )}
                                        </button>
                                    );
                                })}
                                <button
                                    type="button"
                                    aria-pressed={choices.get(i) === 'both'}
                                    className={`zenith-chip${
                                        choices.get(i) === 'both' ? ' is-accent' : ''
                                    }`}
                                    onClick={() => choose(i, 'both')}
                                >
                                    {choices.get(i) === 'both' && <Check size={ICON.xs} />}
                                    {t('versions.both')}
                                </button>
                            </div>
                        )
                    )}
                </div>
            )}
        </Modal>
    );
};

/** What both versions say: the lines next to a difference, the rest counted. */
const Shared: React.FC<{
    hunk: Extract<NoteHunk, { kind: 'same' }>;
    first: boolean;
    last: boolean;
}> = ({ hunk, first, last }) => {
    const t = useTranslation();
    const head = first ? [] : hunk.lines.slice(0, AROUND);
    const rest = hunk.lines.slice(head.length);
    const tail = last ? [] : rest.slice(-AROUND);
    const between = rest.length - tail.length;
    // A gap of one line takes as much room as the line.
    const all = between <= 1;
    return (
        <div className="zenith-versions__same">
            {all ? (
                <code>{hunk.lines.join('\n')}</code>
            ) : (
                <>
                    {head.length > 0 && <code>{head.join('\n')}</code>}
                    <span>{t.plural('versions.lines', between)}</span>
                    {tail.length > 0 && <code>{tail.join('\n')}</code>}
                </>
            )}
        </div>
    );
};

/** "Note, 9:12": which version it is, and when it was last written. */
function named(t: Translator, key: string, at: number): string {
    if (!at) return t(key);
    const date = new Date(at);
    const today = new Date().toDateString() === date.toDateString();
    const when = today
        ? date.toLocaleTimeString(intlLocale(t.locale), { hour: 'numeric', minute: '2-digit' })
        : date.toLocaleDateString(intlLocale(t.locale), { day: 'numeric', month: 'short' });
    return `${t(key)}, ${when}`;
}

export function openNoteVersions(
    plugin: ZenithPlugin,
    path: string,
    copyPath: string,
    onJoined?: () => void
): void {
    openDialog(plugin, (close) => (
        <NoteVersionsWindow path={path} copyPath={copyPath} onClose={close} onJoined={onJoined} />
    ));
}
