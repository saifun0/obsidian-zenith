import React, { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { LayoutGrid, Bell, Plus } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { useFeature } from '../../../core/useFeature';
import { NotificationCenterModal } from '../../../core/notifications/NotificationCenterModal';
import { useWaiting } from '../../../core/notifications/useWaiting';
import { DashboardGrid } from './DashboardGrid';
import { GRID_STACK_BREAKPOINT } from '../grid/gridTypes';
import { useElementWidth } from '../grid/useElementWidth';
import { DashboardHead } from './DashboardHead';
import { RitualEvening } from '../../journal/components/RitualEvening';
import { useEveningLeft } from '../../journal/components/useEveningLeft';
import { openQuickAdd } from '../../tasks/components/QuickAddWindow';
import { PageHead, type PageTool } from '../../../components/shared/PageHead';
import { useNow } from '../../../core/useNow';
import { toLocalIsoDate } from '../../../core/dateUtils';
import { backgroundClasses, backgroundStyle } from '../dashboardBackground';
import { pixelGradientImage, type PixelTheme } from '../pixelGradient';

import { ICON } from '../../../components/shared/iconSize';
/** The day the evening on the dashboard was last ended, on this device. */
const EVENING_KEY = 'zenith-dashboard-evening';

// ── Component ────────────────────────────────────────

export const DashboardApp: React.FC = () => {
    const { app, plugin } = useApp();
    const centerOn = useFeature('notify.center');

    const t = useTranslation();
    const [editing, setEditing] = useState(false);
    const [count, setCount] = useState(0);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const tasksOn = useZenithStore((s) => s.settings.activeModuleIds.includes('tasks'));

    const rootRef = useRef<HTMLDivElement>(null);
    const mainRef = useRef<HTMLDivElement>(null);
    const width = useElementWidth(mainRef);
    const narrow = width > 0 && width < GRID_STACK_BREAKPOINT;

    // The evening: from its hour until the day is ended here or by midnight.
    const eveningOn = useFeature('dashboard.evening');
    const ritualsOn = useFeature('journal.rituals');
    const eveningHour = useZenithStore((s) => s.settings.ritualEveningHour);
    const clock = useNow();
    const today = toLocalIsoDate(clock);

    // A bell only while something waits: what is over leaves by itself.
    const waiting = useWaiting(plugin.notifications, clock.getTime());
    const bell = centerOn && waiting.length > 0;
    const unread = waiting.filter((r) => !r.readAt).length;
    const [ended, setEnded] = useState(() => app.loadLocalStorage(EVENING_KEY) as string | null);
    const evening =
        eveningOn && ritualsOn && ended !== today && clock.getHours() >= eveningHour && !editing;
    const left = useEveningLeft(evening);
    const endDay = () => {
        app.saveLocalStorage(EVENING_KEY, today);
        setEnded(today);
    };

    const tools: PageTool[] = [
        {
            id: 'arrange',
            icon: LayoutGrid,
            glyph: 'layout-grid',
            label: t('dashboard.editLayout'),
            onClick: () => setEditing(true),
        },
        ...(bell
            ? [
                  {
                      id: 'notifications',
                      icon: Bell,
                      glyph: 'bell',
                      label:
                          unread > 0 ? `${t('notify.title')} · ${unread}` : t('notify.title'),
                      onClick: () => new NotificationCenterModal(plugin).open(),
                      count: unread,
                  },
              ]
            : []),
    ];

    // Esc is the quickest way out of edit mode.
    useEffect(() => {
        if (!editing) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setEditing(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [editing, setEditing]);

    /**
     * The wallpaper.
     *
     * Selected field by field rather than as one object: this sits in a
     * component that re-renders on every drag frame while arranging, and
     * subscribing to `settings` whole would rebuild the layer's style for each
     * of them.
     */
    // Switched off, the wallpaper is the same as none at all: no layer, no
    // request for the picture, cards at full strength.
    const bgOn = useFeature('dashboard.background');
    const savedBgSource = useZenithStore((s) => s.settings.dashboardBgSource);
    const bg = {
        dashboardBgSource: bgOn ? savedBgSource : ('none' as const),
        dashboardBgUrl: useZenithStore((s) => s.settings.dashboardBgUrl),
        dashboardBgPath: useZenithStore((s) => s.settings.dashboardBgPath),
        dashboardBgFit: useZenithStore((s) => s.settings.dashboardBgFit),
        dashboardBgDim: useZenithStore((s) => s.settings.dashboardBgDim),
        dashboardBgBlur: useZenithStore((s) => s.settings.dashboardBgBlur),
        dashboardCardOpacity: useZenithStore((s) => s.settings.dashboardCardOpacity),
        dashboardBgMobile: useZenithStore((s) => s.settings.dashboardBgMobile),
    };
    // The pixels are drawn for the theme: light on graphite in a dark one,
    // graphite on pale grey in a light one — and redrawn when it changes.
    const pixelOn = bg.dashboardBgSource === 'pixel';
    const [theme, setTheme] = useState<PixelTheme>(() =>
        document.body.classList.contains('theme-light') ? 'light' : 'dark'
    );
    useEffect(() => {
        if (!pixelOn) return;
        const read = () =>
            setTheme(document.body.classList.contains('theme-light') ? 'light' : 'dark');
        read();
        const ref = app.workspace.on('css-change', read);
        return () => app.workspace.offref(ref);
    }, [app, pixelOn]);
    const pixel = useMemo(() => (pixelOn ? pixelGradientImage(theme) : ''), [pixelOn, theme]);

    const bgStyle = useMemo(
        () => backgroundStyle(bg, (path) => app.vault.adapter.getResourcePath(path), pixel),
        // Every field of `bg` is read; the object itself is new each render.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Listing `bg` itself would defeat this: the object is rebuilt every render, so the fields are named one by one on purpose.
        [
            app,
            pixel,
            bg.dashboardBgSource,
            bg.dashboardBgUrl,
            bg.dashboardBgPath,
            bg.dashboardBgFit,
            bg.dashboardBgDim,
            bg.dashboardBgBlur,
            bg.dashboardCardOpacity,
        ]
    );
    const bgClasses = backgroundClasses(bg, bgStyle !== null);

    // How tall the pane is: the wallpaper is drawn that size and holds still
    // while the board scrolls over it, and a stylesheet cannot ask how tall
    // its scroller is. Measured only while there is a wallpaper to size.
    const [viewHeight, setViewHeight] = useState(0);
    const hasWallpaper = bgStyle !== null;
    useEffect(() => {
        const pane = hasWallpaper ? rootRef.current?.closest<HTMLElement>('.view-content') : null;
        if (!pane) return;
        const measure = () => setViewHeight(pane.clientHeight);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(pane);
        return () => observer.disconnect();
    }, [hasWallpaper]);

    return (
        <div
            ref={rootRef}
            className={`zenith-dashboard ${bgClasses}`}
            style={
                viewHeight > 0
                    ? ({ '--zenith-dash-view-h': `${viewHeight}px` } as CSSProperties)
                    : undefined
            }
        >
            {/* The wallpaper, as a layer of its own rather than a background on
                the board: it has to sit under the cards and over nothing, and
                it carries a scrim the board is read through. `aria-hidden`
                because it is decoration — a screen reader announcing a
                photograph would be announcing furniture. */}
            {bgStyle && <div className="zenith-dashboard__bg" style={bgStyle} aria-hidden="true" />}

            <div ref={mainRef} className="zenith-dashboard__main">
                {editing ? (
                    <PageHead
                        title={t('dashboard.arrange')}
                        lead={
                            narrow
                                ? undefined
                                : `${t.plural('dashboard.arrange.count', count)} ${t('dashboard.arrange.how')}`
                        }
                        main={
                            <>
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--word"
                                    onClick={() =>
                                        updateSettings({
                                            dashboardLayout: [],
                                            hiddenWidgetIds: [],
                                            widgetOrder: [],
                                        })
                                    }
                                >
                                    {t('settings.widgets.reset')}
                                </button>
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--cta"
                                    onClick={() => setEditing(false)}
                                >
                                    {t('dashboard.doneEditing')}
                                </button>
                            </>
                        }
                    />
                ) : (
                    <DashboardHead
                        narrow={narrow}
                        tools={tools}
                        evening={evening ? left : null}
                        main={
                            tasksOn && (
                                <button
                                    type="button"
                                    className="zenith-btn zenith-btn--cta"
                                    onClick={() => openQuickAdd(plugin)}
                                >
                                    <Plus size={ICON.md} />
                                    {t('dashboard.addTask')}
                                </button>
                            )
                        }
                    />
                )}

                {evening && (
                    <section className="zenith-dashboard__evening">
                        <RitualEvening inPage onClose={endDay} />
                    </section>
                )}

                <DashboardGrid editing={editing} onEditingChange={setEditing} onCount={setCount} />
            </div>
        </div>
    );
};
