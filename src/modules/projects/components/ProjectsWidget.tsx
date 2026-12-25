import React, { useMemo, type CSSProperties, type FC } from 'react';
import { FolderKanban } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { ROOM_GRAND, useCardNote, useCardRoom } from '../../dashboard/cardRoom';
import { WidgetEmpty } from '../../dashboard/components/WidgetEmpty';
import { dueLabel } from '../services/projectStats';

/** Projects in a column before the card says how many more there are. */
const ROWS = 6;

/**
 * The projects under way: which one, when it is due, how far along. The rest
 * of the shelf is the view's business.
 */
export const ProjectsWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const linksOn = useFeature('projects.taskLinks');
    const { app, plugin } = useApp();
    const projects = useZenithStore((s) => s.projects);
    const room = useCardRoom();

    const active = useMemo(
        () =>
            projects
                .filter((p) => p.status === 'active' || p.status === 'in-progress')
                // Soonest first, and anything without a date last: a project
                // with no deadline is not urgent, it is undated.
                .sort((a, b) => {
                    const x = a.stats.daysRemaining;
                    const y = b.stats.daysRemaining;
                    if (x !== undefined && y !== undefined) return x - y;
                    if (x !== undefined) return -1;
                    if (y !== undefined) return 1;
                    return a.title.localeCompare(b.title);
                }),
        [projects]
    );
    useCardNote(active.length ? t('projects.widget.active', { count: active.length }) : '');

    if (active.length === 0) {
        return (
            <WidgetEmpty icon={<FolderKanban size={ICON.sm} />}>
                {t('projects.widget.empty')}
            </WidgetEmpty>
        );
    }

    const columns = room.width >= ROOM_GRAND ? 2 : 1;
    const shown = active.slice(0, ROWS * columns);
    const hidden = active.length - shown.length;

    return (
        <>
            <ul
                className="zenith-wlist zenith-wcols"
                data-columns={columns}
                style={{ '--rows': Math.ceil(shown.length / columns) } as CSSProperties}
            >
                {shown.map((p) => {
                    const due = dueLabel(p, t);
                    const { completedTasks, totalTasks, progressPercent } = p.stats;
                    return (
                        <li key={p.id}>
                            <button
                                type="button"
                                className="zenith-wline"
                                title={p.title}
                                onClick={() =>
                                    void app.workspace.openLinkText(p.filePath, '', false)
                                }
                            >
                                <span
                                    className="zenith-wline__icon"
                                    style={p.color ? { color: p.color } : undefined}
                                >
                                    <DynamicIcon
                                        name={p.icon ?? 'folder-kanban'}
                                        fallback={FolderKanban}
                                        size={ICON.md}
                                    />
                                </span>
                                <span className="zenith-wline__name">{p.title}</span>
                                {due && (
                                    <span className={`zenith-wline__ink ${due.tone}`}>
                                        {due.text}
                                    </span>
                                )}
                                {/* Counted in tasks: without them there is nothing to measure. */}
                                {linksOn && (
                                    <>
                                        <span
                                            className="zenith-wbar zenith-wline__bar"
                                            style={
                                                {
                                                    '--zenith-wbar': `${progressPercent}%`,
                                                } as CSSProperties
                                            }
                                            aria-hidden="true"
                                        >
                                            <span className="zenith-wbar__fill" />
                                        </span>
                                        <span className="zenith-wline__count">
                                            {totalTasks > 0
                                                ? `${completedTasks}/${totalTasks}`
                                                : `${progressPercent}%`}
                                        </span>
                                    </>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ul>
            {hidden > 0 && (
                <button
                    type="button"
                    className="zenith-btn zenith-btn--word zenith-wmore"
                    onClick={() => void plugin.moduleManager.get('projects')?.activateView()}
                >
                    {t('tasks.lines.more', { count: hidden })}
                </button>
            )}
        </>
    );
};
