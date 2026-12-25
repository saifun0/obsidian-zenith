import React, { useMemo, useState, type FC } from 'react';
import { AlertTriangle, CheckCircle2, Copy } from 'lucide-react';
import { Notice } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { commaList } from '../../../core/commaList';
import { ConfirmModal } from '../../../core/ConfirmModal';
import { Modal } from '../../../components/shared/Modal';
import { useZenithStore } from '../../../store';
import {
    exportSchedule,
    importSchedule,
    type ImportProblem,
    type ImportResult,
} from '../studyImport';
import { dayName, useStudySchedule } from '../useStudy';
import { copyPrompt } from './parts';

import { ICON } from '../../../components/shared/iconSize';
function problemText(p: ImportProblem, t: ReturnType<typeof useTranslation>): string {
    if (p.kind === 'not-json') return t('study.problem.not-json', { detail: p.detail });
    if (p.kind === 'no-lessons') return t('study.problem.no-lessons');
    return t(`study.problem.${p.reason}`, { n: p.index + 1 });
}

/** What Zenith understood of the text, as it is typed: how much, by day, and what it had to skip. */
const ImportPreview: FC<{ result: ImportResult }> = ({ result }) => {
    const t = useTranslation();
    const { schedule, problems } = result;
    const fatal = problems.some((p) => p.kind === 'not-json' || p.kind === 'no-lessons');
    const perDay = new Map<number, number>();
    for (const l of schedule.lessons) perDay.set(l.day, (perDay.get(l.day) ?? 0) + 1);
    return (
        <div className="zenith-study-text__preview" aria-live="polite">
            {!fatal && (
                <p className="is-good">
                    <CheckCircle2 size={ICON.sm} aria-hidden="true" />
                    {commaList(t, [
                        t('study.preview', {
                            bells: schedule.bells.length,
                            lessons: schedule.lessons.length,
                        }),
                        result.twoWeeks && t('study.preview.twoWeeks'),
                    ])}
                </p>
            )}
            {!fatal && (
                <p>
                    {commaList(
                        t,
                        [...perDay]
                            .sort((a, b) => a[0] - b[0])
                            .map(([day, count]) => `${dayName(day, t.locale, 'short')} ${count}`)
                    )}
                </p>
            )}
            {problems.slice(0, 6).map((p, i) => (
                <p key={i} className="is-problem">
                    <AlertTriangle size={ICON.sm} aria-hidden="true" />
                    {problemText(p, t)}
                </p>
            ))}
            {problems.length > 6 && <p className="is-problem">…</p>}
        </div>
    );
};

/** The timetable as text, and what was read from it underneath. */
export const ScheduleText: FC<{
    text: string;
    result: ImportResult | null;
    onChange: (text: string) => void;
}> = ({ text, result, onChange }) => {
    const t = useTranslation();
    return (
        <div className="zenith-study-text">
            <textarea
                className="zenith-input"
                value={text}
                onChange={(e) => onChange(e.target.value)}
                placeholder={t('study.importPlaceholder')}
                aria-label={t('study.jsonTitle')}
                spellCheck={false}
                autoFocus
            />
            {result && <ImportPreview result={result} />}
        </div>
    );
};

/**
 * The paste box. The timetable goes in as text — most often an AI chat's
 * answer to a photo — and what Zenith understood of it is shown underneath.
 * A line it cannot read is skipped and said so: the answer is often good but
 * for one line. Nothing is saved until "Replace", and replacing a timetable
 * that exists is asked about first.
 */
export const ImportDialog: FC<{ onClose: () => void; onDone?: () => void }> = ({
    onClose,
    onDone,
}) => {
    const t = useTranslation();
    const { app } = useApp();
    const current = useStudySchedule();
    const twoWeeks = useZenithStore((s) => s.settings.studyTwoWeeks);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const [text, setText] = useState('');
    const result = useMemo(() => (text.trim() ? importSchedule(text) : null), [text]);
    const ok = !!result && result.schedule.lessons.length > 0;

    const save = async () => {
        if (!result || !ok) return;
        if (current.lessons.length) {
            const yes = await new ConfirmModal(app, {
                title: t('study.importReplace'),
                body: t('study.importConfirm', { count: current.lessons.length }),
                confirmText: t('study.importReplace'),
                cancelText: t('study.cancel'),
            }).ask();
            if (!yes) return;
        }
        updateSettings({ studySchedule: result.schedule, studyTwoWeeks: result.twoWeeks });
        new Notice(t('study.importDone', { count: result.schedule.lessons.length }));
        (onDone ?? onClose)();
    };

    const copyCurrent = async () => {
        await navigator.clipboard.writeText(exportSchedule(current, twoWeeks));
        new Notice(t('study.copied'));
    };

    return (
        <Modal
            title={t('study.importTitle')}
            onClose={onClose}
            size="lg"
            footer={
                <>
                    <button className="zenith-btn zenith-btn--word" onClick={onClose}>
                        {t('study.cancel')}
                    </button>
                    <button
                        className="zenith-btn zenith-btn--cta"
                        onClick={() => void save()}
                        disabled={!ok}
                    >
                        {t('study.importReplace')}
                    </button>
                </>
            }
        >
            <p className="zenith-study-hint">{t('study.importHelp')}</p>
            <div className="zenith-study-actions">
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline"
                    onClick={() => void copyPrompt(t)}
                >
                    <Copy size={ICON.sm} />
                    {t('study.copyPrompt')}
                </button>
                {current.lessons.length > 0 && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        onClick={() => void copyCurrent()}
                    >
                        {t('study.exportCurrent')}
                    </button>
                )}
            </div>
            <ScheduleText text={text} result={result} onChange={setText} />
        </Modal>
    );
};
