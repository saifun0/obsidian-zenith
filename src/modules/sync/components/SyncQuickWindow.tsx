import React, { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { Menu } from 'obsidian';
import {
    ArrowDown,
    ArrowUp,
    Ellipsis,
    FileX,
    Folder,
    GitMerge,
    PenLine,
    Trash2,
    type LucideIcon,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { commaList } from '../../../core/commaList';
import { useTranslation } from '../../../core/i18n';
import { showMenuAt } from '../../../core/menuAt';
import { openDialog } from '../../../core/openDialog';
import { Meter } from '../../../components/shared/Meter';
import { Modal } from '../../../components/shared/Modal';
import { ICON } from '../../../components/shared/iconSize';
import { openZenithSettings } from '../../../settings/openSettings';
import { useZenithStore } from '../../../store';
import type { ZenithSettings } from '../../../store/settingsSlice';
import {
    ACTIONABLE_DECISIONS,
    DESTRUCTIVE_DECISIONS,
    type ForceDirection,
    type SyncDecision,
    type SyncPlan,
    type SyncPlanItem,
} from '../fileSyncTypes';
import { countLine, progressRatio, rateLine } from '../progressFormat';
import { relativeTime } from '../relativeTime';
import type { FileSyncStatus } from '../services/fileSync';
import { keepDeleted } from '../services/syncPlan';
import { quickWindow } from '../quickWindow';
import { needsLogin, topFolders } from '../quickFacts';
import { openNoteVersions } from './NoteVersionsWindow';
import type ZenithPlugin from '../../../main';

/** Rows before "N more", and after it: nobody reads four hundred names. */
const FEW = 5;
const MANY = 300;

/**
 * Vault sync, over whatever you were doing.
 *
 * Opened to answer one question — is everything passed on — so it looks at the
 * server at once and says what it found: the changes, each with the way it
 * goes, and the one button that carries them out. The other faces are the ways
 * a run stops: no network, a sign-in that ran out, files that did not go
 * through, and more deletions than usual.
 *
 * The plan it asked for itself is dropped when it closes: a plan left waiting
 * holds the automatic runs back. One the scheduler left for review stays.
 */
export const SyncQuickWindow: FC<{ onClose: () => void }> = ({ onClose }) => {
    const t = useTranslation();
    const { plugin } = useApp();
    const service = plugin.fileSync;
    const settings = useZenithStore((s) => s.settings);
    const updateSettings = useZenithStore((s) => s.updateSettings);

    const [status, setStatus] = useState<FileSyncStatus | null>(service?.getStatus() ?? null);
    const [forced, setForced] = useState<ForceDirection | null>(null);
    const [offline, setOffline] = useState(() => navigator.onLine === false);
    const [open, setOpen] = useState(false);
    const [stopping, setStopping] = useState(false);
    /** The plan on the status is one this window asked for. */
    const own = useRef(false);

    useEffect(() => {
        if (!service) return;
        quickWindow.open = true;
        service.refresh();
        setStatus(service.getStatus());
        const off = service.subscribe(setStatus);
        return () => {
            off();
            quickWindow.open = false;
            if (own.current && !service.getStatus().running) service.discard();
        };
    }, [service]);

    const look = async (direction: ForceDirection | null = null) => {
        if (!service) return;
        const none = navigator.onLine === false;
        setOffline(none);
        if (none || !service.getStatus().configured) return;
        setForced(direction);
        setOpen(false);
        own.current = true;
        const plan = await (direction ? service.forcePreview(direction) : service.preview());
        if (plan?.actionable === 0) service.discard();
    };

    // The look itself is the answer, so it is taken without being asked for —
    // unless a run is going, or a plan is already waiting to be read.
    useEffect(() => {
        const now = service?.getStatus();
        if (now && !now.running && !now.plan) void look();
        const back = () => void look();
        window.addEventListener('online', back);
        return () => window.removeEventListener('online', back);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
    }, []);

    const running = status?.running ?? false;
    useEffect(() => {
        if (!running) setStopping(false);
    }, [running]);

    const plan = status?.plan && status.plan.actionable > 0 ? status.plan : null;
    const rows = useMemo(() => (plan ? planRows(plan) : []), [plan]);
    const deletions = useMemo(
        () => (plan ? plan.items.filter((i) => DESTRUCTIVE_DECISIONS.has(i.decision)) : []),
        [plan]
    );

    if (!service || !status) return null;

    const toSettings = () => {
        onClose();
        openZenithSettings(plugin, 'sync');
    };
    const run = (what: SyncPlan) => {
        own.current = false;
        setOpen(false);
        void service.apply(what, true);
    };
    const where = remoteName(settings);
    const seen = Math.max(status.lastRunAt, status.checkedAt);
    const lastTime = commaList(t, [where, seen > 0 && relativeTime(t, seen)]);

    const button = (
        key: string,
        onClick: () => void,
        look: 'cta' | 'outline' | 'ghost' = 'cta'
    ) => (
        <button type="button" className={`zenith-btn zenith-btn--${look}`} onClick={onClick}>
            {t(key)}
        </button>
    );

    let title: string;
    let sub: ReactNode = null;
    let body: ReactNode = null;
    let actions: ReactNode = null;

    const failed = status.lastResult?.failed ?? [];
    const fresh = status.lastRunAt >= status.checkedAt;

    if (!status.configured) {
        title = t('sync.quick.state.off');
        sub = t('sync.quick.state.off.sub');
        actions = button('sync.quick.setUp', toSettings);
    } else if (running) {
        const p = status.progress;
        title = t(p ? 'sync.quick.state.busy' : 'sync.quick.state.comparing');
        sub = p ? commaList(t, [countLine(p), rateLine(p, Date.now(), t)]) : where;
        body = <Meter percent={p ? progressRatio(p) * 100 : 0} label={title} />;
        actions = p && (
            <button
                type="button"
                className="zenith-btn zenith-btn--outline"
                disabled={stopping}
                onClick={() => {
                    setStopping(true);
                    service.cancel();
                }}
            >
                {t(stopping ? 'sync.progress.stopping' : 'sync.progress.stop')}
            </button>
        );
    } else if (offline) {
        title = t('sync.quick.offline');
        sub = t('sync.quick.offline.sub');
        actions = button('sync.quick.check', () => void look(), 'outline');
    } else if (status.error) {
        const login = needsLogin(status.error);
        title = login ? t('sync.quick.login', { name: where }) : t('sync.quick.state.error');
        sub = login ? t('sync.quick.login.sub') : status.error;
        actions = login ? (
            <>
                {button('versions.later', onClose, 'ghost')}
                {button('sync.quick.login.do', toSettings)}
            </>
        ) : (
            button('sync.quick.retry', () => void look(), 'outline')
        );
    } else if (plan && deletions.length > 0 && (forced || plan.blocked) && !open) {
        const here = deletions.every(
            (i) => i.decision === 'remote_is_deleted_thus_also_delete_local'
        );
        title = t.plural(here ? 'sync.quick.drop.here' : 'sync.quick.drop.there', deletions.length);
        sub = forced
            ? t(`sync.files.force.${forced}.hint`)
            : t(here ? 'sync.quick.drop.here.sub' : 'sync.quick.drop.there.sub');
        body = (
            <ul className="zenith-syncq__list">
                {topFolders(deletions.map((i) => i.key)).map(([name, count]) => (
                    <Row key={name} icon={Folder} name={name || t('sync.quick.root')} warn>
                        {count}
                    </Row>
                ))}
            </ul>
        );
        actions = (
            <>
                <button
                    type="button"
                    className="zenith-btn zenith-btn--danger"
                    onClick={() => run(plan)}
                >
                    {t('sync.quick.drop')}
                </button>
                {button('sync.quick.drop.list', () => setOpen(true), 'outline')}
                {!forced && button('sync.quick.drop.keep', () => run(keepDeleted(plan)))}
            </>
        );
    } else if (plan) {
        const shown = rows.slice(0, open ? MANY : FEW);
        const rest = rows.length - shown.length;
        title = forced
            ? t(`sync.files.force.${forced}`)
            : t.plural('sync.quick.changes', plan.actionable);
        sub = lastTime;
        body = (
            <>
                <ul className="zenith-syncq__list">
                    {shown.map((item) => {
                        const act = ACTS[item.decision];
                        return (
                            <Row
                                key={item.key}
                                icon={act?.icon ?? GitMerge}
                                name={item.key}
                                note={renamedFrom(item, t)}
                                warn={act ? act.warn : true}
                            >
                                {t(act?.key ?? 'sync.act.merge')}
                            </Row>
                        );
                    })}
                </ul>
                {rest > 0 && !open && (
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link"
                        onClick={() => setOpen(true)}
                    >
                        {t('sync.quick.rest', { count: String(rest) })}
                    </button>
                )}
                {rest > 0 && open && (
                    <p className="zenith-dialog__sub">
                        {t('sync.quick.rest', { count: String(rest) })}
                    </p>
                )}
            </>
        );
        actions = button('sync.quick.apply', () => run(plan));
    } else if (failed.length > 0 && fresh) {
        title = t.plural('sync.quick.failed', failed.length);
        sub = t('sync.quick.failed.sub');
        body = (
            <ul className="zenith-syncq__list">
                {failed.slice(0, MANY).map((f) => (
                    <Row key={f.key} icon={FileX} name={f.key} note={f.error} warn />
                ))}
            </ul>
        );
        actions = (
            <>
                {button(
                    'sync.quick.skip',
                    () => {
                        const keys = failed.map((f) => f.key);
                        updateSettings({
                            syncExcludes: [...new Set([...settings.syncExcludes, ...keys])],
                        });
                        void look();
                    },
                    'ghost'
                )}
                {button('sync.quick.retry', () => void look(), 'outline')}
            </>
        );
    } else {
        const last = status.lastRun;
        const stopped = status.lastResult?.cancelled && fresh;
        title = t(
            stopped
                ? 'sync.progress.cancelled'
                : seen > 0
                  ? 'sync.quick.state.ok'
                  : 'sync.quick.state.never'
        );
        sub = commaList(t, [
            lastTime,
            !!last?.sent && t('sync.quick.sentCount', { count: String(last.sent) }),
            !!last?.received && t('sync.quick.receivedCount', { count: String(last.received) }),
        ]);
        body = <Unsettled plugin={plugin} status={status} />;
        actions = button(
            stopped ? 'sync.quick.retry' : 'common.done',
            stopped ? () => void look() : onClose
        );
    }

    const more = (e: React.MouseEvent) => {
        const menu = new Menu();
        for (const direction of ['push', 'pull'] as const) {
            menu.addItem((item) =>
                item
                    .setTitle(t(`sync.files.force.${direction}`))
                    .setIcon(direction === 'push' ? 'arrow-up-from-line' : 'arrow-down-to-line')
                    .setDisabled(running || offline)
                    .onClick(() => void look(direction))
            );
        }
        showMenuAt(menu, e);
    };

    return (
        <Modal
            title={title}
            size="md"
            className="zenith-syncq"
            quietStart
            onClose={onClose}
            footer={
                <>
                    <span className="zenith-dialog__aside">
                        {status.configured && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--word"
                                onClick={toSettings}
                            >
                                {t('sync.quick.settings')}
                            </button>
                        )}
                        {status.configured && (
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--icon"
                                aria-label={t('sync.quick.more')}
                                onClick={more}
                            >
                                <Ellipsis size={ICON.md} />
                            </button>
                        )}
                    </span>
                    {actions}
                </>
            }
        >
            {sub && <p className="zenith-dialog__sub">{sub}</p>}
            {body}
        </Modal>
    );
};

/** What happens to a file, in one word and one sign. */
const ACTS: Partial<Record<SyncDecision, { icon: LucideIcon; key: string; warn?: boolean }>> = {
    local_is_created_then_push: { icon: ArrowUp, key: 'sync.act.send' },
    local_is_modified_then_push: { icon: ArrowUp, key: 'sync.act.send' },
    remote_is_created_then_pull: { icon: ArrowDown, key: 'sync.act.get' },
    remote_is_modified_then_pull: { icon: ArrowDown, key: 'sync.act.get' },
    local_is_renamed_then_move_remote: { icon: PenLine, key: 'sync.act.rename' },
    remote_is_renamed_then_move_local: { icon: PenLine, key: 'sync.act.rename' },
    local_is_deleted_thus_also_delete_remote: {
        icon: Trash2,
        key: 'sync.act.dropThere',
        warn: true,
    },
    remote_is_deleted_thus_also_delete_local: {
        icon: Trash2,
        key: 'sync.act.dropHere',
        warn: true,
    },
};

/** The name a file is about to lose, on whichever side still has it. */
function renamedFrom(
    { key, renamed }: SyncPlanItem,
    t: (key: string, vars?: Record<string, string>) => string
): string | undefined {
    if (!renamed) return undefined;
    const old = renamed.local === key ? renamed.remote : renamed.local;
    return old === key ? undefined : t('sync.act.renamedFrom', { name: old });
}

/**
 * Deletions first, then what has to be settled, then the rest: a short list
 * that left a deletion under "12 more" would be hiding the one line that
 * cannot be put right by syncing again.
 */
function planRows(plan: SyncPlan): SyncPlanItem[] {
    const rank = (d: SyncDecision) =>
        DESTRUCTIVE_DECISIONS.has(d) ? 0 : d.startsWith('conflict') ? 1 : 2;
    return plan.items
        .filter((i) => ACTIONABLE_DECISIONS.has(i.decision))
        .sort((a, b) => rank(a.decision) - rank(b.decision));
}

const Row: FC<{
    icon: LucideIcon;
    name: string;
    note?: string;
    warn?: boolean;
    children?: ReactNode;
}> = ({ icon: Icon, name, note, warn, children }) => (
    <li className={warn ? 'is-warn' : undefined}>
        <Icon size={ICON.md} aria-hidden="true" />
        <span>
            {name}
            {note && <small>{note}</small>}
        </span>
        {children !== undefined && <em>{children}</em>}
    </li>
);

/** The notes the last run kept as two, with the way to make them one again. */
const Unsettled: FC<{ plugin: ZenithPlugin; status: FileSyncStatus }> = ({ plugin, status }) => {
    const t = useTranslation();
    const [settled, setSettled] = useState<readonly string[]>([]);
    const result = status.lastResult;
    const pairs = (result?.merges ?? []).flatMap((m) => {
        if (m.outcome !== 'kept_both' || settled.includes(m.key) || !m.key.endsWith('.md'))
            return [];
        const copy = result?.plan.items.find((i) => i.key === m.key)?.conflictCopyKey;
        return copy ? [{ path: m.key, copy }] : [];
    });
    if (pairs.length === 0) return null;
    return (
        <ul className="zenith-syncq__list">
            {pairs.map(({ path, copy }) => (
                <Row key={path} icon={GitMerge} name={path} warn>
                    <button
                        type="button"
                        className="zenith-btn zenith-btn--link"
                        onClick={() =>
                            openNoteVersions(plugin, path, copy, () =>
                                setSettled((now) => [...now, path])
                            )
                        }
                    >
                        {t('versions.open')}
                    </button>
                </Row>
            ))}
        </ul>
    );
};

/** The server, as its owner would name it. */
function remoteName(s: ZenithSettings): string {
    if (s.syncRemoteKind === 'dropbox') return 'Dropbox';
    if (s.syncRemoteKind === 'onedrive') return 'OneDrive';
    return s.syncRemoteKind === 's3' ? 'S3' : 'WebDAV';
}

export function openSyncQuick(plugin: ZenithPlugin): void {
    openDialog(plugin, (close) => <SyncQuickWindow onClose={close} />);
}
