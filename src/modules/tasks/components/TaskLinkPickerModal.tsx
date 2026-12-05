import React, { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { CornerDownRight, Link2 } from 'lucide-react';
import { Modal } from '../../../components/shared/Modal';
import { SearchField } from '../../../components/ui/fields';
import { getTodayString } from '../../../core/dateUtils';
import { useTranslation } from '../../../core/i18n';
import { useZenithStore } from '../../../store';
import type { Task } from '../../../store/taskSlice';
import type { TaskAttachment } from '../services/taskDetails';
import {
    collectLinkableItems,
    isClosedItem,
    searchLinkableItems,
    type LinkableItem,
} from '../services/taskLink';
import { shortDate } from '../services/taskMargin';
import { StatusBox } from './taskStatusUi';

import { ICON } from '../../../components/shared/iconSize';
export interface TaskLinkPickerModalProps {
    /** Custom dialog title; defaults to `tasks.attach.add.task`. */
    title?: string;
    /** Override task source (used by tests or sample views); defaults to store tasks. */
    tasks?: readonly Task[];
    /** Line key (`filePath:lineNumber`) of the task/subtask being edited, to omit self. */
    excludeKey?: string;
    /** Already-attached items on the owner, so duplicates are omitted. */
    existingAttachments?: readonly TaskAttachment[];
    onClose: () => void;
    onPick: (item: LinkableItem) => void;
    /** Optional fallback for linking a typed `Note#Heading` target that isn't a parsed task yet. */
    onPickManual?: (rawTarget: string) => void;
}

/** Highlight non-tag query words inside `text` without regex pitfalls. */
function highlightWords(text: string, query: string): React.ReactNode {
    const words = query
        .trim()
        .split(/\s+/)
        .filter((w) => w && !w.startsWith('#'));
    if (words.length === 0) return text;

    const escaped = words
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .sort((a, b) => b.length - a.length);
    const re = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts = text.split(re);
    if (parts.length <= 1) return text;

    const lowerWords = new Set(words.map((w) => w.toLowerCase()));
    return parts.map((part, i) =>
        lowerWords.has(part.toLowerCase()) ? (
            <mark key={i} className="zenith-taskpick__mark">
                {part}
            </mark>
        ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
        )
    );
}

/**
 * Pick any task or subtask from the vault to link to.
 *
 * Without a query, tasks appear with their subtasks nested underneath so the
 * structure of a goal or project stays legible. Typing searches across the
 * task's own words, its parent task trail, `#tags` and note names at once,
 * showing the parent trail on every subtask so identically named steps
 * ("Tests", "Review") are never ambiguous.
 */
export const TaskLinkPickerModal: FC<TaskLinkPickerModalProps> = ({
    title,
    tasks: tasksProp,
    excludeKey,
    existingAttachments,
    onClose,
    onPick,
    onPickManual,
}) => {
    const t = useTranslation();
    const storeTasks = useZenithStore((s) => s.tasks);
    const tasks = tasksProp ?? storeTasks;

    const [query, setQuery] = useState('');
    const [includeClosed, setIncludeClosed] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const listRef = useRef<HTMLUListElement>(null);

    const allItems = useMemo(() => collectLinkableItems(tasks), [tasks]);

    const matches = useMemo(
        () =>
            searchLinkableItems(allItems, {
                query,
                includeClosed,
                excludeKey,
                existingAttachments,
            }),
        [allItems, query, includeClosed, excludeKey, existingAttachments]
    );

    // When active-only search finds nothing, check whether completed tasks match
    // so we can offer a one-click reveal instead of a dead end.
    const hiddenClosedCount = useMemo(() => {
        if (includeClosed || matches.length > 0 || !query.trim()) return 0;
        return searchLinkableItems(allItems, {
            query,
            includeClosed: true,
            excludeKey,
            existingAttachments,
        }).length;
    }, [allItems, query, includeClosed, matches.length, excludeKey, existingAttachments]);

    const manualTarget = useMemo(() => {
        if (!onPickManual) return '';
        const cleaned = query
            .trim()
            .replace(/^!?\[\[|\]\]$/g, '')
            .trim();
        if (!cleaned || cleaned.startsWith('#')) return '';
        // Offer manual link when nothing matched or when the user explicitly wrote `Note#...` / path.
        if (matches.length === 0 || cleaned.includes('#') || cleaned.includes('/')) {
            return cleaned;
        }
        return '';
    }, [onPickManual, query, matches.length]);

    const totalCount = matches.length + (manualTarget ? 1 : 0);

    useEffect(() => {
        setActiveIndex(0);
    }, [query, includeClosed]);

    useEffect(() => {
        if (activeIndex >= totalCount && totalCount > 0) {
            setActiveIndex(totalCount - 1);
        }
    }, [activeIndex, totalCount]);

    useEffect(() => {
        const el = listRef.current?.querySelector<HTMLElement>(`[data-pick-idx="${activeIndex}"]`);
        el?.scrollIntoView?.({ block: 'nearest' });
    }, [activeIndex]);

    const selectAt = (idx: number) => {
        if (idx < 0 || idx >= totalCount) return;
        if (idx < matches.length) {
            onPick(matches[idx].item);
        } else if (manualTarget && onPickManual) {
            onPickManual(manualTarget);
        }
    };

    const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown') {
            if (totalCount === 0) return;
            e.preventDefault();
            setActiveIndex((cur) => (cur + 1) % totalCount);
        } else if (e.key === 'ArrowUp') {
            if (totalCount === 0) return;
            e.preventDefault();
            setActiveIndex((cur) => (cur - 1 + totalCount) % totalCount);
        } else if (e.key === 'Enter') {
            if (totalCount === 0) return;
            e.preventDefault();
            e.stopPropagation();
            selectAt(activeIndex);
        }
    };

    const today = getTodayString();

    const footer = (
        <div className="zenith-taskpick__foot">
            <span className="zenith-taskpick__keys">{t('tasks.linkPicker.keys')}</span>
            <button type="button" className="zenith-btn zenith-btn--outline" onClick={onClose}>
                {t('common.cancel')}
            </button>
        </div>
    );

    return (
        <Modal
            title={title ?? t('tasks.attach.add.task')}
            onClose={onClose}
            size="md"
            className="zenith-taskpick"
            footer={footer}
        >
            <div className="zenith-taskpick__bar">
                <SearchField
                    className="zenith-taskpick__search"
                    value={query}
                    onChange={setQuery}
                    placeholder={t('tasks.linkPicker.search')}
                    aria-label={t('tasks.linkPicker.search')}
                    autoFocus
                    onKeyDown={handleSearchKeyDown}
                />
                <div
                    className="zenith-taskpick__filters"
                    role="group"
                    aria-label={t('tasks.linkPicker.filterLabel')}
                >
                    <button
                        type="button"
                        className={`zenith-taskpick__filter ${!includeClosed ? 'is-on' : ''}`}
                        aria-pressed={!includeClosed}
                        onClick={() => setIncludeClosed(false)}
                    >
                        {t('tasks.linkPicker.active')}
                    </button>
                    <button
                        type="button"
                        className={`zenith-taskpick__filter ${includeClosed ? 'is-on' : ''}`}
                        aria-pressed={includeClosed}
                        onClick={() => setIncludeClosed(true)}
                    >
                        {t('tasks.linkPicker.all')}
                    </button>
                </div>
            </div>

            {totalCount === 0 ? (
                <div className="zenith-taskpick__empty">
                    <p className="zenith-taskpick__none">{t('tasks.linkPicker.none')}</p>
                    {hiddenClosedCount > 0 && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline zenith-btn--sm zenith-taskpick__reveal"
                            onClick={() => setIncludeClosed(true)}
                        >
                            {t('tasks.linkPicker.showClosed', { count: hiddenClosedCount })}
                        </button>
                    )}
                </div>
            ) : (
                <ul
                    ref={listRef}
                    className="zenith-taskpick__list"
                    role="listbox"
                    aria-label={t('tasks.attach.add.task')}
                >
                    {matches.map((match, idx) => {
                        const { item, indentDepth, showBreadcrumb } = match;
                        const active = idx === activeIndex;
                        const closed = isClosedItem(item);
                        const dueLabel = item.dueDate ? shortDate(item.dueDate, today, t) : '';
                        return (
                            <li key={item.key} role="presentation">
                                <button
                                    type="button"
                                    role="option"
                                    aria-selected={active}
                                    data-pick-idx={idx}
                                    className={[
                                        'zenith-taskpick__item',
                                        active ? 'is-active' : '',
                                        closed ? 'is-closed' : '',
                                        item.kind === 'subtask' ? 'is-subtask' : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' ')}
                                    style={
                                        indentDepth > 0
                                            ? {
                                                  paddingLeft: `${10 + Math.min(indentDepth, 4) * 18}px`,
                                              }
                                            : undefined
                                    }
                                    onMouseEnter={() => setActiveIndex(idx)}
                                    onClick={() => selectAt(idx)}
                                >
                                    {indentDepth > 0 && (
                                        <span className="zenith-taskpick__elbow" aria-hidden="true">
                                            <CornerDownRight size={ICON.xs} />
                                        </span>
                                    )}
                                    <span className="zenith-taskpick__status" aria-hidden="true">
                                        <StatusBox status={item.status} size={ICON.sm} />
                                    </span>
                                    <span className="zenith-taskpick__main">
                                        <span className="zenith-taskpick__title">
                                            {highlightWords(item.plain, query)}
                                        </span>
                                        {showBreadcrumb && item.parents.length > 0 && (
                                            <span className="zenith-taskpick__crumb">
                                                <CornerDownRight
                                                    size={ICON.xs}
                                                    aria-hidden="true"
                                                />
                                                <span>
                                                    {highlightWords(
                                                        item.parents.join(' › '),
                                                        query
                                                    )}
                                                </span>
                                            </span>
                                        )}
                                    </span>
                                    <span className="zenith-taskpick__meta">
                                        {dueLabel && (
                                            <span className="zenith-taskpick__due">{dueLabel}</span>
                                        )}
                                        <span className="zenith-taskpick__where">
                                            {item.noteName}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}

                    {manualTarget && (
                        <li key="__manual__" role="presentation">
                            <button
                                type="button"
                                role="option"
                                aria-selected={activeIndex === matches.length}
                                data-pick-idx={matches.length}
                                className={`zenith-taskpick__item is-manual ${
                                    activeIndex === matches.length ? 'is-active' : ''
                                }`}
                                onMouseEnter={() => setActiveIndex(matches.length)}
                                onClick={() => selectAt(matches.length)}
                            >
                                <span className="zenith-taskpick__status" aria-hidden="true">
                                    <Link2 size={ICON.sm} />
                                </span>
                                <span className="zenith-taskpick__main">
                                    <span className="zenith-taskpick__title">
                                        {t('tasks.linkPicker.manual', { target: manualTarget })}
                                    </span>
                                </span>
                            </button>
                        </li>
                    )}
                </ul>
            )}
        </Modal>
    );
};
