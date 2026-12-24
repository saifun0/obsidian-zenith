import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Scope } from 'obsidian';
import { X } from 'lucide-react';
import { translateNow } from '../../core/i18n';
import { AppContext } from '../../context/AppContext';

import { ICON } from './iconSize';
interface ModalProps {
    /** Accessible name; rendered as the header title unless `header` is given. */
    title?: string;
    /**
     * Custom header content, replacing the plain title. Pass `null` to drop the
     * header row entirely — the close button then floats over the panel (used by
     * edge-to-edge layouts like the poster detail view).
     */
    header?: React.ReactNode | null;
    /**
     * What the floating close button stands on, where there is no header: a
     * picture, which needs a dark chip under it, or the dialog's own paper,
     * where that chip was a black square in the corner of a white page.
     */
    closeOn?: 'picture' | 'paper';
    /** Sticky footer (actions). */
    footer?: React.ReactNode;
    onClose: () => void;
    /** Width preset. `full` lets the panel use the whole viewport width budget. */
    size?: 'sm' | 'md' | 'lg';
    /** Extra class on the panel, for per-modal layout. */
    className?: string;
    /** Drop the default padded body wrapper (for edge-to-edge layouts). */
    bare?: boolean;
    /**
     * Open without the focus in the first field: on a phone that raises the
     * keyboard over half of what was opened to be read.
     */
    quietStart?: boolean;
    children: React.ReactNode;
}

/**
 * When true, a dialog draws where it stands instead of portalling over the app.
 *
 * Only the debug page's modal catalogue sets it, to show a dialog as a specimen
 * inside the settings pane. In place, the shell drops everything that belongs
 * to being on top of the app: the portal, the fixed scrim, Escape, the body
 * scroll lock, the focus grab. A specimen that locked the page it is shown on
 * would be a bug in the page, not a picture of the dialog.
 */
export const DialogInlineContext = createContext(false);

/** Nesting depth of stacked React `<Modal>` dialogs, so child modals always sit and act above parents. */
const ModalDepthContext = createContext(0);

/**
 * Whether a key was pressed in an Obsidian modal opened over this dialog — the
 * vault picture list opened from a form, say.
 */
function fromModalAbove(e: KeyboardEvent, panel: HTMLElement | null, depth: number): boolean {
    const target = e.target as Partial<Element> | null;
    const obsModal = target?.closest?.('.modal-container');
    if (obsModal && panel) {
        if (!obsModal.isConnected) return true;
        if ((panel.compareDocumentPosition(obsModal) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) {
            return true;
        }
    }
    const zenithDialog = target?.closest?.(
        '.zenith-dialog:not(.zenith-dialog--inline)'
    ) as HTMLElement | null;
    if (!zenithDialog || !panel || zenithDialog.contains(panel)) return false;
    if (!zenithDialog.isConnected) return true;
    const otherDepth = Number(zenithDialog.dataset.modalDepth ?? 0);
    if (otherDepth !== depth) return otherDepth > depth;
    return (panel.compareDocumentPosition(zenithDialog) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/** Whether another modal or higher-depth Zenith dialog is currently stacked over `panel`. */
function hasModalAbove(panel: HTMLElement | null, host: Document, depth: number): boolean {
    if (!panel) return false;
    const obsModals = host.querySelectorAll('.modal-container');
    for (const layer of obsModals) {
        if (layer.contains(panel)) continue;
        if ((panel.compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) {
            return true;
        }
    }
    const dialogs = host.querySelectorAll<HTMLElement>(
        '.zenith-dialog:not(.zenith-dialog--inline)'
    );
    for (const dialog of dialogs) {
        if (dialog.contains(panel)) continue;
        const otherDepth = Number(dialog.dataset.modalDepth ?? 0);
        if (otherDepth > depth) return true;
        if (
            otherDepth === depth &&
            (panel.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
        ) {
            return true;
        }
    }
    return false;
}

/**
 * Modal — the shared portal dialog shell.
 *
 * Portals to `<body>`, so the root carries `zenith-root` to re-declare the
 * design tokens and the lucide icon-size guard (portal token-scope gotcha).
 * Handles Escape, scrim clicks, background scroll locking, initial focus and a
 * Tab focus trap. On narrow screens the panel becomes a bottom sheet that can
 * grow to full height — the same markup adapts to phone, tablet and desktop.
 */
export const Modal: React.FC<ModalProps> = ({
    title,
    header,
    closeOn = 'picture',
    footer,
    onClose,
    size = 'md',
    className = '',
    bare = false,
    quietStart = false,
    children,
}) => {
    const panelRef = useRef<HTMLDivElement>(null);
    const inline = useContext(DialogInlineContext);
    const depth = useContext(ModalDepthContext);
    // Not `useApp()`: the shell is also drawn where there is no app to ask —
    // a test, a specimen — and has nothing to tell Obsidian there.
    const keymap = useContext(AppContext)?.app.keymap;
    // The window the user is working in, fixed for the dialog's life. Not the
    // global `document`, which is always the main window's: a dialog opened
    // from the settings window would otherwise open behind it.
    const [host] = useState(() => activeDocument);

    // The latest `onClose`, read when Escape is pressed rather than named in
    // the effect below. Most callers pass an arrow written in place, which is
    // a new function on every render; as a dependency it re-ran the effect on
    // every keystroke in the form, and the effect's "focus the first field"
    // took the cursor out of whichever field was being typed in.
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    // Read once, as the dialog opens.
    const quietRef = useRef(quietStart);

    // The dialog's key handler, for the dialog's own root as well as the
    // window: see the root's `onKeyDown`.
    const keyRef = useRef<((e: KeyboardEvent) => void) | null>(null);

    // Leaving takes a moment when the dialog is the one that ends itself: the
    // cross, Escape, a click on the scrim. It fades and sinks (a sheet on the
    // phone drops back down) and only then tells the caller, which unmounts it.
    // A dialog that was there one frame and gone the next read as a crash, and
    // it was the one surface whose arrival moved and whose departure did not.
    //
    // A close the caller makes itself — "Save", a choice in a picker — still
    // unmounts at once: the caller owns that moment and often has a next
    // surface to show, which should not wait behind this one's exit.
    const [leaving, setLeaving] = useState(false);
    const requestClose = useCallback(() => {
        if (inline) onCloseRef.current();
        else setLeaving(true);
    }, [inline]);

    useEffect(() => {
        if (!leaving) return;
        const panel = panelRef.current;
        const win = host.defaultView ?? window;
        // As long as the stylesheet says the exit takes, read once the exit
        // class is on: nothing at all with motion off or reduced, where the
        // rule that would run it has no duration. A timer rather than
        // `animationend`, which never fires on a node that is hidden.
        const secs = panel ? parseFloat(win.getComputedStyle(panel).animationDuration) || 0 : 0;
        if (secs === 0) {
            onCloseRef.current();
            return;
        }
        const timer = win.setTimeout(() => onCloseRef.current(), secs * 1000);
        return () => win.clearTimeout(timer);
    }, [leaving, host]);

    useEffect(() => {
        if (inline) return;
        const win = host.defaultView ?? window;
        const prevFocus =
            host.activeElement instanceof HTMLElement && host.activeElement !== host.body
                ? host.activeElement
                : null;

        const onKey = (e: KeyboardEvent) => {
            if (
                fromModalAbove(e, panelRef.current, depth) ||
                hasModalAbove(panelRef.current, host, depth)
            ) {
                return;
            }
            if (e.key === 'Escape') {
                // Taken already by a control inside — a search field clearing
                // its query, a menu closing. Its stopPropagation does not
                // always reach this far (a React handler stops React's copy of
                // the event), and the field emptied and the dialog shut at once.
                if (e.defaultPrevented) return;
                e.stopPropagation();
                requestClose();
                return;
            }
            if (e.key !== 'Tab' || !panelRef.current) return;

            const focusable = panelRef.current.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = host.activeElement as HTMLElement | null;
            if (e.shiftKey && (active === first || !panelRef.current.contains(active))) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && active === last) {
                e.preventDefault();
                first.focus();
            }
        };

        // Bubble phase, not capture: a control inside the dialog (an open
        // dropdown) can then take Escape for itself via stopPropagation. In
        // capture phase the dialog would always win and close out from under it.
        // This hears only keys pressed outside the dialog; its own root hands
        // it the rest (`keyRef`).
        win.addEventListener('keydown', onKey);
        keyRef.current = onKey;

        // Obsidian hears a key before the page does, and gives it to whatever is
        // on top of its own stack — which this dialog was not on. So Escape
        // here also closed the Obsidian modal underneath: a project's form,
        // with everything typed into it, when its icon picker was dismissed.
        // And every hotkey still fired, into the note behind.
        //
        // An empty scope on top of the stack says "this is the top now". It
        // binds nothing itself — the keys are heard above, in the page — it
        // only stops them reaching what is below.
        const scope = keymap ? new Scope() : null;
        if (scope) keymap?.pushScope(scope);
        const prevOverflow = host.body.style.overflow;
        host.body.setCssStyles({ overflow: 'hidden' });

        // Focus the first meaningful control, skipping the close button —
        // once, when the dialog opens.
        const timer = win.setTimeout(() => {
            if (quietRef.current) return panelRef.current?.focus({ preventScroll: true });
            const target = panelRef.current?.querySelector<HTMLElement>(
                'input:not([type="hidden"]), textarea, select, [data-autofocus]'
            );
            target?.focus();
        }, 0);

        return () => {
            win.removeEventListener('keydown', onKey);
            keyRef.current = null;
            if (scope) keymap?.popScope(scope);
            host.body.setCssStyles({ overflow: prevOverflow });
            win.clearTimeout(timer);
            if (prevFocus?.isConnected) {
                prevFocus.focus({ preventScroll: true });
            }
        };
    }, [inline, host, keymap, depth, requestClose]);

    const dialog = (
        <ModalDepthContext.Provider value={inline ? depth : depth + 1}>
            <div
                className={`zenith-root zenith-dialog${inline ? ' zenith-dialog--inline' : ''}${leaving ? ' is-leaving' : ''}`}
                data-modal-depth={inline ? undefined : depth}
                // Obsidian's native bars stand over the page; this is how they
                // are told to step aside for what is drawn over the app.
                data-covers-native-chrome={inline ? undefined : true}
                style={!inline && depth > 0 ? { zIndex: 100 + depth * 10 } : undefined}
                role="presentation"
                onMouseDown={inline ? undefined : requestClose}
                // A key pressed in the dialog stops here, so it does not bubble
                // through React to whatever drew the dialog — a task's row,
                // whose own keys would answer it. React stops the page's copy
                // of the event with it, here, short of the window the dialog
                // listens on: Escape stopped closing any dialog at all. So it
                // is handled here first.
                onKeyDown={
                    inline
                        ? undefined
                        : (e) => {
                              keyRef.current?.(e.nativeEvent);
                              e.stopPropagation();
                          }
                }
            >
                <div
                    ref={panelRef}
                    className={`zenith-dialog__panel zenith-dialog__panel--${size} ${className}`}
                    role="dialog"
                    aria-modal={!inline}
                    tabIndex={quietStart ? -1 : undefined}
                    aria-label={title}
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    {header === null ? (
                        <button
                            type="button"
                            className={`zenith-btn zenith-btn--${closeOn === 'paper' ? 'ghost' : 'veil'} zenith-btn--icon zenith-btn--md zenith-dialog__close zenith-dialog__close--floating`}
                            onClick={requestClose}
                            aria-label={translateNow('a11y.close')}
                        >
                            <X size={ICON.lg} />
                        </button>
                    ) : (
                        <div className="zenith-dialog__header">
                            {header ?? <h2 className="zenith-dialog__title">{title}</h2>}
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md zenith-dialog__close"
                                onClick={requestClose}
                                aria-label={translateNow('a11y.close')}
                            >
                                <X size={ICON.lg} />
                            </button>
                        </div>
                    )}

                    <div
                        className={
                            bare
                                ? 'zenith-dialog__body zenith-dialog__body--bare'
                                : 'zenith-dialog__body'
                        }
                    >
                        {children}
                    </div>

                    {footer && <div className="zenith-dialog__footer">{footer}</div>}
                </div>
            </div>
        </ModalDepthContext.Provider>
    );

    return inline ? dialog : createPortal(dialog, host.body);
};
