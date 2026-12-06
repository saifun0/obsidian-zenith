import React, { useMemo, useState, type FC } from 'react';
import { TFile } from 'obsidian';
import { CheckSquare, FileText, Image, Link2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { openFileAtLine } from '../../../core/openInVault';
import { PromptModal } from '../../../core/PromptModal';
import { useZenithStore } from '../../../store';
import type { AttachmentKind, TaskAttachment } from '../services/taskDetails';
import {
    collectLinkableItems,
    createTaskLinkAttachment,
    formatLinkLabel,
    isClosedItem,
    resolveFromItems,
    type LinkableItem,
} from '../services/taskLink';
import { TaskLinkPickerModal } from './TaskLinkPickerModal';
import { StatusBox } from './taskStatusUi';

import { ICON } from '../../../components/shared/iconSize';
/**
 * The attachment list in the task and subtask editors.
 *
 * Four kinds, because they are four different intentions: a picture to look at,
 * a note to read, another task (or subtask) to get to, and a link off into the
 * web. Tasks and subtasks are chosen from a searchable picker (`TaskLinkPickerModal`);
 * the other kinds accept a vault path or URL.
 */

const KIND_ICON: Record<AttachmentKind, React.ReactNode> = {
    image: <Image size={ICON.sm} />,
    note: <FileText size={ICON.sm} />,
    task: <CheckSquare size={ICON.sm} />,
    link: <Link2 size={ICON.sm} />,
};

interface AttachmentFieldProps {
    value: TaskAttachment[];
    onChange: (next: TaskAttachment[]) => void;
    /** Line key (`filePath:lineNumber`) of the task/subtask being edited, to omit self. */
    excludeKey?: string;
}

/** Resolve the note portion of a `path#fragment` target without losing `#fragment`. */
function resolveVaultTarget(app: ReturnType<typeof useApp>['app'], rawTarget: string): string {
    const hashIdx = rawTarget.indexOf('#');
    const pathPart = hashIdx >= 0 ? rawTarget.slice(0, hashIdx) : rawTarget;
    const fragment = hashIdx >= 0 ? rawTarget.slice(hashIdx) : '';
    if (!pathPart) return rawTarget;

    const file = app.vault.getAbstractFileByPath(pathPart);
    if (file instanceof TFile) {
        const base = fragment ? file.path.replace(/\.md$/i, '') : file.path;
        return `${base}${fragment}`;
    }
    const hit = app.metadataCache.getFirstLinkpathDest(pathPart, '');
    if (hit) {
        const base = fragment ? hit.path.replace(/\.md$/i, '') : hit.path;
        return `${base}${fragment}`;
    }
    return rawTarget;
}

export const AttachmentField: FC<AttachmentFieldProps> = ({ value, onChange, excludeKey }) => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const tasks = useZenithStore((s) => s.tasks);
    const [adding, setAdding] = useState(false);
    const [pickingTask, setPickingTask] = useState(false);

    const linkableItems = useMemo(() => collectLinkableItems(tasks), [tasks]);

    /** Ask for a path or URL, or open the task/subtask picker for `task`. */
    const add = async (kind: AttachmentKind) => {
        if (kind === 'task') {
            setPickingTask(true);
            return;
        }
        setAdding(true);
        try {
            const raw = await new PromptModal(app, {
                title: t(`tasks.attach.add.${kind}`),
                placeholder: t(`tasks.attach.placeholder.${kind}`),
                confirmText: t('common.add'),
                cancelText: t('common.cancel'),
            }).ask();
            if (raw === null) return;

            const target = raw.trim().replace(/^!?\[\[|\]\]$/g, '');
            if (!target) return;

            const isUrl = /^https?:\/\//i.test(target);
            if (!isUrl && kind !== 'link') {
                onChange([...value, { kind, target: resolveVaultTarget(app, target) }]);
                return;
            }
            onChange([...value, { kind, target }]);
        } finally {
            setAdding(false);
        }
    };

    const handlePickTask = async (item: LinkableItem) => {
        setPickingTask(false);
        setAdding(true);
        try {
            const hadBlockId = !!item.blockId;
            const attachment = await createTaskLinkAttachment(app, tasks, item);
            if (!hadBlockId && attachment.target.includes('#^')) {
                void plugin?.dataService?.reloadTasks?.();
            }
            const duplicate = value.some(
                (a) => a.kind === 'task' && a.target === attachment.target
            );
            if (!duplicate) {
                onChange([...value, attachment]);
            }
        } finally {
            setAdding(false);
        }
    };

    const handleManualTask = (rawTarget: string) => {
        setPickingTask(false);
        const resolved = resolveVaultTarget(app, rawTarget);
        if (!resolved) return;
        const duplicate = value.some((a) => a.kind === 'task' && a.target === resolved);
        if (!duplicate) {
            onChange([...value, { kind: 'task', target: resolved }]);
        }
    };

    const openAttachment = (attachment: TaskAttachment, linked?: LinkableItem) => {
        if (/^https?:\/\//i.test(attachment.target)) {
            window.open(attachment.target, '_blank');
            return;
        }
        if (linked) {
            void openFileAtLine(app, linked.filePath, linked.lineNumber - 1);
            return;
        }
        void app.workspace.openLinkText(attachment.target, '', false);
    };

    const remove = (index: number) => onChange(value.filter((_, i) => i !== index));

    return (
        <div className="zenith-field">
            <label className="zenith-field__label">{t('tasks.editor.attachments')}</label>

            {value.length > 0 && (
                <div className="zenith-attach__list">
                    {value.map((attachment, i) => {
                        const linked =
                            attachment.kind === 'task'
                                ? resolveFromItems(linkableItems, attachment)
                                : undefined;
                        const displayLabel = linked
                            ? formatLinkLabel(linked)
                            : attachment.label || attachment.target;
                        return (
                            <div key={`${attachment.target}:${i}`} className="zenith-attach__row">
                                <span className={`zenith-attach__icon is-${attachment.kind}`}>
                                    {linked ? (
                                        <StatusBox status={linked.status} size={ICON.sm} />
                                    ) : (
                                        KIND_ICON[attachment.kind]
                                    )}
                                </span>
                                <button
                                    type="button"
                                    className={`zenith-attach__target ${
                                        linked && isClosedItem(linked) ? 'is-closed' : ''
                                    }`}
                                    title={attachment.target}
                                    onClick={() => openAttachment(attachment, linked)}
                                >
                                    {displayLabel}
                                </button>
                                {linked && (
                                    <span className="zenith-attach__where">{linked.noteName}</span>
                                )}
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                                    onClick={() => remove(i)}
                                    aria-label={t('common.remove')}
                                >
                                    <Trash2 size={ICON.sm} />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            <div className="zenith-attach__add">
                {(['image', 'note', 'task', 'link'] as const).map((kind) => (
                    <button
                        key={kind}
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--sm zenith-btn--flush zenith-add-row zenith-attach__btn"
                        disabled={adding}
                        onClick={() => void add(kind)}
                    >
                        <Plus size={ICON.sm} />
                        {KIND_ICON[kind]}
                        {t(`tasks.attach.kind.${kind}`)}
                    </button>
                ))}
            </div>

            {pickingTask && (
                <TaskLinkPickerModal
                    excludeKey={excludeKey}
                    existingAttachments={value}
                    onClose={() => setPickingTask(false)}
                    onPick={(item) => void handlePickTask(item)}
                    onPickManual={handleManualTask}
                />
            )}
        </div>
    );
};
