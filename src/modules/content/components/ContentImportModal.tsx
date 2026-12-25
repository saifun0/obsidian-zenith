import React, { useMemo, useRef, useState, type FC } from 'react';
import { Notice } from 'obsidian';
import { ArrowRight, FileText, FileUp, Heart, Loader2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { Modal } from '../../../components/shared/Modal';
import { Switch } from '../../../components/shared/Switch';
import { CheckMark } from '../../../components/shared/CheckMark';
import { ContentWriter } from '../services/contentWriter';
import {
    parseImport,
    planImport,
    planImportSeries,
    type ImportPlan,
    type ImportSeries,
    type ImportResult,
    type ImportTypeMap,
    type ImportUpdate,
} from '../services/contentImport';
import { statusLabel } from '../contentLabels';
import { useContentTypes } from '../useContentTypes';
import { useFeature } from '../../../core/useFeature';

import { ICON } from '../../../components/shared/iconSize';
import { FailLine } from '../../../components/shared/FailLine';
interface ContentImportModalProps {
    onClose: () => void;
    onImported?: () => void | Promise<void>;
}

const FORMAT_LABEL: Record<string, string> = {
    mal: 'MyAnimeList',
    goodreads: 'Goodreads',
    letterboxd: 'Letterboxd',
    anixart: 'Anixart',
};

/** Past this many, the lists say "and N more". */
const PREVIEW_ROWS = 6;

/**
 * ContentImportModal — bring a library across from MyAnimeList, Goodreads,
 * Letterboxd or Anixart, and later bring it up to date from a newer export.
 *
 * The export file is parsed locally and nothing is fetched. What it would do
 * is shown before anything is written: how many are new, how many are there
 * already, and which of those have moved on in the export — a status, a
 * favourite. Each update can be left out; one that
 * moves a status backwards ("watched" to "watching") starts left out, since
 * the library is the likelier to be right about that.
 */
export const ContentImportModal: FC<ContentImportModalProps> = ({ onClose, onImported }) => {
    const { app } = useApp();
    const t = useTranslation();
    const contentFolderPath = useZenithStore((s) => s.settings.contentFolderPath);
    const library = useZenithStore((s) => s.contentItems);
    const types = useContentTypes();
    const seriesOn = useFeature('content.series');

    const [fileName, setFileName] = useState('');
    const [result, setResult] = useState<ImportResult | null>(null);
    /**
     * What the file would do, worked out once, when it is read. While an import
     * writes, every new note would otherwise move itself from "new" to "same"
     * under the user's eyes.
     */
    const [plan, setPlan] = useState<ImportPlan | null>(null);
    /** The series the new entries fall into, worked out with the plan. */
    const [series, setSeries] = useState<ImportSeries | null>(null);
    const [grouping, setGrouping] = useState(true);
    const [error, setError] = useState<string | null>(null);
    /** Updates left out, by the item's file. */
    const [skipped, setSkipped] = useState<Set<string>>(new Set());
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    /**
     * Which of the user's own types each source maps onto. Custom setups may
     * have renamed or removed the built-ins, so anything missing falls back to
     * a type that certainly exists rather than writing a dangling `type:`.
     */
    const typeMap: ImportTypeMap = useMemo(() => {
        const pick = (id: string) =>
            types.all.some((x) => x.id === id) ? id : types.typeOf(id).id;
        return {
            anime: pick('anime'),
            manga: pick('manga'),
            book: pick('book'),
            movie: pick('movie'),
        };
    }, [types]);

    const updates = useMemo(
        () => (plan ? plan.update.filter((u) => !skipped.has(u.item.filePath)) : []),
        [plan, skipped]
    );

    const readFile = async (file: File) => {
        setError(null);
        setResult(null);
        setPlan(null);
        setSeries(null);
        setFileName(file.name);
        try {
            const parsed = parseImport(await file.text(), typeMap, file.name);
            if (!parsed) {
                setError(t('content.import.unrecognised'));
                return;
            }
            const next = planImport(parsed, library);
            // Backward moves start left out; the rest are taken.
            setSkipped(new Set(next.update.filter((u) => u.backward).map((u) => u.item.filePath)));
            setPlan(next);
            setSeries(seriesOn ? planImportSeries(next, library) : null);
            setResult(parsed);
        } catch (err) {
            console.error('Zenith: could not read import file:', err);
            setError(t('content.import.unreadable'));
        }
    };

    const toggle = (u: ImportUpdate) =>
        setSkipped((prev) => {
            const next = new Set(prev);
            if (next.has(u.item.filePath)) next.delete(u.item.filePath);
            else next.add(u.item.filePath);
            return next;
        });

    const groups = seriesOn && grouping && series && series.count > 0 ? series : null;
    const work = (plan?.create.length ?? 0) + updates.length + (groups?.join.length ?? 0);

    const runImport = async () => {
        if (!plan || progress) return;
        setProgress({ done: 0, total: work });
        const writer = new ContentWriter(app);
        let done = 0;
        let ok = 0;

        for (const [index, entry] of plan.create.entries()) {
            try {
                // Unticked, not even the series an export names is written.
                const place = groups?.assign.get(index);
                await writer.createItem(contentFolderPath, {
                    ...entry,
                    tags: entry.tags ?? [],
                    series: place?.series,
                    seriesOrder: place?.seriesOrder,
                });
                ok++;
            } catch (err) {
                console.error('Zenith: could not import item:', entry.title, err);
            }
            setProgress({ done: ++done, total: work });
        }

        // An update writes the status alone: the export has no dates, and
        // stamping today on a status it changed would claim a finish nobody
        // recorded. See the import section of docs/…/content.md.
        for (const u of updates) {
            try {
                await writer.patch(u.item.filePath, {
                    ...(u.status ? { status: u.status } : {}),
                    ...(u.favorite !== undefined
                        ? { favorite: u.favorite ? true : undefined }
                        : {}),
                });
                ok++;
            } catch (err) {
                console.error('Zenith: could not update item:', u.item.title, err);
            }
            setProgress({ done: ++done, total: work });
        }

        // Library items the new parts continue join the series with them.
        for (const { item, series: name } of groups?.join ?? []) {
            try {
                await writer.setSeries(item.filePath, name);
                ok++;
            } catch (err) {
                console.error('Zenith: could not put item in series:', item.title, err);
            }
            setProgress({ done: ++done, total: work });
        }

        setProgress(null);
        await onImported?.();
        new Notice(
            ok === work
                ? t('content.import.doneBoth', {
                      created: plan.create.length,
                      updated: updates.length,
                  })
                : t('content.import.partial', { created: ok, total: work })
        );
        onClose();
    };

    const footer = (
        <>
            {groups || series?.count ? (
                <div className="zenith-import__switch">
                    <Switch
                        checked={grouping}
                        onChange={setGrouping}
                        label={t('content.series.importGroup')}
                    />
                    {t('content.series.importGroup')}
                </div>
            ) : (
                <span className="zenith-import__switch" />
            )}
            <button
                type="button"
                className="zenith-btn zenith-btn--cta"
                disabled={work === 0 || progress != null}
                onClick={() => void runImport()}
            >
                {progress && <Loader2 size={ICON.sm} className="zenith-spin" />}
                {progress
                    ? t('content.import.working', { done: progress.done, total: progress.total })
                    : t('content.import.run', { count: work })}
            </button>
        </>
    );

    const figures = result &&
        plan && [
            { id: 'new', value: plan.create.length, text: t('content.import.new') },
            {
                id: 'same',
                value: plan.same + plan.update.length,
                text: t('content.import.same'),
            },
            result.skipped > 0 && {
                id: 'untitled',
                value: result.skipped,
                text: t('content.import.untitled'),
            },
        ];

    return (
        <Modal
            title={t('content.import.title')}
            header={
                <div>
                    <h2 className="zenith-dialog__title">{t('content.import.title')}</h2>
                    <p className="zenith-import__sources">
                        {Object.values(FORMAT_LABEL).join(', ')}
                    </p>
                </div>
            }
            onClose={onClose}
            size="md"
            footer={plan ? footer : undefined}
        >
            <div className="zenith-import">
                <input
                    ref={inputRef}
                    type="file"
                    accept=".csv,.xml,text/csv,text/xml"
                    className="zenith-import__input"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void readFile(file);
                    }}
                />
                <div className="zenith-import__source">
                    {fileName ? <FileText size={ICON.lg} /> : <FileUp size={ICON.lg} />}
                    <span>
                        <b>{fileName || t('content.import.none')}</b>
                        {result ? (
                            <small>
                                {FORMAT_LABEL[result.format]},{' '}
                                {t.plural('content.import.found', result.items.length)}
                            </small>
                        ) : (
                            !fileName && <small>{t('content.import.intro')}</small>
                        )}
                    </span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--outline"
                        disabled={progress != null}
                        onClick={() => inputRef.current?.click()}
                    >
                        {t(fileName ? 'content.import.another' : 'content.import.choose')}
                    </button>
                </div>

                {error && <FailLine>{error}</FailLine>}

                {figures && plan && (
                    <>
                        <div className="zenith-cstats__figures">
                            {figures.map(
                                (f) =>
                                    f && (
                                        <div key={f.id}>
                                            <b>{f.value}</b>
                                            <span>{f.text}</span>
                                        </div>
                                    )
                            )}
                        </div>

                        {plan.create.length > 0 && (
                            <ul className="zenith-import__list">
                                {plan.create.slice(0, PREVIEW_ROWS).map((i, n) => (
                                    <li key={`${i.title}-${n}`}>
                                        <span className="zenith-import__name">
                                            {[i.title, i.creator].filter(Boolean).join(', ')}
                                        </span>
                                        <span className="zenith-import__how">
                                            {i.favorite && (
                                                <Loved label={t('content.favorite.filter')} />
                                            )}
                                            {[
                                                statusLabel(
                                                    t,
                                                    i.status,
                                                    i.type
                                                ).toLocaleLowerCase(),
                                                i.rating > 0 && i.rating,
                                            ]
                                                .filter(Boolean)
                                                .join(', ')}
                                        </span>
                                    </li>
                                ))}
                                {plan.create.length > PREVIEW_ROWS && (
                                    <li className="zenith-import__rest">
                                        {t('common.more', {
                                            count: plan.create.length - PREVIEW_ROWS,
                                        })}
                                    </li>
                                )}
                            </ul>
                        )}

                        {plan.update.length > 0 && (
                            <section className="zenith-import__updates">
                                <h3>
                                    {t('content.import.updates')}{' '}
                                    <small>{plan.update.length}</small>
                                </h3>
                                {plan.update.map((u) => {
                                    const on = !skipped.has(u.item.filePath);
                                    return (
                                        <button
                                            key={u.item.filePath}
                                            type="button"
                                            role="checkbox"
                                            aria-checked={on}
                                            className={`zenith-btn zenith-btn--word ${on ? 'is-picked' : ''}`}
                                            onClick={() => toggle(u)}
                                        >
                                            <CheckMark on={on} />
                                            <span className="zenith-import__name">
                                                {u.item.title}
                                            </span>
                                            <span className="zenith-import__how">
                                                {u.status && (
                                                    <>
                                                        {statusLabel(
                                                            t,
                                                            u.item.status,
                                                            u.item.type
                                                        ).toLocaleLowerCase()}
                                                        <ArrowRight size={ICON.xs} />
                                                        {statusLabel(
                                                            t,
                                                            u.status,
                                                            u.item.type
                                                        ).toLocaleLowerCase()}
                                                    </>
                                                )}
                                                {u.favorite !== undefined && (
                                                    <Loved
                                                        off={!u.favorite}
                                                        label={t(
                                                            u.favorite
                                                                ? 'content.favorite.add'
                                                                : 'content.favorite.remove'
                                                        )}
                                                    />
                                                )}
                                            </span>
                                        </button>
                                    );
                                })}
                                {plan.update.some((u) => u.backward) && (
                                    <p>{t('content.import.backward')}</p>
                                )}
                            </section>
                        )}
                    </>
                )}
            </div>
        </Modal>
    );
};

/** The name is on a span, not on the icon: Obsidian's tooltip throws on an
    `<svg>` that carries `aria-label`. */
const Loved: FC<{ label: string; off?: boolean }> = ({ label, off }) => (
    <span className="zenith-import__heart" role="img" aria-label={label}>
        <Heart size={ICON.xs} fill={off ? 'none' : 'currentColor'} />
    </span>
);
