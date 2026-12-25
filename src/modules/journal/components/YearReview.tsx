import React, { useMemo, useState, type FC } from 'react';
import { ChevronLeft, ChevronRight, ImageDown, SlidersHorizontal } from 'lucide-react';
import { Menu, Notice } from 'obsidian';
import { showMenuAt } from '../../../core/menuAt';
import { useFeature } from '../../../core/useFeature';
import { useApp } from '../../../context/AppContext';
import { intlLocale, useTranslation } from '../../../core/i18n';
import { getTodayString } from '../../../core/dateUtils';
import { useZenithStore } from '../../../store';
import { CoverArt } from '../../content/components/CoverArt';
import { challengeProgress } from '../../content/services/challenge';
import { openDailyNote } from '../services/journalActions';
import { entriesByDate } from '../services/journalStats';
import { usableTrackers } from '../services/usableTrackers';
import {
    IMAGE_DEFAULTS,
    IMAGE_SECTIONS,
    reviewAvailable,
    yearCardSvg,
    yearReview,
    type ImageLine,
    type ImageSection,
} from '../services/yearReview';
import { availableSections, summaryLabels } from './SummaryBlock';
import { YearPixels } from './YearPixels';

import { ICON } from '../../../components/shared/iconSize';
/** An SVG string as PNG bytes, through a canvas — nothing leaves the device. */
async function svgToPng(svg: string): Promise<ArrayBuffer> {
    const width = Number(/width="(\d+)"/.exec(svg)?.[1] ?? 1080);
    const height = Number(/height="(\d+)"/.exec(svg)?.[1] ?? 1080);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Zenith: the year card could not be drawn'));
            img.src = url;
        });
        const canvas = createEl('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d')?.drawImage(img, 0, 0);
        const blob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png')
        );
        return await blob.arrayBuffer();
    } finally {
        URL.revokeObjectURL(url);
    }
}

/**
 * The theme's colours, resolved through a real element so expressions using
 * nested CSS variables (`hsl(var(--base-h), …)`, `color-mix(…)`) turn into
 * concrete `rgb(…)` values an isolated SVG blob can paint.
 */
function themeColors() {
    const css = getComputedStyle(document.body);
    const probe = document.body.createSpan();
    try {
        const read = (name: string, fallback: string) => {
            const raw = css.getPropertyValue(name).trim();
            if (!raw) return fallback;
            probe.setCssStyles({ color: fallback });
            probe.setCssStyles({ color: `var(${name}, ${fallback})` });
            const computed = getComputedStyle(probe).color.trim();
            return computed && !computed.includes('var(') ? computed : raw || fallback;
        };
        return {
            bg: read('--background-primary', '#ffffff'),
            fg: read('--text-normal', '#222222'),
            muted: read('--text-muted', '#6b6b6b'),
            accent: read('--interactive-accent', '#7b6cd9'),
        };
    } finally {
        probe.remove();
    }
}

/** What a year is drawn from, for both the page and the window. */
interface YearReviewProps {
    year: number;
    selected?: string;
    onSelect: (date: string) => void;
}

/**
 * The year in review: a figure per module that has something to say, the days
 * of one habit as dots, and what stood out. Nothing to fill in — it is the
 * year's notes, read back.
 */
export const YearReview: FC<YearReviewProps> = ({ year, selected = '', onSelect }) => {
    const t = useTranslation();
    const { app } = useApp();
    const locale = intlLocale(t.locale);
    const settings = useZenithStore((s) => s.settings);
    const tasks = useZenithStore((s) => s.tasks);
    const entries = useZenithStore((s) => s.journalEntries);
    const content = useZenithStore((s) => s.contentItems);
    const reviewOn = useFeature('journal.yearInReview');
    const today = getTodayString();
    const [picture, setPicture] = useState<ImageSection[]>([...IMAGE_DEFAULTS]);
    const [saving, setSaving] = useState(false);
    const [trackerId, setTrackerId] = useState<string | null>(null);

    const trackers = useMemo(() => usableTrackers(settings), [settings]);
    const tracker =
        trackers.find((x) => x.id === trackerId) ??
        trackers.find((x) => x.kind === 'scale') ??
        trackers[0];
    const byDate = useMemo(() => entriesByDate(entries), [entries]);
    const sections = useMemo(() => availableSections(settings), [settings]);
    const review = useMemo(
        () => yearReview({ tasks, entries, trackers, content }, year, today, sections),
        [tasks, entries, content, trackers, year, today, sections]
    );
    const labels = summaryLabels(t, settings, String(year));
    const { summary } = review;
    const challenge = settings.activeModuleIds.includes('content')
        ? challengeProgress(
              content,
              settings.contentChallenges,
              year === Number(today.slice(0, 4)) ? today : `${year}-12-31`,
              settings.contentChallengeRereads
          )
        : [];

    const prayerTotal = summary.prayer
        ? summary.prayer.ontime + summary.prayer.late + summary.prayer.missed
        : 0;

    /** Each section as one figure and what it counts — the page and the picture share them. */
    const figures: ImageLine[] = [];
    if (summary.tasks && summary.tasks.done > 0) {
        figures.push({
            section: 'tasks',
            value: summary.tasks.done.toLocaleString(locale),
            label: t.plural('review.year.tasks', summary.tasks.done),
        });
    }
    if (summary.words && summary.words.total > 0) {
        const { total } = summary.words;
        figures.push({
            section: 'words',
            // "31 тыс.": to the word, a year's count is a figure nobody reads.
            value: new Intl.NumberFormat(locale, {
                notation: total >= 10_000 ? 'compact' : 'standard',
            }).format(total),
            label: t.plural('review.year.words', total),
        });
    }
    if (summary.content && summary.content.finished.length > 0) {
        figures.push({
            section: 'content',
            value: String(summary.content.finished.length),
            label: t('review.year.content'),
        });
    }
    const best = review.bestRuns[0];
    if (best) {
        figures.push({
            section: 'habits',
            value: t.plural('review.days', best.bestRun),
            label: t('review.year.bestRun', { name: best.name }),
        });
    }
    if (prayerTotal > 0 && summary.prayer) {
        figures.push({
            section: 'prayer',
            value: `${Math.round((summary.prayer.ontime / prayerTotal) * 100)}%`,
            label: t('review.year.prayer'),
        });
    }
    if (summary.fasting?.ramadan) {
        figures.push({
            section: 'fasting',
            value: String(summary.fasting.ramadan),
            label: t('review.year.fasting'),
        });
    }

    /** What stood out, each a name and what it was. */
    const facts: Array<{ key: string; name: string; value: string }> = [];
    if (review.fullest !== null) {
        facts.push({
            key: 'month',
            name: t('review.year.fullest'),
            value: new Intl.DateTimeFormat(locale, { month: 'long' }).format(
                new Date(year, review.fullest, 1)
            ),
        });
    }
    if (review.favourite) {
        facts.push({
            key: 'favourite',
            name: t('review.year.favourite'),
            value: review.favourite.title,
        });
    }
    for (const c of challenge) {
        facts.push({
            key: `goal:${c.typeId}`,
            name: labels.contentType(c.typeId),
            value: `${c.done} ${t('journal.marks.of', { total: c.target })}`,
        });
    }
    for (const h of review.bestRuns.slice(1, 3)) {
        facts.push({
            key: `run:${h.id}`,
            name: t('review.year.run', { name: h.name }),
            value: t.plural('review.days', h.bestRun),
        });
    }
    const tag = summary.tasks?.tags[0];
    if (tag) facts.push({ key: 'tag', name: t('review.year.tag'), value: `#${tag.tag}` });
    for (const [kind, n] of Object.entries(summary.fasting ?? {})) {
        facts.push({ key: `fast:${kind}`, name: t(`fast.kind.${kind}`), value: String(n) });
    }

    /** The best of what was finished, as the shelf shows them. */
    const finished = new Set((summary.content?.finished ?? []).map((c) => c.filePath));
    const covers = content
        .filter((item) => finished.has(item.filePath))
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 4);

    const savePicture = async () => {
        setSaving(true);
        try {
            const lines = figures.filter((f) => picture.includes(f.section));
            const svg = yearCardSvg(year, t('review.year.title'), lines, themeColors());
            const path = await app.fileManager.getAvailablePathForAttachment(
                `${t('review.year.title')} ${year}.png`,
                ''
            );
            const file = await app.vault.createBinary(path, await svgToPng(svg));
            await app.workspace.getLeaf(true).openFile(file);
        } catch (err) {
            console.error('Zenith: could not save the year card:', err);
            new Notice(t('review.year.imageFailed'));
        } finally {
            setSaving(false);
        }
    };
    /** What goes into the picture, chosen from a menu on the button beside it. */
    const choose = (e: React.MouseEvent) => {
        const menu = new Menu();
        for (const s of IMAGE_SECTIONS) {
            if (!figures.some((f) => f.section === s)) continue;
            const on = picture.includes(s);
            menu.addItem((item) =>
                item
                    .setTitle(t(`review.section.${s}`))
                    .setChecked(on)
                    .onClick(() =>
                        setPicture(on ? picture.filter((p) => p !== s) : [...picture, s])
                    )
            );
        }
        showMenuAt(menu, e);
    };

    return (
        <div className="zenith-yreview">
            {reviewOn && figures.length > 0 && (
                <dl className="zenith-yreview__figures">
                    {figures.map((f) => (
                        <div key={f.section}>
                            <dd>{f.value}</dd>
                            <dt>{f.label}</dt>
                        </div>
                    ))}
                </dl>
            )}
            {reviewOn && figures.length + facts.length === 0 && (
                <p className="zenith-jday__empty">{t('review.empty')}</p>
            )}
            <div className="zenith-yreview__body">
                <YearPixels
                    year={year}
                    byDate={byDate}
                    trackers={trackers}
                    tracker={tracker}
                    selected={selected}
                    today={today}
                    onSelect={onSelect}
                    onTracker={setTrackerId}
                />
                {reviewOn && facts.length > 0 && (
                    <section className="zenith-yreview__facts">
                        <h2 className="zenith-jday__section-title">{t('review.year.facts')}</h2>
                        <dl>
                            {facts.map((f) => (
                                <div key={f.key}>
                                    <dt>{f.name}</dt>
                                    <dd>{f.value}</dd>
                                </div>
                            ))}
                        </dl>
                        {covers.length > 0 && (
                            <div className="zenith-yreview__covers">
                                {covers.map((item) => (
                                    <span key={item.filePath} title={item.title}>
                                        <CoverArt item={item} mini />
                                    </span>
                                ))}
                            </div>
                        )}
                    </section>
                )}
            </div>
            {reviewOn && figures.length > 0 && (
                <div className="zenith-yreview__picture">
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline zenith-btn--md"
                        disabled={saving || !figures.some((f) => picture.includes(f.section))}
                        onClick={() => void savePicture()}
                    >
                        <ImageDown size={ICON.sm} />
                        {t('review.year.saveImage')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                        title={t('review.year.image')}
                        aria-label={t('review.year.image')}
                        onClick={choose}
                    >
                        <SlidersHorizontal size={ICON.sm} />
                    </button>
                </div>
            )}
        </div>
    );
};

/** The review in its own window, opened by a command or from a year's summary. */
export const YearReviewPage: FC<{ initialYear: number }> = ({ initialYear }) => {
    const t = useTranslation();
    const { app } = useApp();
    const settings = useZenithStore((s) => s.settings);
    const today = getTodayString();
    const [year, setYear] = useState(initialYear);
    return (
        <>
            <div className="zenith-yreview__head">
                <h1>{year}</h1>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                    onClick={() => setYear(year - 1)}
                    title={t('review.year.prev')}
                    aria-label={t('review.year.prev')}
                >
                    <ChevronLeft size={ICON.md} />
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                    onClick={() => setYear(year + 1)}
                    disabled={!reviewAvailable(year + 1, today)}
                    title={t('review.year.next')}
                    aria-label={t('review.year.next')}
                >
                    <ChevronRight size={ICON.md} />
                </button>
            </div>
            {reviewAvailable(year, today) ? (
                <YearReview
                    year={year}
                    onSelect={(date) => void openDailyNote(app, settings, date)}
                />
            ) : (
                <p className="zenith-jday__empty">{t('review.year.notYet')}</p>
            )}
        </>
    );
};
