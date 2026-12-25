import React, { useEffect, useRef, useState, type FC } from 'react';
import { useTranslation } from '../../../core/i18n';

interface DayNoteProps {
    /** What the day has written, trimmed of its scaffolding. */
    prose: string;
    onOpen: () => void;
    /** Adds a paragraph to the note; false when it could not. */
    onWrite: (text: string) => Promise<boolean>;
}

/**
 * The day in words, and a line to add to them without leaving the page.
 *
 * Enter writes it, Shift+Enter goes to a new line, Escape puts it away. Left
 * with something in it, it is written too: a thought half-kept is not lost to
 * a tap elsewhere.
 */
export const DayNote: FC<DayNoteProps> = ({ prose, onOpen, onWrite }) => {
    const t = useTranslation();
    const [text, setText] = useState<string | null>(null);
    const busy = useRef(false);
    const field = useRef<HTMLTextAreaElement>(null);
    const writing = text !== null;

    useEffect(() => {
        if (writing) field.current?.focus();
    }, [writing]);

    const save = async () => {
        const said = text?.trim();
        if (busy.current) return;
        if (!said) {
            setText(null);
            return;
        }
        busy.current = true;
        const ok = await onWrite(said);
        busy.current = false;
        if (ok) setText(null);
    };

    return (
        <>
            {prose && (
                <p className="zenith-jday__prose" title={t('journal.openNote')} onClick={onOpen}>
                    {prose}
                </p>
            )}
            {writing ? (
                <textarea
                    ref={field}
                    className="zenith-jday__pen"
                    rows={2}
                    value={text}
                    aria-label={t('journal.write')}
                    placeholder={t(prose ? 'journal.writeMore' : 'journal.write')}
                    enterKeyHint="done"
                    onChange={(e) => setText(e.target.value)}
                    onBlur={() => void save()}
                    onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void save();
                        } else if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            setText(null);
                        }
                    }}
                />
            ) : (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-jday__more"
                    onClick={() => setText('')}
                >
                    {t(prose ? 'journal.writeMore' : 'journal.write')}
                </button>
            )}
        </>
    );
};
