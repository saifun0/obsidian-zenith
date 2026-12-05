import React, { createContext, useContext, useMemo, useState, type FC } from 'react';
import { Keymap, TFile } from 'obsidian';
import { CheckSquare, FileText, ImageOff, Link2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { openFileAtLine } from '../../../core/openInVault';
import { useZenithStore } from '../../../store';
import type { TaskAttachment } from '../services/taskDetails';
import {
    collectLinkableItems,
    groupTaskLinks,
    isClosedItem,
    resolveFromItems,
    type LinkableItem,
    type TaskLinkNode,
} from '../services/taskLink';
import { ImageLightbox } from './ImageLightbox';
import { StatusBox } from './taskStatusUi';

import { ICON } from '../../../components/shared/iconSize';
/**
 * Optional handler provided by the enclosing task/editor view so clicking a
 * linked task or subtask chip opens its editor directly (without introducing a
 * circular import between `TaskAttachments` and `TaskEditorModal`).
 */
export const TaskAttachmentOpenContext = createContext<((item: LinkableItem) => void) | null>(null);

/**
 * A task's or subtask's attachments, as shown in the list.
 *
 * Pictures are shown, everything else is named. Linked tasks and subtasks are
 * resolved against the live task store so their checkbox state and current
 * title stay up to date, and a click opens the linked task or subtask itself
 * (Mod-click opens its line in the note).
 */

/** An attachment shown as it is: a note, a web link, or a task not in the store. */
interface Plain {
    type: 'plain';
    entry: Entry;
}

/** An attachment with its place in the list, which keeps keys apart for duplicates. */
interface Entry {
    attachment: TaskAttachment;
    index: number;
}

const isUrl = (target: string): boolean => /^https?:\/\//i.test(target);

function useResolvedSrc(target: string): string {
    const { app } = useApp();
    if (isUrl(target)) return target;
    const file =
        app.vault.getAbstractFileByPath(target) ??
        app.metadataCache.getFirstLinkpathDest(target, '');
    return file instanceof TFile ? app.vault.getResourcePath(file) : '';
}

const Thumb: FC<{ attachment: TaskAttachment; onOpen: (src: string) => void }> = ({
    attachment,
    onOpen,
}) => {
    const src = useResolvedSrc(attachment.target);
    const [failed, setFailed] = useState(false);

    if (!src || failed) {
        return (
            <span className="zenith-attachments__missing" title={attachment.target}>
                <ImageOff size={ICON.sm} />
            </span>
        );
    }

    return (
        <img
            className="zenith-attachments__thumb"
            src={src}
            alt={attachment.label ?? attachment.target}
            title={attachment.label ?? attachment.target}
            loading="lazy"
            onError={() => setFailed(true)}
            onClick={() => onOpen(src)}
        />
    );
};

export const TaskAttachments: FC<{ attachments: TaskAttachment[] }> = ({ attachments }) => {
    const t = useTranslation();
    const { app } = useApp();
    const openLinkedItem = useContext(TaskAttachmentOpenContext);
    const align = useZenithStore((s) => s.settings.taskImageAlign);
    const size = useZenithStore((s) => s.settings.taskImageSize);
    const tasks = useZenithStore((s) => s.tasks);
    const [viewing, setViewing] = useState<{ attachment: TaskAttachment; src: string } | null>(
        null
    );

    const hasTaskLinks = attachments.some((a) => a.kind === 'task');
    const linkableItems = useMemo(
        () => (hasTaskLinks ? collectLinkableItems(tasks) : []),
        [hasTaskLinks, tasks]
    );

    const images = attachments.filter((a) => a.kind === 'image');
    const rest = useMemo(() => attachments.filter((a) => a.kind !== 'image'), [attachments]);

    const itemsByKey = useMemo(
        () => new Map(linkableItems.map((item) => [item.key, item])),
        [linkableItems]
    );

    /* Links that resolve to live tasks gather under their shared parents; the
       rest (notes, web links, tasks that are not in the store) stay plain chips
       where they stand. The first linked task holds the place of the tree. */
    const nodes = useMemo((): Array<TaskLinkNode<Entry> | Plain> => {
        const resolved: Array<{ entry: Entry; item: LinkableItem }> = [];
        const out: Array<TaskLinkNode<Entry> | Plain | 'tree'> = [];
        rest.forEach((attachment, index) => {
            const item =
                attachment.kind === 'task'
                    ? resolveFromItems(linkableItems, attachment)
                    : undefined;
            if (item) {
                if (resolved.length === 0) out.push('tree');
                resolved.push({ entry: { attachment, index }, item });
            } else {
                out.push({ type: 'plain', entry: { attachment, index } });
            }
        });
        const tree = groupTaskLinks(resolved);
        return out.flatMap((n) => (n === 'tree' ? tree : [n]));
    }, [rest, linkableItems]);

    const open = (
        e: React.MouseEvent,
        attachment: TaskAttachment,
        linked?: LinkableItem
    ) => {
        e.stopPropagation();
        if (isUrl(attachment.target)) {
            window.open(attachment.target, '_blank');
            return;
        }
        const mod = Keymap.isModEvent(e.nativeEvent);
        if (linked) {
            if (!mod && openLinkedItem) {
                openLinkedItem(linked);
                return;
            }
            void openFileAtLine(app, linked.filePath, linked.lineNumber - 1, { newTab: !!mod });
            return;
        }
        void app.workspace.openLinkText(attachment.target, '', mod);
    };

    const chip = (
        key: string,
        attachment: TaskAttachment,
        label: string,
        linked?: LinkableItem
    ) => {
        const closed = !!linked && isClosedItem(linked);
        return (
            <button
                key={key}
                type="button"
                className={[
                    'zenith-attachments__link',
                    `is-${attachment.kind}`,
                    closed ? 'is-closed' : '',
                ]
                    .filter(Boolean)
                    .join(' ')}
                onClick={(e) => open(e, attachment, linked)}
                title={`${t(`tasks.attach.kind.${attachment.kind}`)} · ${
                    linked ? `${linked.noteName} · ${label}` : attachment.target
                }`}
            >
                {attachment.kind === 'task' ? (
                    linked ? (
                        <StatusBox status={linked.status} size={ICON.xs} />
                    ) : (
                        <CheckSquare size={ICON.xs} />
                    )
                ) : attachment.kind === 'link' ? (
                    <Link2 size={ICON.xs} />
                ) : (
                    <FileText size={ICON.xs} />
                )}
                <span className="zenith-attachments__label">{label}</span>
            </button>
        );
    };

    const renderNode = (node: TaskLinkNode<Entry> | Plain): React.ReactNode => {
        if (node.type === 'plain') {
            const a = node.entry.attachment;
            return chip(`a:${node.entry.index}`, a, a.label ?? a.target);
        }
        if (node.type === 'link') {
            const { attachment, index } = node.entry;
            return chip(`a:${index}`, attachment, node.label, node.item);
        }
        const anchor = itemsByKey.get(node.key);
        const head =
            node.self.length > 0 ? (
                node.self.map(({ entry, item }) =>
                    chip(`a:${entry.index}`, entry.attachment, node.label, item)
                )
            ) : (
                <button
                    type="button"
                    className={`zenith-attachments__group-head ${
                        anchor && isClosedItem(anchor) ? 'is-closed' : ''
                    }`}
                    title={anchor ? `${anchor.noteName} · ${node.label}` : node.label}
                    onClick={(e) => {
                        e.stopPropagation();
                        if (!anchor) return;
                        if (!Keymap.isModEvent(e.nativeEvent) && openLinkedItem) {
                            openLinkedItem(anchor);
                            return;
                        }
                        void openFileAtLine(app, anchor.filePath, anchor.lineNumber - 1, {
                            newTab: !!Keymap.isModEvent(e.nativeEvent),
                        });
                    }}
                >
                    {anchor && <StatusBox status={anchor.status} size={ICON.xs} />}
                    <span className="zenith-attachments__label">{node.label}</span>
                </button>
            );
        return (
            <div key={`group:${node.key}`} className="zenith-attachments__group">
                <div className="zenith-attachments__group-row">{head}</div>
                <div className="zenith-attachments__group-body">
                    {node.children.map((child) => renderNode(child))}
                </div>
            </div>
        );
    };

    return (
        <div className="zenith-attachments">
            {images.length > 0 && (
                <div
                    className={`zenith-attachments__images is-${align}`}
                    style={{ '--zenith-thumb': `${size}px` } as React.CSSProperties}
                >
                    {images.map((attachment, i) => (
                        <button
                            key={`${attachment.target}:${i}`}
                            type="button"
                            className="zenith-attachments__image"
                            aria-label={attachment.label ?? attachment.target}
                        >
                            <Thumb
                                attachment={attachment}
                                onOpen={(src) => setViewing({ attachment, src })}
                            />
                        </button>
                    ))}
                </div>
            )}

            {viewing && (
                <ImageLightbox
                    attachment={viewing.attachment}
                    src={viewing.src}
                    onClose={() => setViewing(null)}
                />
            )}

            {rest.length > 0 && (
                <div className="zenith-attachments__links">
                    {nodes.map((node) => renderNode(node))}
                </div>
            )}
        </div>
    );
};
