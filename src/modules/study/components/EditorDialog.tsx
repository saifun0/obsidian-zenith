import React, { useMemo, useState, type FC } from 'react';
import { AlertTriangle, Check, Copy, Pencil, Plus, X } from 'lucide-react';
import { Notice } from 'obsidian';
import { useTranslation } from '../../../core/i18n';
import { commaList } from '../../../core/commaList';
import { Modal } from '../../../components/shared/Modal';
import { Segmented } from '../../../components/shared/Segmented';
import { Switch } from '../../../components/shared/Switch';
import { TimeField } from '../../../components/ui/fields';
import { ICON } from '../../../components/shared/iconSize';
import { useZenithStore } from '../../../store';
import {
    bellPlan,
    conflicts,
    copyDayToWeek,
    generateBells,
    lessonTimes,
    minutesOf,
    newLessonId,
    normalizeSchedule,
    timeOf,
    type StudyBell,
    type StudyLesson,
    type StudySchedule,
} from '../studyModel';
import { exportSchedule, importSchedule } from '../studyImport';
import { isoDay, weekOfCycle } from '../studyTime';
import { dayName, useStudyNow, useStudyOptions, useStudySchedule, weekName } from '../useStudy';
import { copyPrompt, lessonMeta } from './parts';
import { LessonForm } from './LessonForm';
import { ImportDialog, ScheduleText } from './ImportDialog';

export type EditorTab = 'lessons' | 'bells' | 'text';

const sortKey = (l: StudyLesson, bells: readonly StudyBell[]) =>
    lessonTimes(l, bells)?.start ?? 24 * 60;

/**
 * The timetable by hand: a day at a time, its classes as lines that open into
 * a form where they stand; the bells; and the whole of it as text. It all
 * works on a draft, which "Save" keeps and "Cancel" drops.
 */
export const EditorDialog: FC<{
    onClose: () => void;
    focusLessonId?: string;
    startTab?: EditorTab;
}> = ({ onClose, focusLessonId, startTab }) => {
    const t = useTranslation();
    const saved = useStudySchedule();
    const opts = useStudyOptions();
    const weekStyle = useZenithStore((s) => s.settings.studyWeekNames);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const { today } = useStudyNow();

    const focused = saved.lessons.find((l) => l.id === focusLessonId);
    const [draft, setDraft] = useState<StudySchedule>(() => structuredClone(saved));
    const [twoWeeks, setTwoWeeks] = useState(opts.twoWeeks);
    const [week, setWeek] = useState<1 | 2>(focused?.week || weekOfCycle(today, opts));
    const [tab, setTab] = useState<EditorTab>(
        startTab ?? (saved.bells.length || saved.lessons.length ? 'lessons' : 'bells')
    );
    const [day, setDay] = useState(focused?.day ?? isoDay(today));
    const [open, setOpen] = useState<string | null>(focusLessonId ?? null);
    /** A class just added: leaving its form empty takes it away again. */
    const [fresh, setFresh] = useState<string | null>(null);
    const [pasting, setPasting] = useState(false);
    const [text, setText] = useState(() => exportSchedule(saved, opts.twoWeeks));
    const read = useMemo(() => (text.trim() ? importSchedule(text) : null), [text]);
    // A hand edit must not lose a class to a typo: while any line would be
    // skipped the text is not taken.
    const textBad = tab === 'text' && (!read || read.problems.length > 0);

    const unique = (values: Array<string | undefined>) =>
        [...new Set(values.filter((v): v is string => !!v))].sort();
    const subjects = useMemo(() => unique(draft.lessons.map((l) => l.subject)), [draft]);
    const teachers = useMemo(() => unique(draft.lessons.map((l) => l.teacher)), [draft]);
    const clashes = useMemo(() => conflicts(normalizeSchedule(draft)).length, [draft]);
    const untimed = draft.lessons.filter(
        (l) => l.subject.trim() && !lessonTimes(l, draft.bells)
    ).length;

    const patchLesson = (id: string, patch: Partial<StudyLesson>) =>
        setDraft((d) => ({
            ...d,
            lessons: d.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        }));
    const removeLesson = (id: string) =>
        setDraft((d) => ({ ...d, lessons: d.lessons.filter((l) => l.id !== id) }));

    const openLesson = (id: string | null) => {
        // Moved on without naming the new class: it was not wanted.
        if (fresh && fresh !== id && !draft.lessons.find((l) => l.id === fresh)?.subject.trim())
            removeLesson(fresh);
        if (fresh !== id) setFresh(null);
        setOpen(id);
    };

    const goTo = (next: EditorTab) => {
        if (next === tab) return;
        openLesson(null);
        if (next === 'text') setText(exportSchedule(draft, twoWeeks));
        setTab(next);
    };

    const editText = (value: string) => {
        setText(value);
        const result = value.trim() ? importSchedule(value) : null;
        if (!result || result.problems.length > 0) return;
        setDraft(result.schedule);
        setTwoWeeks(result.twoWeeks);
    };

    const dayLessons = draft.lessons
        .filter((l) => l.day === day && (!twoWeeks || l.week === 0 || l.week === week))
        .sort((a, b) => sortKey(a, draft.bells) - sortKey(b, draft.bells) || a.week - b.week);
    const copies = twoWeeks ? copyDayToWeek(draft, day, week) : [];

    const addLesson = () => {
        openLesson(null);
        const taken = new Set(dayLessons.map((l) => l.n));
        const n =
            draft.bells.find((b) => !taken.has(b.n))?.n ?? draft.bells[draft.bells.length - 1]?.n;
        const lesson: StudyLesson = {
            id: newLessonId(),
            day,
            n,
            start: n === undefined ? '09:00' : undefined,
            end: n === undefined ? '10:30' : undefined,
            week: twoWeeks ? week : 0,
            subject: '',
            kind: 'lecture',
        };
        setDraft((d) => ({ ...d, lessons: [...d.lessons, lesson] }));
        setFresh(lesson.id);
        setOpen(lesson.id);
    };

    const save = () => {
        const clean = normalizeSchedule(draft);
        updateSettings({ studySchedule: clean, studyTwoWeeks: twoWeeks });
        new Notice(t('study.importDone', { count: clean.lessons.length }));
        onClose();
    };

    const title = t('study.editorTitle');
    const first = draft.bells[0];
    const last = draft.bells[draft.bells.length - 1];
    const summary =
        tab === 'bells' && first
            ? commaList(t, [
                  t.plural('study.bellCount', draft.bells.length),
                  `${first.start}–${last.end}`,
              ])
            : t.plural(twoWeeks ? 'study.editorCount.two' : 'study.dayCount', draft.lessons.length);

    return (
        <Modal
            title={title}
            onClose={onClose}
            size="lg"
            className="zenith-ttask-dialog zenith-study-editor"
            quietStart
            header={
                <div className="zenith-tsheet__bar">
                    <h2 className="zenith-tsheet__bartitle">{title}</h2>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--cta zenith-btn--icon zenith-tsheet__check"
                        onClick={save}
                        disabled={textBad}
                        aria-label={t('study.save')}
                    >
                        <Check size={ICON.lg} />
                    </button>
                </div>
            }
            footer={
                <>
                    <button className="zenith-btn zenith-btn--word" onClick={onClose}>
                        {t('study.cancel')}
                    </button>
                    <button
                        className="zenith-btn zenith-btn--cta"
                        onClick={save}
                        disabled={textBad}
                    >
                        {t('study.save')}
                    </button>
                </>
            }
        >
            <div className="zenith-study-editor__head">
                <h2 className="zenith-dialog__title">{title}</h2>
                <p className="zenith-study-hint">{summary}</p>
            </div>
            <div className="zenith-study-editor__tabs">
                <div className="zenith-wordtabs" role="tablist">
                    {(['lessons', 'bells', 'text'] as const).map((id) => (
                        <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={id === tab}
                            className={`zenith-wordtabs__tab ${id === tab ? 'is-on' : ''}`}
                            onClick={() => goTo(id)}
                        >
                            {t(`study.tab.${id}`)}
                        </button>
                    ))}
                </div>
                {tab === 'lessons' && twoWeeks && (
                    <Segmented
                        value={String(week)}
                        label={t('study.field.week')}
                        options={[
                            { id: '1', label: weekName(t, 1, weekStyle) },
                            { id: '2', label: weekName(t, 2, weekStyle) },
                        ]}
                        onChange={(v) => {
                            openLesson(null);
                            setWeek(v === '2' ? 2 : 1);
                        }}
                    />
                )}
            </div>

            {tab === 'lessons' && (
                <>
                    <div
                        className="zenith-study-editor__days"
                        role="group"
                        aria-label={t('study.field.day')}
                    >
                        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                            <button
                                key={d}
                                type="button"
                                className={`zenith-btn zenith-btn--ghost ${d === day ? 'is-picked' : ''}`}
                                aria-pressed={d === day}
                                aria-label={dayName(d, t.locale)}
                                onClick={() => {
                                    openLesson(null);
                                    setDay(d);
                                }}
                            >
                                {dayName(d, t.locale, 'short')}
                            </button>
                        ))}
                    </div>

                    {dayLessons.length === 0 && (
                        <p className="zenith-study-week__none">{t('study.noLessonsDay')}</p>
                    )}
                    {dayLessons.map((l) => (
                        <EditorLesson
                            key={l.id}
                            lesson={l}
                            bells={draft.bells}
                            everyWeek={twoWeeks && l.week === 0}
                            open={open === l.id}
                            fresh={fresh === l.id}
                            onOpen={(on) => openLesson(on ? l.id : null)}
                            onRemove={() => {
                                removeLesson(l.id);
                                if (open === l.id) setOpen(null);
                            }}
                        >
                            <LessonForm
                                lesson={l}
                                bells={draft.bells}
                                twoWeeks={twoWeeks}
                                subjects={subjects}
                                teachers={teachers}
                                onChange={(patch) => patchLesson(l.id, patch)}
                            />
                        </EditorLesson>
                    ))}
                    <div className="zenith-study-actions">
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            onClick={addLesson}
                        >
                            <Plus size={ICON.sm} />
                            {t('study.addLesson')}
                        </button>
                        {copies.length > 0 && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word"
                                onClick={() => {
                                    setDraft((d) => ({ ...d, lessons: [...d.lessons, ...copies] }));
                                    openLesson(null);
                                    setWeek(week === 1 ? 2 : 1);
                                }}
                            >
                                <Copy size={ICON.sm} />
                                {t('study.copyDay', {
                                    week: weekName(t, week === 1 ? 2 : 1, weekStyle),
                                })}
                            </button>
                        )}
                    </div>
                    {(clashes > 0 || untimed > 0) && (
                        <p className="zenith-study-editor__warning">
                            <AlertTriangle size={ICON.sm} aria-hidden="true" />
                            {commaList(t, [
                                clashes > 0 && t.plural('study.conflicts', clashes),
                                untimed > 0 && t.plural('study.untimed', untimed),
                            ])}
                        </p>
                    )}
                    <div className="zenith-study-editor__cycle">
                        <span>{t('study.twoWeeks')}</span>
                        <Switch
                            checked={twoWeeks}
                            onChange={setTwoWeeks}
                            label={t('study.twoWeeks')}
                        />
                    </div>
                </>
            )}
            {tab === 'bells' && (
                <BellsEditor
                    bells={draft.bells}
                    onChange={(bells) => setDraft((d) => ({ ...d, bells }))}
                    onPaste={() => setPasting(true)}
                />
            )}
            {tab === 'text' && <ScheduleText text={text} result={read} onChange={editText} />}
            {pasting && <ImportDialog onClose={() => setPasting(false)} onDone={onClose} />}
        </Modal>
    );
};

/** A class of the day: a line, or the form it opens into. */
const EditorLesson: FC<{
    lesson: StudyLesson;
    bells: readonly StudyBell[];
    everyWeek: boolean;
    open: boolean;
    fresh: boolean;
    onOpen: (open: boolean) => void;
    onRemove: () => void;
    children: React.ReactNode;
}> = ({ lesson, bells, everyWeek, open, fresh, onOpen, onRemove, children }) => {
    const t = useTranslation();
    const times = lessonTimes(lesson, bells);
    if (open) {
        return (
            <div className="zenith-study-editor__form">
                {children}
                <div className="zenith-study-actions is-end">
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        onClick={onRemove}
                    >
                        {t(fresh ? 'study.cancel' : 'study.lesson.delete')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline"
                        disabled={!lesson.subject.trim()}
                        onClick={() => onOpen(false)}
                    >
                        {t(fresh ? 'study.addShort' : 'study.done')}
                    </button>
                </div>
            </div>
        );
    }
    return (
        <div className="zenith-study-editor__row">
            <i>{times ? `${timeOf(times.start)}–${timeOf(times.end)}` : '—'}</i>
            <button
                type="button"
                className="zenith-btn zenith-btn--word"
                onClick={() => onOpen(true)}
            >
                <b>{lesson.subject}</b>
                <span>
                    {commaList(t, [
                        lessonMeta(lesson, t, { room: true }),
                        everyWeek && t('study.week.every').toLocaleLowerCase(t.locale),
                    ])}
                </span>
            </button>
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                onClick={() => onOpen(true)}
                aria-label={`${t('study.lesson.edit')}: ${lesson.subject}`}
                title={t('study.lesson.edit')}
            >
                <Pencil size={ICON.sm} />
            </button>
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                onClick={onRemove}
                aria-label={`${t('study.lesson.delete')}: ${lesson.subject}`}
                title={t('study.lesson.delete')}
            >
                <X size={ICON.sm} />
            </button>
        </div>
    );
};

/**
 * The bells: what lays them all out at once on top — most timetables are "90
 * minutes, 10 between, a long break after the second" — then a line each, and
 * the way to have the whole timetable read off a photo.
 */
const BellsEditor: FC<{
    bells: StudyBell[];
    onChange: (bells: StudyBell[]) => void;
    onPaste: () => void;
}> = ({ bells, onChange, onPaste }) => {
    const t = useTranslation();
    const [plan, setPlan] = useState(() => bellPlan(bells));
    const same = useMemo(
        () => JSON.stringify(plan) === JSON.stringify(bellPlan(bells)) && bells.length > 0,
        [plan, bells]
    );

    const patch = (index: number, change: Partial<StudyBell>) =>
        onChange(bells.map((b, i) => (i === index ? { ...b, ...change } : b)));

    const add = () => {
        const last = bells[bells.length - 1];
        if (!last) {
            onChange([{ n: 1, start: '08:30', end: '10:00' }]);
            return;
        }
        const length = Math.max(15, minutesOf(last.end) - minutesOf(last.start));
        const start = Math.min(minutesOf(last.end) + 10, 23 * 60);
        const end = Math.min(start + length, 23 * 60 + 59);
        onChange([...bells, { n: last.n + 1, start: timeOf(start), end: timeOf(end) }]);
    };

    const num = (key: Exclude<keyof typeof plan, 'first'>, min: number, max: number) => (
        <input
            type="number"
            className="zenith-input"
            min={min}
            max={max}
            value={plan[key]}
            onChange={(e) =>
                setPlan({
                    ...plan,
                    [key]: Math.max(min, Math.min(max, Number(e.target.value) || min)),
                })
            }
        />
    );
    const field = (key: string, control: React.ReactNode) => (
        <label className="zenith-study-form__field">
            <span>{t(`study.generate.${key}`)}</span>
            {control}
        </label>
    );

    return (
        <div className="zenith-study-bells">
            <div className="zenith-study-bells__plan">
                {field(
                    'first',
                    <TimeField
                        value={plan.first}
                        onChange={(v) => v && setPlan({ ...plan, first: v })}
                        step={5}
                    />
                )}
                {field('length', num('length', 15, 240))}
                {field('gap', num('gap', 0, 120))}
                {field('count', num('count', 1, 12))}
                {field('long', num('longAfter', 0, 12))}
                {field('longGap', num('longGap', 0, 180))}
            </div>
            {!same && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--outline"
                    onClick={() => onChange(generateBells(plan))}
                >
                    {t('study.generate.apply')}
                </button>
            )}

            {bells.length === 0 && <p className="zenith-study-week__none">{t('study.noBells')}</p>}
            {bells.map((b, i) => {
                const next = bells[i + 1];
                const gap = next ? minutesOf(next.start) - minutesOf(b.end) : 0;
                return (
                    <div key={i} className="zenith-study-bells__row">
                        <i>{b.n}</i>
                        <TimeField
                            value={b.start}
                            onChange={(v) => v && patch(i, { start: v })}
                            step={5}
                            size="sm"
                            aria-label={t('study.field.start')}
                        />
                        <span aria-hidden="true">–</span>
                        <TimeField
                            value={b.end}
                            onChange={(v) => v && patch(i, { end: v })}
                            step={5}
                            size="sm"
                            aria-label={t('study.field.end')}
                        />
                        <small>{gap > 0 && `${gap}${t('common.minShort')}`}</small>
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                            onClick={() => onChange(bells.filter((_, j) => j !== i))}
                            aria-label={t('study.deleteLesson')}
                            title={t('study.deleteLesson')}
                        >
                            <X size={ICON.sm} />
                        </button>
                    </div>
                );
            })}
            <button type="button" className="zenith-btn zenith-btn--outline" onClick={add}>
                <Plus size={ICON.sm} />
                {t('study.addBell')}
            </button>

            <section>
                <h3>{t('study.fromPhoto')}</h3>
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
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline"
                        onClick={onPaste}
                    >
                        {t('study.pasteAnswer')}
                    </button>
                </div>
            </section>
        </div>
    );
};
