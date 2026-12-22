import React, { useMemo, useRef, useState, type FC } from 'react';
import { Notice, TFile } from 'obsidian';
import { FileText, FolderOpen, FolderPlus, Plus, Shapes, Trash2, X } from 'lucide-react';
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
import { ColorField, COLOR_PRESETS, DateField } from '../../../components/ui/fields';
import { StatusBox } from '../../tasks/components/taskStatusUi';
import { PROJECT_STATUSES, type Project, type ProjectStatus } from '../projectsTypes';
import { ProjectWriter, projectFileName, type ProjectInput } from '../services/projectWriter';
import { moveProjectIntoFolder, revealFolder } from '../services/projectFolders';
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

/**
 * Icons offered before the full picker: the kinds of thing people start
 * projects about. The rest of Lucide is one tap further, under "All icons".
 */
const ICON_CHOICES = [
    'folder',
    'rocket',
    'target',
    'flag',
    'book-open',
    'graduation-cap',
    'languages',
    'briefcase',
    'code',
    'pen-tool',
    'palette',
    'camera',
    'music',
    'house',
    'plane',
    'dumbbell',
    'heart',
    'sprout',
    'wallet',
    'gift',
] as const;

const DEADLINE_SPANS: readonly DeadlineSpan[] = ['week', 'month', 'quarter'];

type Panel = 'look' | 'status' | 'priority' | 'start' | 'deadline';

/**
 * Describing a project, drawn as the task sheet is.
 *
 * It was the settings form: thirteen rows of a label on the left and a control
 * on the right, the name a small field among the others, a preview card above
 * it that was empty until the form under it was filled in, and the icon behind
 * a second modal. The project is now the sheet's heading — its mark, its name
 * in the planner's hand, its one line under it — and what is known about it is
 * a line of words, each of which opens the one question it answers.
 *
 * Making a project is also where its first steps are written: they go into the
 * note as tasks, under the heading that makes them the project's own. Editing
 * one is where it is opened, shown in its folder, or thrown away.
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

    /**
     * The project, to the trash: its folder with everything in it when it has
     * one, its note when it is a note by itself. Through `trashFile`, which
     * honours the vault's own "deleted files" setting — the system trash or
     * `.trash` — so a slip is a restore, not a loss.
     */
    const remove = async () => {
        if (!project) return;
        const ok = await new ConfirmModal(app, {
            title: t('projects.sheet.deleteTitle', { name: project.title }),
            body: project.folderPath
                ? t('projects.sheet.deleteFolder', { name: project.folderPath })
                : t('projects.sheet.deleteNote', { name: project.filePath }),
            confirmText: t('common.delete'),
            cancelText: t('common.cancel'),
            danger: true,
        }).ask();
        if (!ok) return;
        const target = app.vault.getAbstractFileByPath(project.folderPath ?? project.filePath);
        if (!target) {
            onClose();
            return;
        }
        try {
            await app.fileManager.trashFile(target);
            new Notice(t('projects.notice.deleted'));
            onClose();
        } catch (err) {
            console.error('Zenith: failed to delete the project:', err);
            new Notice(t('projects.notice.deleteFailed'));
        }
    };

    // ── The property line ────────────────────────────

    const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
    const dateText = (iso: string) => {
        const date = new Date(`${iso}T00:00:00`);
        return date.toLocaleDateString(intlLocale(t.locale), {
            day: 'numeric',
            month: 'short',
            ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
        });
    };

    const finished = status === 'completed' || status === 'archived';
    const left = targetDate ? daysBetween(today, targetDate) : undefined;
    const deadlineText = targetDate
        ? [
              t('projects.sheet.until', { date: dateText(targetDate) }),
              !finished &&
                  left !== undefined &&
                  (left < 0
                      ? t('projects.stats.overdueDays', { count: -left })
                      : t('projects.stats.daysLeftN', { count: left })),
          ]
              .filter(Boolean)
              .join(' · ')
        : t('projects.sheet.add.deadline');

    interface Prop {
        id: Panel;
        content: React.ReactNode;
        set: boolean;
        danger?: boolean;
    }
    const props: Prop[] = [
        {
            id: 'status',
            content: (
                <span className={`zenith-project-state zenith-project-state--${status}`}>
                    {t(`projects.state.${status}`)}
                </span>
            ),
            set: true,
        },
        {
            id: 'priority',
            content:
                priority === 'none' ? (
                    t('projects.sheet.add.priority')
                ) : (
                    <span className={`zenith-project-prio zenith-project-prio--${priority}`}>
                        {t(`priority.${priority}`)}
                    </span>
                ),
            set: priority !== 'none',
        },
        {
            id: 'start',
            content: startDate
                ? t('projects.sheet.from', { date: dateText(startDate) })
                : t('projects.sheet.add.start'),
            set: !!startDate,
        },
        {
            id: 'deadline',
            content: deadlineText,
            set: !!targetDate,
            danger: !finished && left !== undefined && left < 0,
        },
    ];
    // What is set reads as a sentence first; what is not waits at the end.
    const shownProps = [...props.filter((p) => p.set), ...props.filter((p) => !p.set)];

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
                return (
                    <>
                        <div
                            className="zenith-psheet__swatches"
                            role="group"
                            aria-label={t('projects.form.color')}
                        >
                            {COLOR_PRESETS.map((hex) => (
                                <button
                                    key={hex}
                                    type="button"
                                    className={`zenith-psheet__swatch ${
                                        color.toLowerCase() === hex ? 'is-on' : ''
                                    }`}
                                    style={{ '--zp-swatch': hex } as React.CSSProperties}
                                    aria-label={hex}
                                    aria-pressed={color.toLowerCase() === hex}
                                    title={hex}
                                    onClick={() => setColor(hex)}
                                />
                            ))}
                            <ColorField
                                className="zenith-psheet__own"
                                value={color}
                                onChange={setColor}
                                title={t('projects.sheet.ownColor')}
                                aria-label={t('projects.sheet.ownColor')}
                            />
                            {color &&
                                choice(
                                    false,
                                    t('projects.sheet.noColor'),
                                    () => setColor(''),
                                    'nc'
                                )}
                        </div>
                        <div
                            className="zenith-psheet__icons"
                            role="group"
                            aria-label={t('projects.form.icon')}
                        >
                            {ICON_CHOICES.map((name) => (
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
                        </div>
                        <div className="zenith-tsheet__choices">
                            {choice(
                                false,
                                t('projects.sheet.allIcons'),
                                () => pickIcon(plugin, icon || undefined, setIcon),
                                'all'
                            )}
                            {icon &&
                                !ICON_CHOICES.includes(icon as (typeof ICON_CHOICES)[number]) &&
                                choice(
                                    true,
                                    <>
                                        <DynamicIcon name={icon} size={ICON.sm} />
                                        {icon}
                                    </>,
                                    () => pickIcon(plugin, icon, setIcon),
                                    'custom'
                                )}
                            {icon &&
                                choice(
                                    false,
                                    t('projects.form.icon.none'),
                                    () => setIcon(''),
                                    'ni'
                                )}
                        </div>
                    </>
                );
            case 'status':
                return (
                    <div className="zenith-tsheet__choices">
                        {PROJECT_STATUSES.map((s) =>
                            choice(
                                s === status,
                                <span className={`zenith-project-state zenith-project-state--${s}`}>
                                    {t(`projects.state.${s}`)}
                                </span>,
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
                                <span className={`zenith-project-prio zenith-project-prio--${p}`}>
                                    {t(`priority.${p}`)}
                                </span>,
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
                        <SpanLine start={startDate} target={targetDate} />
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
                        <SpanLine start={startDate} target={targetDate} />
                    </>
                );
            default:
                return null;
        }
    };

    const footer = (
        <>
            <span className="zenith-tsheet__keys" aria-hidden="true">
                {t('tasks.editor.saveKeys')}
            </span>
            <button
                type="button"
                className="zenith-btn zenith-btn--ghost zenith-tsheet__cancel"
                onClick={() => void requestClose()}
            >
                {t('common.cancel')}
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

    const lookStyle = color ? ({ '--project-color': color } as React.CSSProperties) : undefined;

    return (
        <Modal
            title={t(editing ? 'projects.form.edit' : 'projects.form.create')}
            header={null}
            closeOn="paper"
            onClose={() => void requestClose()}
            size="md"
            className="zenith-tsheet-dialog zenith-psheet-dialog"
            footer={footer}
        >
            <div
                className="zenith-tsheet zenith-psheet"
                // The project's colour for the whole sheet: the mark and the
                // chosen icon in the panel are drawn in it.
                style={lookStyle}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        void submit();
                    }
                }}
            >
                <span className="zenith-tsheet__kicker">
                    {t(editing ? 'projects.form.edit' : 'projects.form.create')}
                </span>

                {/* The project as its card will show it: the mark, the name,
                    the line under it. The mark opens the colours and icons. */}
                <div className="zenith-psheet__head">
                    <button
                        type="button"
                        className={`zenith-psheet__mark ${color ? 'has-color' : ''} ${
                            panel === 'look' ? 'is-open' : ''
                        }`}
                        aria-expanded={panel === 'look'}
                        aria-label={t('projects.sheet.look')}
                        title={t('projects.sheet.look')}
                        onClick={() => toggle('look')}
                    >
                        {icon ? (
                            <DynamicIcon name={icon} size={ICON.lg} />
                        ) : title.trim() ? (
                            <span className="zenith-psheet__initial">
                                {title.trim().charAt(0).toUpperCase()}
                            </span>
                        ) : (
                            <Shapes size={ICON.lg} />
                        )}
                    </button>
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

                <div
                    className="zenith-tsheet__props"
                    role="group"
                    aria-label={t('tasks.editor.properties')}
                >
                    {shownProps.map((p, i) => (
                        <React.Fragment key={p.id}>
                            {i > 0 && p.set && (
                                <span className="zenith-tsheet__sep" aria-hidden="true">
                                    ·
                                </span>
                            )}
                            <button
                                type="button"
                                className={[
                                    'zenith-tsheet__prop',
                                    p.set ? 'is-set' : 'is-unset',
                                    panel === p.id ? 'is-open' : '',
                                    p.danger ? 'is-danger' : '',
                                ]
                                    .filter(Boolean)
                                    .join(' ')}
                                aria-expanded={panel === p.id}
                                onClick={() => toggle(p.id)}
                            >
                                {p.set ? p.content : <>+ {p.content}</>}
                            </button>
                        </React.Fragment>
                    ))}
                </div>

                {panel && (
                    <div className="zenith-tsheet__panel" key={panel}>
                        {renderPanel()}
                    </div>
                )}

                <TagLine
                    label={t('projects.form.tags')}
                    value={tags}
                    onChange={setTags}
                    pool={projectTagPool}
                />
                {/* Which tags bring tasks in is a question only while projects
                    take tasks in at all. The value is kept either way. */}
                {linksOn && (
                    <TagLine
                        label={t('projects.form.taskTags')}
                        hint={t('projects.form.taskTags.desc')}
                        value={taskTags}
                        onChange={setTaskTags}
                        pool={taskTagPool}
                    />
                )}

                {!editing && (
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
                                        setSteps(next);
                                    }}
                                    onPaste={(e) => {
                                        // A list pasted in becomes a step a line.
                                        const text = e.clipboardData.getData('text');
                                        if (!/\n/.test(text.trim())) return;
                                        e.preventDefault();
                                        const lines = cleanSteps([text]);
                                        const next = [...steps];
                                        next.splice(i, step ? 0 : 1, ...lines);
                                        setSteps(next);
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                            e.preventDefault();
                                            const next = [...steps];
                                            next.splice(i + 1, 0, '');
                                            setSteps(next);
                                        } else if (
                                            e.key === 'Backspace' &&
                                            !step &&
                                            steps.length > 1
                                        ) {
                                            e.preventDefault();
                                            setSteps(steps.filter((_, j) => j !== i));
                                        }
                                    }}
                                />
                                {steps.length > 1 && (
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm zenith-tsheet__sub-remove"
                                        onClick={() => setSteps(steps.filter((_, j) => j !== i))}
                                        aria-label={t('common.remove')}
                                        title={t('common.remove')}
                                    >
                                        <X size={ICON.sm} />
                                    </button>
                                )}
                            </div>
                        ))}
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--sm zenith-btn--flush zenith-tsheet__add"
                            onClick={() => setSteps([...steps, ''])}
                        >
                            <Plus size={ICON.sm} /> {t('projects.sheet.addStep')}
                        </button>
                    </section>
                )}

                {/* Where the project lives, and the ways out of the sheet to
                    it — the note, the folder — or of the project altogether. */}
                <div className="zenith-psheet__where">
                    <span className="zenith-psheet__file" title={filePath}>
                        {filePath}
                    </span>
                    {project && (
                        <span className="zenith-psheet__actions">
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                                onClick={() => {
                                    onClose();
                                    void app.workspace.openLinkText(project.filePath, '', false);
                                }}
                            >
                                <FileText size={ICON.sm} /> {t('projects.menu.open')}
                            </button>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                                onClick={() => {
                                    onClose();
                                    if (project.folderPath) {
                                        if (!revealFolder(app, project.folderPath)) {
                                            void app.workspace.openLinkText(
                                                project.filePath,
                                                '',
                                                false
                                            );
                                        }
                                    } else void moveProjectIntoFolder(plugin, project);
                                }}
                            >
                                {project.folderPath ? (
                                    <FolderOpen size={ICON.sm} />
                                ) : (
                                    <FolderPlus size={ICON.sm} />
                                )}{' '}
                                {t(
                                    project.folderPath
                                        ? 'projects.menu.reveal'
                                        : 'projects.menu.toFolder'
                                )}
                            </button>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--sm zenith-psheet__delete"
                                onClick={() => void remove()}
                            >
                                <Trash2 size={ICON.sm} /> {t('projects.sheet.delete')}
                            </button>
                        </span>
                    )}
                </div>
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
 * How long the project has, under the dates: the whole span when both ends
 * are set. Said once, here, rather than worked out from two dates by whoever
 * is reading them.
 */
const SpanLine: FC<{ start: string; target: string }> = ({ start, target }) => {
    const t = useTranslation();
    if (!start || !target) return null;
    const days = daysBetween(start, target);
    return (
        <span className={`zenith-psheet__span ${days < 0 ? 'is-danger' : ''}`}>
            {days < 0 ? t('projects.sheet.backwards') : t('projects.sheet.length', { count: days })}
        </span>
    );
};

/**
 * A line of tags: each a word that can be taken away, a new one typed in
 * place, and while the line has the focus, the tags already in use to pick
 * from. The task sheet's tag line, with a label, twice over.
 */
const TagLine: FC<{
    label: string;
    hint?: string;
    value: string[];
    onChange: (tags: string[]) => void;
    pool: readonly string[];
}> = ({ label, hint, value, onChange, pool }) => {
    const t = useTranslation();
    const ref = useRef<HTMLInputElement>(null);
    const [text, setText] = useState('');
    const [focused, setFocused] = useState(false);

    const add = (raw: string) => {
        const clean = raw.replace(/^#/, '').replace(/,$/, '').trim();
        if (clean && !value.includes(clean)) onChange([...value, clean]);
        setText('');
        ref.current?.focus();
    };
    const q = text.trim().replace(/^#/, '').toLowerCase();
    const suggestions = pool
        .filter((tag) => !value.includes(tag) && (!q || tag.toLowerCase().includes(q)))
        .slice(0, 8);

    return (
        <div className="zenith-psheet__tagline">
            <span className="zenith-psheet__label" title={hint}>
                {label}
            </span>
            <div className="zenith-psheet__tagbody">
                <div className="zenith-tsheet__tags" onClick={() => ref.current?.focus()}>
                    {value.map((tag) => (
                        <span key={tag} className="zenith-tagchip">
                            <span className="zenith-tagchip__text">#{tag}</span>
                            <button
                                type="button"
                                className="zenith-tagchip__remove"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onChange(value.filter((x) => x !== tag));
                                }}
                                aria-label={t('tasks.editor.removeTag', { name: tag })}
                                title={t('tasks.editor.removeTag', { name: tag })}
                            >
                                <X size={ICON.xs} />
                            </button>
                        </span>
                    ))}
                    <input
                        ref={ref}
                        className="zenith-tsheet__tag-input"
                        placeholder={
                            value.length
                                ? t('tasks.editor.tagMore')
                                : t('projects.sheet.tagPlaceholder')
                        }
                        aria-label={label}
                        value={text}
                        onFocus={() => setFocused(true)}
                        onBlur={() => {
                            setFocused(false);
                            // A tag typed and left is a tag, not a lost word.
                            if (text.trim()) add(text);
                        }}
                        onChange={(e) => {
                            // A space or a comma finishes a tag: tags have neither.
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
                </div>
                {focused && hint && <span className="zenith-psheet__hint">{hint}</span>}
                {focused && suggestions.length > 0 && (
                    <div className="zenith-tsheet__suggest" role="group" aria-label={label}>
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
            </div>
        </div>
    );
};
