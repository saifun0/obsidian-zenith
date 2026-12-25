import React, { type FC } from 'react';
import { Notice } from 'obsidian';
import { Plus, X } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentTypeConfig } from '../../../core/contentTypes';
import { useApp } from '../../../context/AppContext';
import { useTranslation } from '../../../core/i18n';
import { useZenithStore } from '../../../store';
import { CheckMark } from '../../../components/shared/CheckMark';
import { ICON } from '../../../components/shared/iconSize';
import { Meter } from '../../../components/shared/Meter';
import { Rolling } from '../../../components/shared/Rolling';
import { StarRating } from '../../../components/shared/StarRating';
import { ContentWriter } from '../services/contentWriter';
import { progressPercent } from '../services/progress';
import { useContentMenu } from './useContentMenu';
import { useBump } from './useBump';
import { CoverArt } from './CoverArt';

interface ResumeRowProps {
    item: ContentItem;
    type: ContentTypeConfig;
    onOpen: (item: ContentItem) => void;
    /** Finished from here just now: it stays to be given its score. */
    onFinished: (item: ContentItem) => void;
    /** Scored, or left without a score: it goes to the shelf. */
    onLeave: (item: ContentItem) => void;
    selectionMode?: boolean;
    selected?: boolean;
    onToggleSelect?: (item: ContentItem) => void;
}

/**
 * ResumeRow — something you are in the middle of: how far in, and a way to go
 * one step further. The last step turns the row into the one question left —
 * what it was worth.
 */
export const ResumeRow: FC<ResumeRowProps> = ({
    item,
    type,
    onOpen,
    onFinished,
    onLeave,
    selectionMode,
    selected,
    onToggleSelect,
}) => {
    const { app } = useApp();
    const t = useTranslation();
    const openMenu = useContentMenu(item, type, onOpen);
    const bump = useBump(item, type, onFinished);
    const updateItemRating = useZenithStore((s) => s.updateItemRating);

    const finished = item.status === 'completed';
    const tracks = type.fields.includes('progress');
    const current = item.progressCurrent ?? 0;
    const total = item.progressTotal;
    const percent = tracks ? progressPercent({ current, total }) : undefined;

    const rate = async (value: number) => {
        updateItemRating(item.id, value);
        onLeave(item);
        try {
            await new ContentWriter(app).setRating(item.filePath, value);
        } catch (err) {
            console.error('Zenith: Failed to save rating:', err);
            new Notice(t('content.error.rating'));
        }
    };

    const activate = () => {
        if (selectionMode) onToggleSelect?.(item);
        else onOpen(item);
    };

    return (
        <div
            className={`zenith-resume ${selected ? 'is-selected' : ''}`}
            data-row={item.id}
            data-part="resume"
            role={selectionMode ? 'checkbox' : 'button'}
            aria-checked={selectionMode ? !!selected : undefined}
            tabIndex={0}
            onClick={activate}
            onContextMenu={openMenu}
            onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activate();
                }
            }}
        >
            <CoverArt item={item} mini percent={percent}>
                {selectionMode && (
                    <CheckMark on={!!selected} className="zenith-tile__check" />
                )}
            </CoverArt>
            <span className="zenith-resume__main">
                <span className="zenith-resume__title" dir="auto">
                    {item.title}
                </span>
                {finished ? (
                    <>
                        <span className="zenith-resume__count">{t('content.resume.finished')}</span>
                        <span
                            className="zenith-resume__stars"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                        >
                            <StarRating
                                value={0}
                                size={ICON.lg}
                                onChange={(v) => void rate(v)}
                                ariaLabel={t('content.form.rating')}
                            />
                        </span>
                    </>
                ) : (
                    <>
                        {tracks && (current > 0 || !!total) && (
                            <span className="zenith-resume__count">
                                <Rolling value={current} />{' '}
                                {total
                                    ? t('content.progress.of', { total, unit: type.progressUnit ?? '' })
                                    : type.progressUnit}
                            </span>
                        )}
                        {percent != null && (
                            <Meter percent={percent} size="xs" className="zenith-resume__meter" />
                        )}
                    </>
                )}
            </span>
            {finished ? (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-resume__step"
                    aria-label={t('content.resume.noScore')}
                    title={t('content.resume.noScore')}
                    onClick={(e) => {
                        e.stopPropagation();
                        onLeave(item);
                    }}
                >
                    <X size={ICON.md} />
                </button>
            ) : (
                bump &&
                !selectionMode && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-resume__step"
                        aria-label={t('content.widget.bump', {
                            unit: type.progressUnit ?? '',
                            title: item.title,
                        })}
                        title="+1"
                        onClick={(e) => {
                            e.stopPropagation();
                            bump();
                        }}
                    >
                        <Plus size={ICON.lg} />
                    </button>
                )
            )}
        </div>
    );
};
