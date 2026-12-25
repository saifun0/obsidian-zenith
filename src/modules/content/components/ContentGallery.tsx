import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type FC,
    type ReactNode,
} from 'react';
import { openNoteRepair } from './NoteRepairWindow';
import { Notice, Platform } from 'obsidian';
import { ChevronRight, Layers, Trash2, X } from 'lucide-react';
import type { ContentItem } from '../../../store/contentSlice';
import type { ContentStatus } from '../../../core/constants';
import { useFeature } from '../../../core/useFeature';
import { useApp } from '../../../context/AppContext';
import { confirmDelete } from '../../../core/ConfirmModal';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { Dropdown } from '../../../components/ui/fields';
import { ICON } from '../../../components/shared/iconSize';
import { PageEmpty } from '../../../components/shared/PageEmpty';
import { Rolling } from '../../../components/shared/Rolling';
import { useRowMotion } from '../../../components/shared/useRowMotion';
import { deleteItems, setItemsSeries, setItemsStatus } from '../services/contentActions';
import { byLetter } from '../services/cover';
import { groupSeries, partTitle, seriesKey, suggestSeriesName } from '../services/series';
import { STATUS_ORDER, statusLabel } from '../contentLabels';
import type { LibraryTypes } from '../useContentTypes';
import { ContentCard } from './ContentCard';
import { ContentRow } from './ContentRow';
import { ContentDetailModal } from './ContentDetailModal';
import { LetterIndex } from './LetterIndex';
import { LibraryFilter } from './LibraryFilter';
import { ResumeRow } from './ResumeRow';
import { SeriesCard } from './SeriesCard';
import { SeriesModal } from './SeriesModal';
import { SeriesRow } from './SeriesRow';
import { askSeriesName } from './seriesPrompt';
import type { LibraryView } from './useLibraryView';

interface ContentGalleryProps {
    /** The items to show — those of switched-off types already left out. */
    items: ContentItem[];
    types: LibraryTypes;
    view: LibraryView;
    loading?: boolean;
    selecting: boolean;
    onStopSelecting: () => void;
    /** Open the add form for a new part of a series. */
    onCreateInSeries?: (name: string, typeId: string) => void;
}

/** A line of the list or a cover of the shelf: one item, or a series of them. */
type Entry =
    | { kind: 'item'; id: string; title: string; item: ContentItem }
    | { kind: 'series'; id: string; title: string; key: string; parts: ContentItem[] };

/** From this many covers in the order of titles, the shelf is filed by letter. */
const LETTERS_FROM = 60;

/**
 * ContentGallery — the library's shelf: what you are in the middle of first,
 * then a cover for everything else, or a row for each, sorted by status.
 */
export const ContentGallery: FC<ContentGalleryProps> = ({
    items,
    types,
    view,
    loading,
    selecting,
    onStopSelecting,
    onCreateInSeries,
}) => {
    const t = useTranslation();
    const { app, plugin } = useApp();
    const broken = useZenithStore((s) => s.brokenNotes);
    const typeOf = types.typeOf;
    const patchContentItem = useZenithStore((s) => s.patchContentItem);
    const resumeOn = useFeature('content.resume');
    const seriesOn = useFeature('content.series');
    const focusId = useZenithStore((s) => s.focusContentId);
    const setFocusId = useZenithStore((s) => s.setFocusContentId);
    const { shown, query, look } = view;
    const phone = Platform.isPhone;

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [bulkBusy, setBulkBusy] = useState(false);
    /** Series unfolded in place, by where they are shown. Not kept: a list reopens short. */
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    /** The series whose own page is open, by key. */
    const [openSeries, setOpenSeries] = useState<string | null>(null);
    /** Finished on the shelf a moment ago, waiting to be scored. */
    const [finished, setFinished] = useState<ReadonlySet<string>>(new Set());

    useEffect(() => {
        if (!selecting) setPicked(new Set());
    }, [selecting]);

    // The dashboard widget hands over an id instead of opening the note, so a
    // click means the same thing there as it does here. Consumed immediately,
    // or clicking the same card twice would do nothing the second time.
    useEffect(() => {
        if (!focusId) return;
        setSelectedId(focusId);
        setFocusId(null);
    }, [focusId, setFocusId]);

    // Read back out of the live list rather than held: editing writes the
    // note, which re-parses the folder and replaces every item object.
    const selected = useMemo(
        () => (selectedId ? (items.find((i) => i.id === selectedId) ?? null) : null),
        [items, selectedId]
    );

    // Asked for one status, or for something by name, the answer is one list.
    const narrowed = query !== '' || view.filters > 0;
    const filtered = narrowed || view.type !== 'all';

    // "Continue" stands over the covers. The rows need none: their first
    // section is the same items, with the same "+1".
    const resume = useMemo(
        () =>
            narrowed || !resumeOn || look === 'rows'
                ? []
                : shown.filter((i) => i.status === 'in-progress' || finished.has(i.id)),
        [shown, narrowed, resumeOn, look, finished]
    );
    const shelf = useMemo(() => {
        const above = new Set(resume.map((i) => i.id));
        return above.size > 0 ? shown.filter((i) => !above.has(i.id)) : shown;
    }, [shown, resume]);

    const onFinished = useCallback(
        (item: ContentItem) => setFinished((was) => new Set(was).add(item.id)),
        []
    );
    const onLeave = useCallback(
        (item: ContentItem) =>
            setFinished((was) => new Set([...was].filter((id) => id !== item.id))),
        []
    );

    /** Every series of the library, for the name it goes by everywhere. */
    const allSeries = useMemo(() => groupSeries(items), [items]);

    /**
     * A run of items as entries: the parts of one series, two or more of them
     * here, folded into one where the first of them stands in the current
     * order. One part alone stays by itself.
     */
    const toEntries = useCallback(
        (list: ContentItem[]): Entry[] => {
            const groups = seriesOn ? groupSeries(list) : new Map<string, never>();
            const placed = new Set<string>();
            const out: Entry[] = [];
            for (const item of list) {
                const key = item.series?.trim() ? seriesKey(item.series) : '';
                const group = key ? groups.get(key) : undefined;
                if (!group || group.items.length < 2) {
                    out.push({ kind: 'item', id: item.id, title: item.title, item });
                    continue;
                }
                if (placed.has(key)) continue;
                placed.add(key);
                out.push({
                    kind: 'series',
                    id: `series:${key}`,
                    key,
                    title: allSeries.get(key)?.name ?? group.name,
                    parts: group.items,
                });
            }
            return out;
        },
        [allSeries, seriesOn]
    );
    const covers = useMemo(
        () => (look === 'covers' ? toEntries(shelf) : []),
        [look, shelf, toEntries]
    );
    const letters = useMemo(
        () =>
            view.sort === 'title' && covers.length >= LETTERS_FROM
                ? byLetter(covers, (entry) => entry.title)
                : null,
        [view.sort, covers]
    );

    /** The rows' sections: every status that has something, in the library's order. */
    const sections = useMemo(
        () =>
            look === 'rows'
                ? STATUS_ORDER.map((status) => ({
                      status,
                      items: shown.filter((i) => i.status === status),
                  })).filter((section) => section.items.length > 0)
                : [],
        [shown, look]
    );
    const labelOf = (status: ContentStatus) =>
        statusLabel(t, status, view.type === 'all' ? undefined : view.type);

    // Another filter: what stays glides to its new place, what goes fades out.
    const pageRef = useRef<HTMLDivElement>(null);
    useRowMotion(
        pageRef,
        look === 'covers'
            ? `${resume.map((i) => i.id).join()}|${covers.map((e) => e.id).join()}`
            : 'rows',
        {
            scene: `${look}|${letters ? 'letters' : ''}`,
            leaving: useMemo(() => new Set(items.map((i) => i.id)), [items]),
        }
    );

    // ── Selecting ───────────────────────────────────────────────────────────
    const pickedItems = useMemo(() => items.filter((i) => picked.has(i.id)), [items, picked]);
    const pick = (list: ContentItem[]) =>
        setPicked((was) => {
            const next = new Set(was);
            const all = list.every((i) => next.has(i.id));
            for (const { id } of list) {
                if (all) next.delete(id);
                else next.add(id);
            }
            return next;
        });
    const togglePicked = (item: ContentItem) => pick([item]);
    const pickedCount = (parts: ContentItem[]) => parts.filter((p) => picked.has(p.id)).length;

    /** Do one thing to all that is picked; nothing at all, twice at once. */
    const bulk = async (run: () => Promise<unknown>, failed: string) => {
        if (bulkBusy || pickedItems.length === 0) return;
        setBulkBusy(true);
        try {
            if ((await run()) !== false) setPicked(new Set());
        } catch (err) {
            console.error('Zenith: content action failed:', err);
            new Notice(t(failed));
        } finally {
            setBulkBusy(false);
        }
    };
    const bulkStatus = (next: ContentStatus) =>
        bulk(async () => {
            for (const { id, patch } of await setItemsStatus(app, pickedItems, next)) {
                patchContentItem(id, patch);
            }
        }, 'content.error.status');
    const bulkSeries = () =>
        bulk(async () => {
            const name = await askSeriesName(app, t, suggestSeriesName(pickedItems));
            if (!name) return false;
            await setItemsSeries(app, pickedItems, name);
        }, 'content.error.series');
    const bulkDelete = () =>
        bulk(async () => {
            if (!(await confirmDelete(app, t.plural('content.bulk.deleteConfirm', picked.size))))
                return false;
            const removed = await deleteItems(app, pickedItems);
            if (removed < pickedItems.length) new Notice(t('content.error.delete'));
            onStopSelecting();
        }, 'content.error.delete');

    // ── Drawing ─────────────────────────────────────────────────────────────
    const cover = (entry: Entry) =>
        entry.kind === 'item' ? (
            <ContentCard
                key={entry.id}
                item={entry.item}
                type={typeOf(entry.item.type)}
                onOpen={(i) => setSelectedId(i.id)}
                selectionMode={selecting}
                selected={picked.has(entry.item.id)}
                onToggleSelect={togglePicked}
            />
        ) : (
            <SeriesCard
                key={entry.id}
                id={entry.id}
                name={entry.title}
                parts={entry.parts}
                onOpen={() => setOpenSeries(entry.key)}
                selectionMode={selecting}
                picked={pickedCount(entry.parts)}
                onPickAll={() => pick(entry.parts)}
            />
        );

    const row = (item: ContentItem, series?: string) => (
        <ContentRow
            key={item.id}
            item={item}
            type={typeOf(item.type)}
            title={series ? partTitle(item.title, series) : undefined}
            onOpen={(i) => setSelectedId(i.id)}
            selectionMode={selecting}
            selected={picked.has(item.id)}
            onToggleSelect={togglePicked}
        />
    );
    /** A section's rows, series folded; `place` tells apart one series in two sections. */
    const rows = (list: ContentItem[], place: string) =>
        toEntries(list).map((entry) => {
            if (entry.kind === 'item') return row(entry.item);
            const id = `${place}|${entry.key}`;
            return (
                <SeriesRow
                    key={id}
                    name={entry.title}
                    parts={entry.parts}
                    typeOf={typeOf}
                    // A search opens the series it found parts in, so the parts show.
                    expanded={!!query || expanded.has(id)}
                    onToggle={() =>
                        setExpanded((was) => {
                            const next = new Set(was);
                            if (!next.delete(id)) next.add(id);
                            return next;
                        })
                    }
                    onOpen={() => setOpenSeries(entry.key)}
                    renderPart={(part) => row(part, entry.title)}
                    selectionMode={selecting}
                    picked={pickedCount(entry.parts)}
                    onPickAll={() => pick(entry.parts)}
                />
            );
        });

    // Placeholders stand in for a *first* load only: re-reading after an edit
    // would otherwise swap the shelf for them and back.
    if (loading && items.length === 0) {
        return (
            <div className="zenith-shelf__grid" aria-busy="true">
                {Array.from({ length: 12 }, (_, i) => (
                    <span key={i} className="zenith-skeleton zenith-shelf__blank" />
                ))}
            </div>
        );
    }

    const heading = (text: ReactNode, count: number, end?: ReactNode) => (
        <header className="zenith-shelf__head">
            <h2>
                {text}{' '}
                <small>
                    <Rolling value={count} />
                </small>
            </h2>
            {end}
        </header>
    );
    const order = phone && items.length > 0 && <LibraryFilter items={items} view={view} quiet />;

    return (
        <div className="zenith-shelf" ref={pageRef}>
            {selecting && (
                <div className="zenith-shelf__bulk">
                    <span>{t.plural('content.bulk.selected', picked.size)}</span>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        onClick={() => pick(shown)}
                    >
                        {t(
                            shown.length > 0 && picked.size === shown.length
                                ? 'content.bulk.none'
                                : 'content.bulk.all'
                        )}
                    </button>
                    {/* An action, not a setting: it never holds a value, so the
                        placeholder is always what it says. */}
                    <Dropdown
                        className="zenith-shelf__setstatus"
                        aria-label={t('content.bulk.setStatus')}
                        placeholder={t('content.bulk.setStatus')}
                        value=""
                        disabled={picked.size === 0 || bulkBusy}
                        options={STATUS_ORDER.map((s) => ({ value: s, label: labelOf(s) }))}
                        onChange={(v) => void bulkStatus(v as ContentStatus)}
                    />
                    {seriesOn && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--word"
                            disabled={picked.size === 0 || bulkBusy}
                            onClick={() => void bulkSeries()}
                        >
                            <Layers size={ICON.sm} /> {t('content.series.putIn')}
                        </button>
                    )}
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--word"
                        disabled={picked.size === 0 || bulkBusy}
                        onClick={() => void bulkDelete()}
                    >
                        <Trash2 size={ICON.sm} /> {t('common.delete')}
                    </button>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-shelf__stop"
                        aria-label={t('common.close')}
                        title={t('common.close')}
                        onClick={onStopSelecting}
                    >
                        <X size={ICON.md} />
                    </button>
                </div>
            )}

            {!narrowed && !selecting && broken.length > 0 && (
                <section className="zenith-shelf__part">
                    {heading(t('content.unread.title'), broken.length)}
                    <div className="zenith-shelf__grid">
                        {broken.map((note) => (
                            <button
                                key={note.filePath}
                                type="button"
                                className="zenith-shelf__broken"
                                onClick={() => openNoteRepair(plugin, note.filePath)}
                            >
                                <b>{note.filePath.split('/').pop()}</b>
                                <span>{t('content.unread.line', { line: String(note.line) })}</span>
                            </button>
                        ))}
                    </div>
                </section>
            )}

            {shown.length === 0 ? (
                <PageEmpty
                    lead={t(filtered ? 'content.noMatch' : 'content.empty')}
                    hint={filtered ? undefined : t('content.emptyHint')}
                >
                    {filtered && (
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--outline"
                            onClick={view.clear}
                        >
                            {t('common.clearFilters')}
                        </button>
                    )}
                </PageEmpty>
            ) : (
                <>
                    {resume.length > 0 && (
                        <section className="zenith-shelf__part">
                            {heading(t('content.continue'), resume.length)}
                            <div className="zenith-shelf__resume">
                                {resume.map((item) => (
                                    <ResumeRow
                                        key={item.id}
                                        item={item}
                                        type={typeOf(item.type)}
                                        onOpen={(i) => setSelectedId(i.id)}
                                        onFinished={onFinished}
                                        onLeave={onLeave}
                                        selectionMode={selecting}
                                        selected={picked.has(item.id)}
                                        onToggleSelect={togglePicked}
                                    />
                                ))}
                            </div>
                        </section>
                    )}

                    {(look === 'rows' ? narrowed || order : shelf.length > 0) && (
                        // By letter each has a heading of its own, and says how many.
                        <div className="zenith-shelf__named">
                            {(!letters || narrowed || order) &&
                                heading(
                                    t(narrowed ? 'content.found' : 'content.onShelf'),
                                    look === 'rows' ? shown.length : shelf.length,
                                    order
                                )}
                        </div>
                    )}
                    {narrowed && (
                        <div className="zenith-shelf__answers">
                            {[
                                view.status !== 'all' && {
                                    id: 'status',
                                    text: labelOf(view.status),
                                    drop: () => view.setStatus('all'),
                                },
                                view.favorites && {
                                    id: 'favorites',
                                    text: t('content.favorite.filter'),
                                    drop: () => view.setFavorites(false),
                                },
                                view.genre && {
                                    id: 'genre',
                                    text: view.genre,
                                    drop: () => view.setGenre(null),
                                },
                            ].map(
                                (answer) =>
                                    answer && (
                                        <button
                                            key={answer.id}
                                            type="button"
                                            className="zenith-chip is-accent"
                                            aria-label={`${t('common.clear')}: ${answer.text}`}
                                            onClick={answer.drop}
                                        >
                                            <span className="zenith-chip__text">{answer.text}</span>
                                            <X size={ICON.xs} aria-hidden="true" />
                                        </button>
                                    )
                            )}
                        </div>
                    )}

                    {look === 'rows' ? (
                        view.status !== 'all' ? (
                            // One status asked for: its rows, with no section round them.
                            <div className="zenith-crows">{rows(shown, 'flat')}</div>
                        ) : (
                            sections.map(({ status, items: list }) => {
                                const open = view.open.includes(status);
                                return (
                                    <section key={status} className="zenith-shelf__section">
                                        <button
                                            type="button"
                                            className="zenith-btn zenith-btn--word zenith-shelf__fold"
                                            aria-expanded={open}
                                            onClick={() => view.toggleSection(status)}
                                        >
                                            {labelOf(status)} <Rolling value={list.length} />
                                            <ChevronRight size={ICON.md} />
                                        </button>
                                        {open && (
                                            <div className="zenith-crows">{rows(list, status)}</div>
                                        )}
                                    </section>
                                );
                            })
                        )
                    ) : letters ? (
                        <div className="zenith-shelf__filed">
                            <div>
                                {letters.map(({ letter, entries }) => (
                                    <section
                                        key={letter}
                                        className="zenith-shelf__letter"
                                        data-letter={letter}
                                    >
                                        {heading(letter, entries.length)}
                                        <div className="zenith-shelf__grid is-many">
                                            {entries.map(cover)}
                                        </div>
                                    </section>
                                ))}
                            </div>
                            <LetterIndex letters={letters.map((g) => g.letter)} page={pageRef} />
                        </div>
                    ) : (
                        <div
                            className={`zenith-shelf__grid ${covers.length >= LETTERS_FROM ? 'is-many' : ''}`}
                        >
                            {covers.map(cover)}
                        </div>
                    )}
                </>
            )}

            {selected && (
                <ContentDetailModal
                    item={selected}
                    type={typeOf(selected.type)}
                    onClose={() => setSelectedId(null)}
                    onOpenSeries={
                        seriesOn
                            ? (key) => {
                                  setSelectedId(null);
                                  setOpenSeries(key);
                              }
                            : undefined
                    }
                />
            )}

            {seriesOn && openSeries && (
                <SeriesModal
                    seriesKey={openSeries}
                    onClose={() => setOpenSeries(null)}
                    onRenamed={setOpenSeries}
                    onOpenItem={(item) => {
                        setOpenSeries(null);
                        setSelectedId(item.id);
                    }}
                    onCreatePart={
                        onCreateInSeries
                            ? (name, typeId) => {
                                  setOpenSeries(null);
                                  onCreateInSeries(name, typeId);
                              }
                            : undefined
                    }
                />
            )}
        </div>
    );
};
