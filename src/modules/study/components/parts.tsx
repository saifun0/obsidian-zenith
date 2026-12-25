import React, { type FC } from 'react';
import { ClipboardPaste, Clock, Copy, GraduationCap, PencilLine, X } from 'lucide-react';
import { Notice } from 'obsidian';
import { useTranslation, type Translator } from '../../../core/i18n';
import { commaList } from '../../../core/commaList';
import { timeOf, type StudyLesson } from '../studyModel';
import type { DayLesson } from '../studyTime';
import { aiPrompt } from '../studyPrompt';
import { clearStudyPreview } from '../previewClock';

import { ICON } from '../../../components/shared/iconSize';
/** A kind of class, in words. */
export function kindLabel(t: Translator, kind: StudyLesson['kind']): string {
    // Not `study.kind.other`: a key ending in `.other` reads as a plural form.
    return kind === 'other' ? t('study.kindOther') : t(`study.kind.${kind}`);
}

/** The prompt on the clipboard, and a line saying what to do with it. */
export async function copyPrompt(t: Translator): Promise<void> {
    await navigator.clipboard.writeText(aiPrompt(t.locale));
    new Notice(t('study.promptCopied'), 8000);
}

/** "lab, group 1, Ivanov" — what a lesson is, after its subject. */
export function lessonMeta(
    lesson: StudyLesson,
    t: Translator,
    opts: { teacher?: boolean; room?: boolean } = {}
): string {
    return commaList(t, [
        kindLabel(t, lesson.kind).toLocaleLowerCase(t.locale),
        !!lesson.subgroup && t('study.subgroup', { n: lesson.subgroup }),
        opts.room && lesson.room,
        opts.teacher && lesson.teacher,
    ]);
}

type RowState = 'past' | 'now' | 'next' | 'later';

/** Where a lesson stands against `now`. */
export function rowState(item: DayLesson, now: number | null, nextStart: number | null): RowState {
    if (now === null) return 'later';
    if (item.end <= now) return 'past';
    if (item.start <= now) return 'now';
    return item.start === nextStart ? 'next' : 'later';
}

/**
 * No timetable yet: the three ways to get one, the easiest first. Nothing
 * else is drawn — there is nothing else to say.
 */
export const StudySetup: FC<{
    onImport: () => void;
    onEdit: () => void;
    compact?: boolean;
}> = ({ onImport, onEdit, compact }) => {
    const t = useTranslation();
    return (
        <div className={`zenith-study-setup${compact ? ' is-compact' : ''}`}>
            <GraduationCap size={compact ? ICON.lg : 30} className="zenith-study-setup__icon" />
            <h2>{t('study.empty.title')}</h2>
            <p>{t('study.empty.body')}</p>
            <div className="zenith-study-setup__actions">
                <button type="button" className="zenith-btn zenith-btn--cta" onClick={onImport}>
                    <ClipboardPaste size={ICON.sm} />
                    {t('study.import')}
                </button>
                <button type="button" className="zenith-btn zenith-btn--outline" onClick={onEdit}>
                    <PencilLine size={ICON.sm} />
                    {t('settings.studyEdit')}
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline zenith-btn--sm zenith-study-setup__prompt"
                    onClick={() => void copyPrompt(t)}
                >
                    <Copy size={ICON.sm} />
                    {t('study.copyPrompt')}
                </button>
            </div>
        </div>
    );
};

/**
 * On the card and in the view while the debug tools' preview time is on: a
 * timetable at a made-up hour must not pass for the real one. A tap goes back
 * to the real time.
 */
export const PreviewBadge: FC<{ now: number }> = ({ now }) => {
    const t = useTranslation();
    const time = timeOf(now);
    return (
        <button
            type="button"
            className="zenith-study__preview"
            onClick={clearStudyPreview}
            title={`${t('study.preview.badge')} · ${t('study.preview.reset')}`}
            aria-label={`${t('study.preview.badge')} ${time}. ${t('study.preview.reset')}`}
        >
            <Clock size={ICON.xs} aria-hidden />
            {time}
            <X size={ICON.xs} aria-hidden />
        </button>
    );
};
