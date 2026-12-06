import React, { useEffect, useMemo, useState, type FC } from 'react';
import { Keymap, Menu, TFile, type PaneType } from 'obsidian';
import {
    Compass,
    File,
    FileText,
    FolderOpen,
    Globe,
    LayoutGrid,
    Plus,
    Unlink,
    X,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useZenithStore } from '../../../store';
import { useTranslation } from '../../../core/i18n';
import { pickVaultFile } from '../../../components/shared/VaultFilePickerModal';
import { DynamicIcon } from '../../../components/shared/DynamicIcon';
import { useWidgetConfig } from '../../dashboard/widgetConfig';
import { WidgetEmpty } from '../../dashboard/components/WidgetEmpty';
import type { DashboardWidgetProps, WidgetSettingsProps } from '../../dashboard/widgets';
import {
    navActionLabel,
    runNavAction,
    useNavActions,
    type NavActionDefinition,
} from '../../navigator/navigation';
import { applyOrder } from '../../navigator/panel';
import {
    linkLabel,
    linkPath,
    linksShown,
    normalizeLinksSettings,
    parseLink,
    screenTarget,
    type LinkItem,
    type ParsedLink,
} from '../links';

import { ICON } from '../../../components/shared/iconSize';
/**
 * Bumps when the vault gains, loses or renames a file — the three things that
 * change whether a link leads anywhere — and when Obsidian has finished
 * working out what links to what, which at startup is after the board is
 * already on screen.
 */
function useVaultShape(): number {
    const { app } = useApp();
    const [shape, setShape] = useState(0);

    useEffect(() => {
        const bump = () => setShape((n) => n + 1);
        const vaultRefs = [
            app.vault.on('create', bump),
            app.vault.on('delete', bump),
            app.vault.on('rename', bump),
        ];
        const resolved = app.metadataCache.on('resolved', bump);
        return () => {
            vaultRefs.forEach((ref) => app.vault.offref(ref));
            app.metadataCache.offref(resolved);
        };
    }, [app]);

    return shape;
}

/**
 * View types with at least one open leaf: a screen that is open already is
 * marked, and a press goes to its tab instead of opening another.
 */
function useOpenViewTypes(): Set<string> {
    const { app } = useApp();
    const [open, setOpen] = useState<Set<string>>(() => new Set());

    useEffect(() => {
        const read = () => {
            const types = new Set<string>();
            app.workspace.iterateAllLeaves((leaf) => {
                types.add(leaf.view.getViewType());
            });
            setOpen(types);
        };
        read();
        // `layout-change` covers opening, closing and moving a leaf; the active
        // tab changing on its own doesn't alter what is open.
        const ref = app.workspace.on('layout-change', read);
        return () => app.workspace.offref(ref);
    }, [app]);

    return open;
}

/**
 * Zenith's screens: every one by id, and the ids a card never set up shows —
 * the side panel's, in its order and without the ones hidden there.
 */
function useScreens(): { byId: Map<string, NavActionDefinition>; shown: string[] } {
    const actions = useNavActions();
    const order = useZenithStore((s) => s.settings.navigatorOrder);
    const hidden = useZenithStore((s) => s.settings.navigatorHiddenActions);
    return useMemo(
        () => ({
            byId: new Map(actions.map((a) => [a.id, a])),
            shown: applyOrder(actions, order)
                .filter((a) => !hidden.includes(a.id))
                .map((a) => a.id),
        }),
        [actions, order, hidden]
    );
}

/**
 * The places a day goes back to: Zenith's screens, notes and addresses, a row
 * each, all in view. It took over from the navigation launcher, and a card
 * nobody has set up is that launcher.
 *
 * A note opens where a click in a note would open it — a new tab with the
 * modifier held. A row whose note is not in the vault is drawn struck out and
 * opens nothing: Obsidian would otherwise answer the click by creating an
 * empty note of that name, which is not what a bookmark is for. A screen whose
 * module is off is not drawn at all — it is not there, not broken.
 */
export const LinksWidget: FC<DashboardWidgetProps> = ({ instanceId = 'picture.links' }) => {
    const { app, plugin } = useApp();
    const t = useTranslation();
    const [config] = useWidgetConfig(instanceId, normalizeLinksSettings);
    const screens = useScreens();
    const openViews = useOpenViewTypes();
    // Read for its changes only: the lookups below go to the vault directly.
    useVaultShape();

    const rows = linksShown(config.links, screens.shown)
        .map((item, i) => {
            const parsed = parseLink(item.target);
            const screen = parsed.kind === 'screen' ? screens.byId.get(parsed.id) : undefined;
            return { item, i, parsed, screen };
        })
        .filter(
            (row) => row.parsed.kind !== 'empty' && !(row.parsed.kind === 'screen' && !row.screen)
        );

    if (rows.length === 0) {
        return <WidgetEmpty settings>{t('utilities.links.empty')}</WidgetEmpty>;
    }

    const fileOf = (parsed: ParsedLink): TFile | null =>
        parsed.kind === 'vault'
            ? app.metadataCache.getFirstLinkpathDest(linkPath(parsed.linktext), '')
            : null;

    const open = (
        parsed: ParsedLink,
        screen: NavActionDefinition | undefined,
        newTab: PaneType | boolean
    ) => {
        if (screen) {
            void runNavAction(screen, { app, plugin }, { newTab: !!newTab });
        } else if (parsed.kind === 'url') {
            window.open(parsed.href, '_blank');
        } else if (parsed.kind === 'vault') {
            void app.workspace.openLinkText(parsed.linktext, '', newTab);
        }
    };

    return (
        <ul className="zenith-ulinks">
            {rows.map(({ item, i, parsed, screen }) => {
                const file = fileOf(parsed);
                const dead = parsed.kind === 'refused' || (parsed.kind === 'vault' && !file);
                const isOpen = !!screen?.viewType && openViews.has(screen.viewType);
                const label = screen
                    ? item.label.trim() || navActionLabel(screen, t)
                    : linkLabel(item);
                const icon = screen ? (
                    <DynamicIcon
                        name={screen.icon}
                        size={ICON.sm}
                        fallback={Compass}
                        className="zenith-wline__icon"
                    />
                ) : (
                    (() => {
                        const Icon =
                            parsed.kind === 'url'
                                ? Globe
                                : dead
                                  ? Unlink
                                  : file?.extension === 'md'
                                    ? FileText
                                    : File;
                        return <Icon size={ICON.sm} className="zenith-wline__icon" />;
                    })()
                );
                return (
                    <li key={i}>
                        <button
                            type="button"
                            className={`zenith-wline zenith-ulinks__row${dead ? ' is-dead' : ''}${isOpen ? ' is-open' : ''}`}
                            title={
                                dead
                                    ? t('utilities.links.dead')
                                    : isOpen
                                      ? `${label} — ${t('nav.alreadyOpen')}`
                                      : screen
                                        ? label
                                        : item.target.trim()
                            }
                            aria-disabled={dead}
                            onClick={(e) => {
                                if (!dead) open(parsed, screen, Keymap.isModEvent(e.nativeEvent));
                            }}
                            // A middle click opens a new tab, as everywhere in Obsidian.
                            onAuxClick={(e) => {
                                if (e.button !== 1 || dead) return;
                                e.preventDefault();
                                open(parsed, screen, true);
                            }}
                        >
                            {icon}
                            <span className="zenith-wline__name">{label}</span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
};

/** A field on the back of a card, which must not start a drag or a flip. */
const stop = (e: React.PointerEvent) => e.stopPropagation();

export const LinksSettings: FC<WidgetSettingsProps> = ({ instanceId }) => {
    const { app } = useApp();
    const t = useTranslation();
    const [config, setConfig] = useWidgetConfig(instanceId, normalizeLinksSettings);
    const screens = useScreens();

    // A card never set up shows the screens; the first change on its back
    // makes that list its own, so what was on the front is what is edited.
    const links = linksShown(config.links, screens.shown);

    const setLink = (i: number, patch: Partial<LinkItem>) =>
        setConfig({ links: links.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

    const add = (target = '') => setConfig({ links: [...links, { target, label: '' }] });

    const pickScreen = (e: React.MouseEvent) => {
        const have = new Set(
            links.flatMap((l) => {
                const parsed = parseLink(l.target);
                return parsed.kind === 'screen' ? [parsed.id] : [];
            })
        );
        const menu = new Menu();
        for (const def of applyOrder([...screens.byId.values()], screens.shown)) {
            if (have.has(def.id)) continue;
            menu.addItem((item) =>
                item
                    .setTitle(navActionLabel(def, t))
                    .setIcon(def.icon ?? 'compass')
                    .onClick(() => add(screenTarget(def.id)))
            );
        }
        menu.showAtMouseEvent(e.nativeEvent);
    };

    return (
        <div className="zenith-ulinks-settings">
            {links.map((link, i) => {
                const parsed = parseLink(link.target);
                const screen = parsed.kind === 'screen' ? screens.byId.get(parsed.id) : undefined;
                const name = screen ? navActionLabel(screen, t) : undefined;
                return (
                    <div key={i} className="zenith-ulinks-settings__row">
                        {parsed.kind === 'screen' ? (
                            <span className="zenith-ulinks-settings__screen">
                                <DynamicIcon
                                    name={screen?.icon}
                                    size={ICON.xs}
                                    fallback={Compass}
                                />
                                <span>{name ?? parsed.id}</span>
                            </span>
                        ) : (
                            <input
                                type="text"
                                className="zenith-input zenith-input--sm is-mono zenith-ulinks-settings__target"
                                value={link.target}
                                placeholder={t('utilities.links.target')}
                                aria-label={t('utilities.links.target')}
                                spellCheck={false}
                                onChange={(e) => setLink(i, { target: e.target.value })}
                                onPointerDown={stop}
                            />
                        )}
                        <input
                            type="text"
                            className="zenith-input zenith-input--sm zenith-ulinks-settings__label"
                            value={link.label}
                            placeholder={
                                name ??
                                (linkLabel({ target: link.target, label: '' }) ||
                                    t('utilities.links.name'))
                            }
                            aria-label={t('utilities.links.name')}
                            onChange={(e) => setLink(i, { label: e.target.value })}
                            onPointerDown={stop}
                        />
                        <button
                            type="button"
                            className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--sm"
                            aria-label={t('utilities.links.remove')}
                            title={t('utilities.links.remove')}
                            onClick={() => setConfig({ links: links.filter((_, j) => j !== i) })}
                        >
                            <X size={ICON.xs} />
                        </button>
                    </div>
                );
            })}
            <div className="zenith-ulinks-settings__add">
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                    onClick={pickScreen}
                >
                    <LayoutGrid size={ICON.xs} />
                    {t('utilities.links.addScreen')}
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                    onClick={() =>
                        pickVaultFile(app, t('utilities.pick.file'), (path) => add(path))
                    }
                >
                    <FolderOpen size={ICON.xs} />
                    {t('utilities.links.addNote')}
                </button>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--ghost zenith-btn--sm"
                    onClick={() => add()}
                >
                    <Plus size={ICON.xs} />
                    {t('utilities.links.addLink')}
                </button>
            </div>
        </div>
    );
};
