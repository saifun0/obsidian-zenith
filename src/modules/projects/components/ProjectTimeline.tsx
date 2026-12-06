import React, { useEffect, useMemo, useRef, type CSSProperties, type FC } from 'react';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { ICON } from '../../../components/shared/iconSize';
import type { Project } from '../projectsTypes';
import { dueLabel } from '../services/projectStats';
import {
    datedProjects,
    placeOf,
    timelineBar,
    timelineMonths,
    timelineRange,
} from '../services/projectTimeline';

export interface ProjectTimelineProps {
    /** In the page's order: under way by deadline, then paused, then finished. */
    projects: Project[];
    onOpenNote: (project: Project) => void;
    onEdit: (project: Project) => void;
}

const pct = (share: number) => `${(share * 100).toFixed(3)}%`;

/**
 * The projects on a line of months.
 *
 * Every project carries a start and a deadline, and the cards could only say
 * them one at a time — "7 d left" here, "98 d left" there — so whether two
 * projects ran into each other in October was a sum to do in one's head. Here
 * each is a bar from its start to its deadline, filled as far as its tasks
 * are done, with today a line down through all of them; a project past its
 * deadline trails a red tail to today. A paused one is hatched, a finished
 * one faint.
 *
 * The name opens the note, the bar opens the sheet — where the dates it draws
 * are changed. A project with no date at all has nowhere to go on a line of
 * time; those are named underneath instead of being dropped without a word.
 */
export const ProjectTimeline: FC<ProjectTimelineProps> = ({ projects, onOpenNote, onEdit }) => {
    const t = useTranslation();
    const today = getTodayString();
    const scrollRef = useRef<HTMLDivElement>(null);

    const dated = useMemo(() => datedProjects(projects), [projects]);
    const undated = useMemo(
        () => projects.filter((p) => p.status !== 'archived' && !dated.includes(p)),
        [projects, dated]
    );
    const range = useMemo(() => timelineRange(dated, today), [dated, today]);
    const months = useMemo(() => timelineMonths(range), [range]);
    const bars = useMemo(
        () => dated.map((p) => timelineBar(p, range, today)),
        [dated, range, today]
    );
    const now = placeOf(range, today);

    // On a narrow pane the line is wider than the pane and scrolls: it opens
    // with today a quarter of the way in, not at the far left of last March.
    // A frame later, once the pane has its width.
    useEffect(() => {
        const frame = window.requestAnimationFrame(() => {
            const el = scrollRef.current;
            if (!el || el.scrollWidth <= el.clientWidth) return;
            el.scrollLeft = Math.max(0, el.scrollWidth * now - el.clientWidth * 0.25);
        });
        return () => window.cancelAnimationFrame(frame);
    }, [now]);

    const locale = intlLocale(t.locale);
    const monthName = (iso: string, withYear: boolean) =>
        new Date(`${iso}T00:00:00`).toLocaleDateString(locale, {
            month: 'short',
            ...(withYear ? { year: 'numeric' } : {}),
        });
    const dayName = (iso: string) =>
        new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

    const rows = { '--ptl-rows': bars.length } as CSSProperties;

    if (dated.length === 0) {
        return <p className="zenith-ptl__empty">{t('projects.timeline.empty')}</p>;
    }

    return (
        <div className="zenith-ptl">
            {/* The names stand still beside the line, which scrolls when it is
                wider than the pane. They were a sticky first column of one grid;
                on a phone the view slides in, and a sticky column set during the
                slide stayed ten pixels off until the line was next scrolled. */}
            <div className="zenith-ptl__frame" style={rows}>
                <div className="zenith-ptl__names">
                    <div className="zenith-ptl__corner" />
                    {bars.map(({ project: p }) => (
                        <button
                            key={p.id}
                            type="button"
                            className={`zenith-ptl__name is-${p.status}`}
                            style={
                                p.color
                                    ? ({ '--project-color': p.color } as CSSProperties)
                                    : undefined
                            }
                            title={t('projects.card.openNote')}
                            onClick={() => onOpenNote(p)}
                        >
                            {p.icon && (
                                <span className="zenith-ptl__icon">
                                    <DynamicIcon name={p.icon} size={ICON.sm} />
                                </span>
                            )}
                            <span className="zenith-ptl__title">{p.title}</span>
                        </button>
                    ))}
                </div>
                <div className="zenith-ptl__scroll" ref={scrollRef}>
                    <div
                        className="zenith-ptl__grid"
                        style={{ '--ptl-months': months.length } as CSSProperties}
                    >
                        <div className="zenith-ptl__months" aria-hidden="true">
                            {months.map((m, i) => (
                                <span
                                    key={m.iso}
                                    className={`zenith-ptl__month${m.newYear ? ' is-year' : ''}`}
                                    style={{ left: pct(m.at) }}
                                >
                                    {monthName(m.iso, m.newYear || i === 0)}
                                </span>
                            ))}
                            <span className="zenith-ptl__today-label" style={{ left: pct(now) }}>
                                {t('projects.timeline.today')}
                            </span>
                        </div>

                        {/* The month rules and today's line, down through every row. */}
                        <div className="zenith-ptl__rules" aria-hidden="true">
                            {months.slice(1).map((m) => (
                                <span
                                    key={m.iso}
                                    className={`zenith-ptl__rule${m.newYear ? ' is-year' : ''}`}
                                    style={{ left: pct(m.at) }}
                                />
                            ))}
                            <span className="zenith-ptl__now" style={{ left: pct(now) }} />
                        </div>

                        {bars.map((bar, row) => {
                            const p = bar.project;
                            const due = dueLabel(p, t);
                            const color = p.color
                                ? ({ '--project-color': p.color } as CSSProperties)
                                : undefined;
                            const span = [
                                p.startDate && dayName(p.startDate),
                                p.targetDate && dayName(p.targetDate),
                            ]
                                .filter(Boolean)
                                .join(' → ');
                            const done = `${p.stats.completedTasks}/${p.stats.totalTasks}`;
                            const tail = bar.late ? bar.late.end : bar.end;
                            return (
                                <React.Fragment key={p.id}>
                                    <div
                                        className="zenith-ptl__track"
                                        style={{ ...color, gridRow: row + 2 }}
                                    >
                                        <button
                                            type="button"
                                            className={[
                                                'zenith-ptl__bar',
                                                `is-${p.status}`,
                                                bar.pointOnly ? 'is-point' : '',
                                                bar.openEnd ? 'is-open' : '',
                                                bar.cutStart ? 'is-cut-start' : '',
                                                bar.cutEnd ? 'is-cut-end' : '',
                                            ]
                                                .filter(Boolean)
                                                .join(' ')}
                                            style={{
                                                left: pct(bar.start),
                                                width: bar.pointOnly
                                                    ? undefined
                                                    : pct(bar.end - bar.start),
                                            }}
                                            title={`${p.title} · ${span} · ${done}`}
                                            aria-label={`${p.title}: ${span}, ${done}`}
                                            onClick={() => onEdit(p)}
                                        >
                                            {!bar.pointOnly && (
                                                <span
                                                    className="zenith-ptl__fill"
                                                    style={{ width: `${p.stats.progressPercent}%` }}
                                                />
                                            )}
                                        </button>
                                        {bar.late && (
                                            <span
                                                className="zenith-ptl__late"
                                                style={{
                                                    left: pct(bar.late.start),
                                                    width: pct(bar.late.end - bar.late.start),
                                                }}
                                            />
                                        )}
                                        {due && tail < 0.92 && (
                                            <span
                                                className={`zenith-ptl__due zenith-project-due ${due.tone}`}
                                                style={{ left: pct(tail) }}
                                            >
                                                {due.text}
                                            </span>
                                        )}
                                    </div>
                                </React.Fragment>
                            );
                        })}
                    </div>
                </div>
            </div>

            {undated.length > 0 && (
                <p className="zenith-ptl__undated">
                    <span>{t('projects.timeline.undated')}</span>
                    {undated.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            className="zenith-btn zenith-btn--word"
                            onClick={() => onEdit(p)}
                        >
                            {p.title}
                        </button>
                    ))}
                </p>
            )}
        </div>
    );
};
