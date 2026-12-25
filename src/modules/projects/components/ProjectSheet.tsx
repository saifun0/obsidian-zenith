import React, { useMemo, useRef, useState, type FC } from 'react';
import { Notice, Platform, TFile } from 'obsidian';
import { Check, Flag, Hash, MoreHorizontal, Palette, Plus, Shapes, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { useZenithStore } from '../../../store';
import { PRIORITIES, type Priority } from '../../../core/constants';
import { getTodayString } from '../../../core/dateUtils';
import { pickIcon } from '../../../core/pickIcon';
import { ConfirmModal } from '../../../core/ConfirmModal';
import { useFeature } from '../../../core/useFeature';
import { Modal } from '../../../components/shared/Modal';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import { ColorField, DateField } from '../../../components/ui/fields';
import { StatusBox } from '../../tasks/components/taskStatusUi';
import { PROJECT_STATUSES, type Project, type ProjectStatus } from '../projectsTypes';
import { ProjectWriter, projectFileName, type ProjectInput } from '../services/projectWriter';
import { filterTasksForProject } from '../services/projectParser';
import { computeProjectStats } from '../services/projectStats';
import { openProjectMenu, openProjectNote, revealProject } from '../services/projectActions';
import { ProjectNotes } from './ProjectNotes';
import { ProjectSteps } from './ProjectSteps';
import {
    cleanSteps,
    daysBetween,
    quickDeadline,
    type DeadlineSpan,
} from '../services/projectSheet';

export interface ProjectSheetProps {
    /** The project being edited, or nothing when one is being made. */
    project?: Project;
    /** A new project's name, already typed elsewhere — "проект Ремонт" in Search. */
    initialTitle?: string;
    onClose: () => void;
}

/** Icons offered before the full picker, and the colours beside them. */
const ICON_CHOICES = [
    'layout-dashboard',
    'house',
    'image',
    'languages',
    'receipt',
    'briefcase',
    'rocket',
] as const;
const COLOR_CHOICES = [
    '#a89bff',
    '#6bb5ff',
    '#35cbbf',
    '#93c572',
    '#d9ab46',
    '#f09b52',
    '#f58b82',
    '#ec8cb9',
] as const;

const DEADLINE_SPANS: readonly DeadlineSpan[] = ['week', 'month', 'quarter'];

type Panel = 'look' | 'status' | 'priority' | 'start' | 'deadline' | 'tags' | 'taskTags';

/**
 * A project's window: its mark and its name, the time it has, what it is
 * marked with, and its steps.
 *
 * The steps of a project that exists are its tasks, live: ticked and added
 * here, they are written at once. The rest is saved with "Save". A new project
 * has its first steps written into its note with it.
 */
export const ProjectSheet: FC<ProjectSheetProps> = ({ project, initialTitle, onClose }) => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const folder = useZenithStore((s) => s.settings.projectsFolderPath);
    const projects = useZenithStore((s) => s.projects);
    const tasks = useZenithStore((s) => s.tasks);
    const linksOn = useFeature('projects.taskLinks');

    const editing = !!project;
    const today = getTodayString();

    const [title, setTitle] = useState(project?.title ?? initialTitle ?? '');
    const [description, setDescription] = useState(project?.description ?? '');
    const [status, setStatus] = useState<ProjectStatus>(project?.status ?? 'active');
    const [priority, setPriority] = useState<Priority>(project?.priority ?? 'medium');
    const [startDate, setStartDate] = useState(project?.startDate ?? '');
    const [targetDate, setTargetDate] = useState(project?.targetDate ?? '');
    const [tags, setTags] = useState<string[]>(project?.tags ?? []);
    const [taskTags, setTaskTags] = useState<string[]>(project?.taskTags ?? []);
    const [color, setColor] = useState(project?.color ?? '');
    const [icon, setIcon] = useState(project?.icon ?? '');
    const [steps, setSteps] = useState<string[]>(['']);
    const [panel, setPanel] = useState<Panel | null>(null);
    const summaryRef = useRef<HTMLInputElement>(null);
    const phone = Platform.isPhone;

    // The project as the vault has it now: its steps change under the window.
    const live = projects.find((p) => p.id === project?.id) ?? project;
    const ownTasks = useMemo(() => (live ? filterTasksForProject(live, tasks) : []), [live, tasks]);
    const stats = useMemo(() => computeProjectStats(ownTasks), [ownTasks]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const input = (): ProjectInput => ({
        title: title.trim(),
        status,
        priority,
        startDate: startDate || undefined,
        targetDate: targetDate || undefined,
        tags,
        taskTags,
        description: description.trim() || undefined,
        color: color.trim() || undefined,
        icon: icon.trim() || undefined,
    });

    // What the sheet opened with, to tell a closed sheet from a lost edit.
    const [opened] = useState(() => JSON.stringify(input()));
    const dirty = JSON.stringify(input()) !== opened || (!editing && cleanSteps(steps).length > 0);

    // Tags already in use, by how often: those projects are filed under for the
    // project's own, those tasks carry for the tags that bring tasks in.
    const projectTagPool = useMemo(() => byUse(projects.flatMap((p) => p.tags)), [projects]);
    const taskTagPool = useMemo(() => byUse(tasks.flatMap((x) => x.tags)), [tasks]);

    const fileBase = projectFileName(title, t('projects.template.title'));
    const filePath = editing
        ? project.filePath
        : [folder?.replace(/\/+$/, ''), fileBase, `${fileBase}.md`].filter(Boolean).join('/');

    // ── Writing ─────────────────────────────────────

    const submit = async () => {
        if (!title.trim()) {
            setError(t('projects.form.name.required'));
            return;
        }
        setBusy(true);
        try {
            const writer = new ProjectWriter(app);
            if (project) {
                const file = app.vault.getAbstractFileByPath(project.filePath);
                // The note can go while the sheet is open — renamed in the
                // file tree, or deleted from another device by sync.
                if (!(file instanceof TFile)) throw new Error(`gone: ${project.filePath}`);
                await writer.update(file, input());
                new Notice(t('projects.notice.saved'));
            } else {
                const file = await writer.create(folder, input(), cleanSteps(steps));
                new Notice(t('projects.notice.created'));
                // The note is the project: its fields are set, its first steps
                // are in it, and what comes next is written rather than picked.
                await app.workspace.openLinkText(file.path, '', false);
            }
            onClose();
        } catch (err) {
            console.error('Zenith: failed to save the project:', err);
            new Notice(t('projects.notice.saveFailed'));
            setBusy(false);
        }
    };

    const requestClose = async () => {
        if (!dirty || busy) {
            onClose();
            return;
        }
        const discard = await new ConfirmModal(app, {
            title: t('tasks.editor.discardTitle'),
            body: t('projects.sheet.discardBody'),
            confirmText: t('tasks.editor.discard'),
            cancelText: t('tasks.editor.keepEditing'),
        }).ask();
        if (discard) onClose();
    };

    // ── The property line ────────────────────────────

    const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));

    const finished = status === 'completed' || status === 'archived';
    /** The marks a project can have, in one line; the chosen one pressed again takes it off. */
    const lookLine = (
        <div className="zenith-psheet__look">
            <div className="zenith-psheet__icons" role="group" aria-label={t('projects.form.icon')}>
                {[
                    ...(icon && !ICON_CHOICES.includes(icon as (typeof ICON_CHOICES)[number])
                        ? [icon]
                        : []),
                    ...ICON_CHOICES,
                ]
                    .slice(0, ICON_CHOICES.length)
                    .map((name) => (
                        <button
                            key={name}
                            type="button"
                            className={`zenith-psheet__icon ${icon === name ? 'is-on' : ''}`}
                            aria-label={name}
                            aria-pressed={icon === name}
                            title={name}
                            onClick={() => setIcon(icon === name ? '' : name)}
                        >
                            <DynamicIcon name={name} size={ICON.md} />
                        </button>
                    ))}
                <button
                    type="button"
                    className="zenith-psheet__icon"
                    aria-label={t('projects.sheet.allIcons')}
                    title={t('projects.sheet.allIcons')}
                    onClick={() => pickIcon(plugin, icon || undefined, setIcon)}
                >
                    <MoreHorizontal size={ICON.md} />
                </button>
            </div>
            <div
                className="zenith-psheet__swatches"
                role="group"
                aria-label={t('projects.form.color')}
            >
                {COLOR_CHOICES.map((hex) => {
                    const on = color.toLowerCase() === hex;
                    return (
                        <button
                            key={hex}
                            type="button"
                            className={`zenith-psheet__swatch ${on ? 'is-on' : ''}`}
                            style={{ '--zp-swatch': hex } as React.CSSProperties}
                            aria-label={hex}
                            aria-pressed={on}
                            title={hex}
                            onClick={() => setColor(on ? '' : hex)}
                        />
                    );
                })}
                <ColorField
                    className="zenith-psheet__own"
                    value={color}
                    onChange={setColor}
                    title={t('projects.sheet.ownColor')}
                    aria-label={t('projects.sheet.ownColor')}
                />
            </div>
        </div>
    );

    const chip = (id: Panel, text: string, set: boolean, icon?: React.ReactNode, tone = '') => (
        <button
            key={id}
            type="button"
            className={`zenith-chip ${set ? '' : 'is-unset'} ${panel === id ? 'is-open' : ''} ${tone}`}
            aria-expanded={panel === id}
            onClick={() => toggle(id)}
        >
            {icon ?? (!set && <Plus size={ICON.sm} aria-hidden="true" />)}
            <span className="zenith-chip__text">{text}</span>
        </button>
    );

    const choice = (active: boolean, label: React.ReactNode, onPick: () => void, key: string) => (
        <button
            key={key}
            type="button"
            className={`zenith-btn zenith-btn--word zenith-tsheet__choice ${active ? 'is-on' : ''}`}
            aria-pressed={active}
            onClick={onPick}
        >
            {label}
        </button>
    );

    const renderPanel = (): React.ReactNode => {
        switch (panel) {
            case 'look':
                return lookLine;
            case 'status':
                return (
                    <div className="zenith-tsheet__choices">
                        {PROJECT_STATUSES.map((s) =>
                            choice(
                                s === status,
                                t(`projects.state.${s}`),
                                () => {
                                    setStatus(s);
                                    setPanel(null);
                                },
                                s
                            )
                        )}
                    </div>
                );
            case 'priority':
                return (
                    <div className="zenith-tsheet__choices">
                        {PRIORITIES.map((p) =>
                            choice(
                                p === priority,
                                t(`priority.${p}`),
                                () => {
                                    setPriority(p);
                                    setPanel(null);
                                },
                                p
                            )
                        )}
                    </div>
                );
            case 'start':
                return (
                    <>
                        <div className="zenith-tsheet__choices">
                            {choice(
                                startDate === today,
                                t('date.today'),
                                () => setStartDate(today),
                                'today'
                            )}
                            {startDate &&
                                choice(
                                    false,
                                    t('projects.sheet.noStart'),
                                    () => setStartDate(''),
                                    'none'
                                )}
                        </div>
                        <div className="zenith-tsheet__fields">
                            <DateField
                                className="zenith-tsheet__field"
                                aria-label={t('projects.form.startDate')}
                                value={startDate}
                                onChange={setStartDate}
                            />
                        </div>
                    </>
                );
            case 'deadline':
                return (
                    <>
                        <div className="zenith-tsheet__choices">
                            {DEADLINE_SPANS.map((span) => {
                                const date = quickDeadline(span, today, startDate || undefined);
                                return choice(
                                    targetDate === date,
                                    t(`projects.sheet.in.${span}`),
                                    () => setTargetDate(date),
                                    span
                                );
                            })}
                            {targetDate &&
                                choice(
                                    false,
                                    t('projects.sheet.noDeadline'),
                                    () => setTargetDate(''),
                                    'none'
                                )}
                        </div>
                        <div className="zenith-tsheet__fields">
                            <DateField
                                className="zenith-tsheet__field"
                                aria-label={t('projects.form.targetDate')}
                                value={targetDate}
                                onChange={setTargetDate}
                            />
                        </div>
                    </>
                );
            case 'tags':
            case 'taskTags': {
                const own = panel === 'tags';
                return (
                    <TagField
                        label={t(own ? 'projects.form.tags' : 'projects.form.taskTags')}
                        hint={own ? undefined : t('projects.form.taskTags.desc')}
                        value={own ? tags : taskTags}
                        onChange={own ? setTags : setTaskTags}
                        pool={own ? projectTagPool : taskTagPool}
                    />
                );
            }
            default:
                return null;
        }
    };

    // What is in the project's folder beside its main note: "3 notes, 2 files".
    const stuff = live
        ? [
              live.notes > 0 && t.plural('projects.card.notes', live.notes),
              live.files > 0 && t.plural('projects.card.files', live.files),
          ].filter(Boolean)
        : [];

    const footer = (
        <>
            <span className="zenith-psheet__where">
                {live
                    ? stuff.length > 0 && (
                          <button
                              type="button"
                              className="zenith-btn zenith-btn--link"
                              title={t('projects.card.reveal')}
                              onClick={() => {
                                  onClose();
                                  revealProject(app, live);
                              }}
                          >
                              {stuff.join(', ')}
                          </button>
                      )
                    : filePath}
            </span>
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-tsheet__cancel"
                onClick={() => {
                    if (live) openProjectNote(app, live);
                    void requestClose();
                }}
            >
                {t(live ? 'projects.menu.open' : 'common.cancel')}
            </button>
            <button
                type="button"
                className="zenith-btn zenith-btn--cta zenith-tsheet__save"
                onClick={() => void submit()}
                disabled={busy}
            >
                {editing ? t('common.save') : t('common.create')}
            </button>
        </>
    );

    const heading = t(editing ? 'projects.form.edit' : 'projects.form.create');
    const more = live && (
        <button
            type="button"
            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-psheet__more"
            aria-label={t('projects.menu.label')}
            title={t('projects.menu.label')}
            onClick={(e) => openProjectMenu(plugin, t, live, e, { leave: onClose })}
        >
            <MoreHorizontal size={ICON.md} />
        </button>
    );
    // On a phone the head is ✕, what this is, "…" and ✓; elsewhere the corner.
    const header = (
        <div className="zenith-psheet__bar">
            <h2 className="zenith-tsheet__bartitle">{heading}</h2>
            {more}
            <button
                type="button"
                className="zenith-btn zenith-btn--cta zenith-btn--icon zenith-tsheet__check"
                onClick={() => void submit()}
                disabled={busy}
                aria-label={t(editing ? 'common.save' : 'common.create')}
            >
                <Check size={ICON.lg} />
            </button>
        </div>
    );

    return (
        <Modal
            title={heading}
            header={header}
            onClose={() => void requestClose()}
            size="md"
            className="zenith-tsheet-dialog zenith-ttask-dialog zenith-psheet-dialog"
            // A project that exists is opened to be read first.
            quietStart={editing && phone}
            footer={footer}
        >
            <div
                className="zenith-tsheet zenith-psheet"
                // The project's colour for the whole window: its mark, its time.
                style={color ? ({ '--project-color': color } as React.CSSProperties) : undefined}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        void submit();
                    }
                }}
            >
                <div className="zenith-psheet__head">
                    <span className="zenith-psheet__mark" aria-hidden="true">
                        {icon ? (
                            <DynamicIcon name={icon} size={24} />
                        ) : title.trim() ? (
                            <span className="zenith-psheet__initial">
                                {title.trim().charAt(0).toUpperCase()}
                            </span>
                        ) : (
                            <Shapes size={24} />
                        )}
                    </span>
                    <div className="zenith-psheet__names">
                        <textarea
                            className="zenith-tsheet__title"
                            placeholder={t('projects.form.name.placeholder')}
                            aria-label={t('projects.form.name')}
                            aria-invalid={!!error}
                            value={title}
                            rows={1}
                            autoFocus={!editing}
                            onChange={(e) => {
                                setTitle(e.target.value.replace(/\n/g, ' '));
                                if (error) setError(null);
                            }}
                            onKeyDown={(e) => {
                                // A name is one line: Enter goes on to the summary.
                                if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                    e.preventDefault();
                                    summaryRef.current?.focus();
                                }
                            }}
                        />
                        <input
                            ref={summaryRef}
                            className="zenith-psheet__summary"
                            placeholder={t('projects.sheet.summary')}
                            aria-label={t('projects.form.description')}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                        />
                    </div>
                </div>
                {error && <span className="zenith-psheet__error">{error}</span>}

                {!phone && lookLine}

                <ProjectSpan
                    start={startDate}
                    target={targetDate}
                    today={today}
                    finished={finished}
                    open={panel === 'start' || panel === 'deadline' ? panel : null}
                    onOpen={toggle}
                />
                {(panel === 'start' || panel === 'deadline') && (
                    <div className="zenith-tsheet__panel" key={panel}>
                        {renderPanel()}
                    </div>
                )}

                <div
                    className="zenith-tsheet__chips"
                    role="group"
                    aria-label={t('tasks.editor.properties')}
                >
                    {chip(
                        'status',
                        t(`projects.state.${status}`),
                        true,
                        null,
                        finished || status === 'paused' ? 'is-quiet' : 'is-accent'
                    )}
                    {chip(
                        'priority',
                        priority === 'none'
                            ? t('projects.sheet.add.priority')
                            : t(`priority.${priority}`),
                        priority !== 'none',
                        <Flag size={ICON.sm} aria-hidden="true" />
                    )}
                    {phone &&
                        chip(
                            'look',
                            t('projects.sheet.look'),
                            true,
                            <Palette size={ICON.sm} aria-hidden="true" />
                        )}
                    {tags.map((tag) => (
                        <span key={tag} className="zenith-chip is-held">
                            <Hash size={ICON.sm} aria-hidden="true" />
                            <span className="zenith-chip__text">{tag.replace(/^#/, '')}</span>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-chip__out"
                                onClick={() => setTags(tags.filter((x) => x !== tag))}
                                aria-label={t('tasks.editor.removeTag', { name: tag })}
                                title={t('tasks.editor.removeTag', { name: tag })}
                            >
                                <X size={ICON.xs} />
                            </button>
                        </span>
                    ))}
                    {chip('tags', t('tasks.editor.add.tag'), false)}
                    {/* Which tags bring tasks in is a question only while
                        projects take tasks in at all. */}
                    {linksOn &&
                        chip(
                            'taskTags',
                            taskTags.length > 0
                                ? t('projects.sheet.tasksBy', {
                                      tags: taskTags
                                          .map((x) => `#${x.replace(/^#/, '')}`)
                                          .join(' '),
                                  })
                                : t('projects.sheet.add.taskTags'),
                            taskTags.length > 0
                        )}
                </div>

                {panel && panel !== 'start' && panel !== 'deadline' && (
                    <div className="zenith-tsheet__panel" key={panel}>
                        {renderPanel()}
                    </div>
                )}

                {live ? (
                    linksOn && <ProjectSteps project={live} tasks={ownTasks} stats={stats} />
                ) : (
                    <FirstSteps steps={steps} onChange={setSteps} />
                )}

                {live && phone && live.notes > 0 && (
                    <ProjectNotes
                        project={live}
                        onOpen={(path) => {
                            onClose();
                            void app.workspace.openLinkText(path, '', false);
                        }}
                    />
                )}
            </div>
        </Modal>
    );
};

/** Tags in use, the most used first. */
function byUse(all: readonly string[]): string[] {
    const counts = new Map<string, number>();
    for (const tag of all) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
}

/**
 * The time a project has: from its start to its deadline, how much of it is
 * gone, and today between the two. Either date is pressed to be changed.
 */
const ProjectSpan: FC<{
    start: string;
    target: string;
    today: string;
    finished: boolean;
    open: 'start' | 'deadline' | null;
    onOpen: (end: 'start' | 'deadline') => void;
}> = ({ start, target, today, finished, open, onOpen }) => {
    const t = useTranslation();
    const words = (iso: string) =>
        new Date(`${iso}T00:00:00`).toLocaleDateString(intlLocale(t.locale), {
            day: 'numeric',
            month: 'long',
            ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
        });
    const whole = start && target ? daysBetween(start, target) : null;
    const left = target ? daysBetween(today, target) : null;
    const backwards = whole !== null && whole < 0;
    const late = !finished && left !== null && left < 0;
    const between = backwards
        ? t('projects.sheet.backwards')
        : [
              whole !== null && t.plural('projects.due.days', whole),
              !finished &&
                  left !== null &&
                  (left < 0
                      ? t.plural('projects.due.late', -left)
                      : t.plural('projects.sheet.left', left)),
          ]
              .filter(Boolean)
              .join(', ');
    const gone =
        whole !== null && whole > 0 && left !== null
            ? Math.min(1, Math.max(0, (whole - left) / whole))
            : null;
    const end = (id: 'start' | 'deadline', iso: string) => (
        <button
            type="button"
            className={`zenith-btn zenith-btn--word zenith-pspan__end ${iso ? '' : 'is-unset'} ${open === id ? 'is-open' : ''}`}
            aria-expanded={open === id}
            onClick={() => onOpen(id)}
        >
            {iso
                ? t(id === 'start' ? 'projects.sheet.from' : 'projects.sheet.until', {
                      date: words(iso),
                  })
                : `+ ${t(`projects.sheet.add.${id}`)}`}
        </button>
    );
    return (
        <div className={`zenith-pspan ${late || backwards ? 'is-late' : ''}`}>
            {end('start', start)}
            <span className="zenith-pspan__words">{between}</span>
            {end('deadline', target)}
            {gone !== null && (
                <span className="zenith-pspan__line" aria-hidden="true">
                    <i style={{ width: `${gone * 100}%` }} />
                    {gone > 0 && gone < 1 && <b style={{ insetInlineStart: `${gone * 100}%` }} />}
                </span>
            )}
        </div>
    );
};

/** The steps a new project starts with: a line each, a pasted list a step a line. */
const FirstSteps: FC<{ steps: string[]; onChange: (steps: string[]) => void }> = ({
    steps,
    onChange,
}) => {
    const t = useTranslation();
    return (
        <section className="zenith-tsheet__section">
            <h3 className="zenith-tsheet__heading">{t('projects.sheet.steps')}</h3>
            {steps.map((step, i) => (
                <div key={i} className="zenith-tsheet__sub">
                    <StatusBox status="todo" size={ICON.sm} />
                    <input
                        className="zenith-tsheet__sub-input"
                        placeholder={t('projects.sheet.stepPlaceholder')}
                        aria-label={t('projects.sheet.steps')}
                        value={step}
                        autoFocus={i > 0 && i === steps.length - 1 && !step}
                        onChange={(e) => {
                            const next = [...steps];
                            next[i] = e.target.value;
                            onChange(next);
                        }}
                        onPaste={(e) => {
                            const text = e.clipboardData.getData('text');
                            if (!/\n/.test(text.trim())) return;
                            e.preventDefault();
                            const next = [...steps];
                            next.splice(i, step ? 0 : 1, ...cleanSteps([text]));
                            onChange(next);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                e.preventDefault();
                                const next = [...steps];
                                next.splice(i + 1, 0, '');
                                onChange(next);
                            } else if (e.key === 'Backspace' && !step && steps.length > 1) {
                                e.preventDefault();
                                onChange(steps.filter((_, j) => j !== i));
                            }
                        }}
                    />
                    {steps.length > 1 && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-tsheet__sub-remove"
                            onClick={() => onChange(steps.filter((_, j) => j !== i))}
                            aria-label={t('common.remove')}
                            title={t('common.remove')}
                        >
                            <X size={ICON.sm} />
                        </button>
                    )}
                </div>
            ))}
        </section>
    );
};

/** Tags typed or picked from those in use; a space or a comma ends one. */
const TagField: FC<{
    label: string;
    hint?: string;
    value: string[];
    onChange: (tags: string[]) => void;
    pool: readonly string[];
}> = ({ label, hint, value, onChange, pool }) => {
    const t = useTranslation();
    const [text, setText] = useState('');
    const has = (tag: string) => value.some((x) => x.replace(/^#/, '') === tag);
    const add = (raw: string) => {
        const clean = raw.replace(/^#/, '').replace(/,$/, '').trim();
        if (clean && !has(clean)) onChange([...value, clean]);
        setText('');
    };
    const q = text.trim().replace(/^#/, '').toLowerCase();
    const suggestions = pool
        .filter((tag) => !has(tag) && (!q || tag.toLowerCase().includes(q)))
        .slice(0, 8);
    return (
        <>
            <input
                className="zenith-input zenith-tsheet__field is-wide"
                placeholder={t('tasks.editor.tagPlaceholder')}
                aria-label={label}
                value={text}
                autoFocus
                // A tag typed and left is a tag, not a lost word.
                onBlur={() => text.trim() && add(text)}
                onChange={(e) => {
                    const v = e.target.value;
                    if (/[\s,]$/.test(v) && v.trim()) add(v.trim());
                    else setText(v);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && text.trim()) {
                        e.preventDefault();
                        add(text);
                    } else if (e.key === 'Backspace' && !text && value.length) {
                        onChange(value.slice(0, -1));
                    }
                }}
            />
            {(suggestions.length > 0 || (hint && value.length > 0)) && (
                <div className="zenith-tsheet__suggest" role="group" aria-label={label}>
                    {hint &&
                        value.map((tag) => (
                            <button
                                key={`on-${tag}`}
                                type="button"
                                className="zenith-tsheet__suggest-item is-on"
                                aria-label={t('tasks.editor.removeTag', { name: tag })}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => onChange(value.filter((x) => x !== tag))}
                            >
                                #{tag.replace(/^#/, '')} ✕
                            </button>
                        ))}
                    {suggestions.map((tag) => (
                        <button
                            key={tag}
                            type="button"
                            className="zenith-tsheet__suggest-item"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => add(tag)}
                        >
                            #{tag}
                        </button>
                    ))}
                </div>
            )}
            {hint && <span className="zenith-field__hint">{hint}</span>}
        </>
    );
};
