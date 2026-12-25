import React, { useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { Platform } from 'obsidian';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { getTodayString } from '../../../core/dateUtils';
import { PageHead } from '../../../components/shared';
import { PageEmpty } from '../../../components/shared/PageEmpty';
import { Segmented } from '../../../components/shared/Segmented';
import { Rolling, rollFigures } from '../../../components/shared/Rolling';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { ICON } from '../../../components/shared/iconSize';
import { SearchField } from '../../../components/ui/fields';
import type { Project } from '../projectsTypes';
import {
    FOLDED_GROUPS,
    groupByTag,
    groupProjects,
    type ProjectGroupId,
} from '../services/projectRows';
import { openProjectMenu, setProjectStatus } from '../services/projectActions';
import { datedProjects, timelineRange } from '../services/projectTimeline';
import { openProjectSheet } from '../openProjectSheet';
import { ProjectRow, RowMonths, RowNow } from './ProjectRows';

/** From this many projects still going, the page opens with a line for each. */
const MANY = 11;

/** A heading and the rows under it. */
interface Block {
    id: string;
    title: string;
    projects: Project[];
}

/**
 * The projects, a row each, all on one line of months: what each is and what
 * comes next on the left, where it lies between its start and its deadline on
 * the right, and today down through all of them.
 */
export const ProjectsApp: FC = () => {
    const t = useTranslation();
    const { app, plugin } = useApp();

    const projects = useZenithStore((s) => s.projects);
    const linksOn = useFeature('projects.taskLinks');
    const query = useZenithStore((s) => s.projectSearchQuery);
    const setQuery = useZenithStore((s) => s.setProjectSearchQuery);
    const view = useZenithStore((s) => s.settings.projectView);
    const updateSettings = useZenithStore((s) => s.updateSettings);

    const today = getTodayString();
    const q = query.trim().toLowerCase();
    const [searchOpen, setSearchOpen] = useState(q !== '');

    const going = useMemo(
        () => projects.filter((p) => p.status !== 'completed' && p.status !== 'archived'),
        [projects]
    );
    const many = going.length >= MANY;
    const dense = view.dense ?? many;
    const tagged = going.some((p) => p.tags.length > 0);
    const byTag = view.group === 'tag' && tagged;

    const { live, over } = useMemo(() => {
        const found = projects.filter(
            (p) =>
                !q ||
                p.title.toLowerCase().includes(q) ||
                (p.description ?? '').toLowerCase().includes(q) ||
                p.tags.some((tag) => tag.toLowerCase().includes(q))
        );
        const groups = groupProjects(found);
        const block = (id: ProjectGroupId, list: Project[]): Block => ({
            id,
            title: t(`projects.group.${id}`),
            projects: list,
        });
        const stillGoing = groups.filter((g) => !FOLDED_GROUPS.has(g.id));
        return {
            live: byTag
                ? groupByTag(stillGoing.flatMap((g) => g.projects)).map(
                      ({ tag, projects: list }): Block => ({
                          id: `tag-${tag}`,
                          title: tag || t('projects.group.untagged'),
                          projects: list,
                      })
                  )
                : stillGoing.map((g) => block(g.id, g.projects)),
            over: groups.filter((g) => FOLDED_GROUPS.has(g.id)).map((g) => block(g.id, g.projects)),
        };
    }, [projects, q, byTag, t]);

    // Which of the finished are open, where the reader has said. A search opens
    // them all: a match folded away is a match not found.
    const [opened, setOpened] = useState<Record<string, boolean>>({});
    const isOpen = (id: string) => q !== '' || (opened[id] ?? false);

    // One line for every row on the page, finished ones too once they are open.
    const range = useMemo(
        () => timelineRange(datedProjects(live.flatMap((b) => b.projects)), today),
        [live, today]
    );

    const lead = useMemo((): ReactNode => {
        if (projects.length === 0) return null;
        const doing = projects.filter((p) => p.status === 'active' || p.status === 'in-progress');
        const paused = going.length - doing.length;
        const total = going.reduce((n, p) => n + p.stats.totalTasks, 0);
        const done = going.reduce((n, p) => n + p.stats.completedTasks, 0);
        const late = going.filter((p) => p.stats.isOverdue).length;
        const facts = [
            t.plural('projects.lead.doing', doing.length),
            paused > 0 && t.plural('projects.lead.paused', paused),
            linksOn && total > 0 && t.plural('projects.lead.tasks', total, { done }),
        ].filter(Boolean);
        return (
            <>
                {rollFigures(facts.join(', '))}
                {late > 0 && (
                    <>
                        {', '}
                        <span className="zenith-prows__late">
                            {t.plural('projects.lead.late', late)}
                        </span>
                    </>
                )}
            </>
        );
    }, [projects, going, linksOn, t]);

    const listRef = useRef<HTMLDivElement>(null);
    useRowMotion(
        listRef,
        [
            ...live.map((b) => `${b.id}:${b.projects.map((p) => p.id).join(',')}`),
            ...over.map((b) => `${b.id}:${isOpen(b.id) ? b.projects.map((p) => p.id).join() : ''}`),
        ].join('|'),
        {
            scene: `${dense}|${byTag}|${q}`,
            folded: useMemo(
                () =>
                    new Map(
                        over
                            .filter((b) => !opened[b.id])
                            .flatMap((b) => b.projects.map((p) => [p.id, `fold-${b.id}`] as const))
                    ),
                [over, opened]
            ),
        }
    );

    const setView = (patch: Partial<typeof view>) =>
        updateSettings({ projectView: { ...view, ...patch } });

    const row = (project: Project) => (
        <ProjectRow
            key={project.id}
            project={project}
            range={range}
            dense={dense}
            showTasks={linksOn}
            onOpen={(p) => openProjectSheet(plugin, p)}
            onMenu={(p, e) =>
                openProjectMenu(plugin, t, p, e, {
                    onEdit: () => openProjectSheet(plugin, p),
                    statuses: true,
                })
            }
            onFinish={(p) => void setProjectStatus(app, t, p, 'completed')}
        />
    );

    const menu = [
        {
            id: 'new',
            actions: Platform.isPhone
                ? [
                      {
                          id: 'new',
                          title: t('projects.new'),
                          icon: 'plus',
                          run: () => openProjectSheet(plugin),
                      },
                  ]
                : [],
        },
        {
            id: 'density',
            label: t('projects.view.density'),
            actions: [false, true].map((value) => ({
                id: String(value),
                title: t(value ? 'projects.view.dense' : 'projects.view.full'),
                checked: dense === value,
                run: () => setView({ dense: value }),
            })),
        },
        {
            id: 'group',
            label: t('projects.view.group'),
            actions: tagged
                ? (['status', 'tag'] as const).map((group) => ({
                      id: group,
                      title: t(`projects.view.group.${group}`),
                      checked: byTag === (group === 'tag'),
                      run: () => setView({ group }),
                  }))
                : [],
        },
    ];

    return (
        // The shell exists only to be measured: a container cannot restyle itself.
        <div className="zenith-projects-shell">
            <div className="zenith-projects">
                <PageHead
                    title={t('projects.title')}
                    lead={lead}
                    tools={
                        projects.length > 0
                            ? [
                                  {
                                      id: 'search',
                                      icon: Search,
                                      glyph: 'search',
                                      label: t('projects.search'),
                                      pressed: searchOpen,
                                      onClick: () => {
                                          if (searchOpen) setQuery('');
                                          setSearchOpen(!searchOpen);
                                      },
                                  },
                              ]
                            : []
                    }
                    menu={menu}
                    more={projects.length > 0 ? t('projects.view.menu') : undefined}
                    main={
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--cta"
                            onClick={() => openProjectSheet(plugin)}
                        >
                            <Plus size={ICON.sm} /> {t('projects.add')}
                        </button>
                    }
                    tabs={
                        // Said on the page once there are enough to need sorting out.
                        many ? (
                            <div className="zenith-prows__views">
                                <nav
                                    className="zenith-wordtabs"
                                    aria-label={t('projects.view.group')}
                                >
                                    {(tagged ? (['status', 'tag'] as const) : []).map((group) => (
                                        <button
                                            key={group}
                                            type="button"
                                            className={`zenith-wordtabs__tab ${byTag === (group === 'tag') ? 'is-on' : ''}`}
                                            aria-pressed={byTag === (group === 'tag')}
                                            onClick={() => setView({ group })}
                                        >
                                            {t(`projects.view.group.${group}`)}
                                        </button>
                                    ))}
                                </nav>
                                <Segmented
                                    label={t('projects.view.density')}
                                    options={[
                                        { id: 'dense', label: t('projects.view.dense') },
                                        { id: 'full', label: t('projects.view.full') },
                                    ]}
                                    value={dense ? 'dense' : 'full'}
                                    onChange={(id) => setView({ dense: id === 'dense' })}
                                />
                            </div>
                        ) : undefined
                    }
                />

                {searchOpen && projects.length > 0 && (
                    <SearchField
                        className="zenith-projects__search-box"
                        value={query}
                        onChange={setQuery}
                        placeholder={t('projects.search')}
                        autoFocus={q === ''}
                    />
                )}

                {live.length + over.length === 0 ? (
                    <PageEmpty
                        lead={t(projects.length ? 'projects.empty.title' : 'projects.empty.fresh')}
                        hint={projects.length ? undefined : t('projects.empty.freshHint')}
                    />
                ) : (
                    <div className={`zenith-prows ${dense ? 'is-dense' : ''}`} ref={listRef}>
                        {live.length > 0 && (
                            <div className="zenith-prows__live">
                                <RowNow range={range} />
                                {live.map((block, i) => (
                                    <section key={block.id} className="zenith-prows__group">
                                        <header className="zenith-prows__head">
                                            <h2>
                                                {block.title}{' '}
                                                <small>
                                                    <Rolling value={block.projects.length} />
                                                </small>
                                            </h2>
                                            {i === 0 && <RowMonths range={range} />}
                                        </header>
                                        {block.projects.map(row)}
                                    </section>
                                ))}
                            </div>
                        )}
                        {over.map((block) => {
                            const open = isOpen(block.id);
                            return (
                                <section key={block.id} className="zenith-prows__group is-over">
                                    <button
                                        type="button"
                                        className="zenith-btn zenith-btn--word zenith-prows__fold"
                                        aria-expanded={open}
                                        data-row={`fold-${block.id}`}
                                        onClick={() =>
                                            setOpened((prev) => ({ ...prev, [block.id]: !open }))
                                        }
                                    >
                                        {block.title} <Rolling value={block.projects.length} />
                                        <ChevronRight size={ICON.md} />
                                    </button>
                                    {open && block.projects.map(row)}
                                </section>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};
