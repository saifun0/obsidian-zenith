import { useSyncExternalStore } from 'react';
import type { ComponentType } from 'react';
import type { Translator } from '../../core/i18n';
import type { WidgetSize } from './grid/gridTypes';

/**
 * Zenith Dashboard Widget System
 * ──────────────────────────────
 * Every module can contribute a widget to the dashboard by registering a
 * `DashboardWidgetDefinition`, a React component with its sizes and title. The
 * dashboard renders all registered widgets in a responsive grid, sorted by
 * `order`.
 *
 * Register from a module's `onload()` and dispose on `onunload()`:
 * ```ts
 *   this.disposers.push(this.plugin.registerDashboardWidget({
 *     id: 'my-module.hello',
 *     titleKey: 'widget.hello',
 *     icon: 'sparkles',
 *     component: HelloWidget,
 *   }));
 * ```
 */

/**
 * Props every React widget receives. Widgets may ignore them — a plain
 * `React.FC` is still assignable — but they can use `size` to render more
 * detail when the user has given them a bigger cell.
 */
export interface DashboardWidgetProps {
    /**
     * Optional so a widget can be a plain `React.FC` and ignore it entirely —
     * the grid always passes a concrete value.
     */
    size?: WidgetSize;
    /**
     * This copy's layout id — the same string its settings are stored under.
     *
     * Only widgets that can be placed more than once have any use for it; for
     * every other widget it is simply the widget's own id. See
     * `grid/widgetInstances.ts`.
     */
    instanceId?: string;
}

/**
 * Props the panel on the back of a widget's card receives.
 *
 * A widget's settings are per copy, never per widget: two pictures on one board
 * that had to show the same photograph would be one picture rendered twice.
 */
export interface WidgetSettingsProps {
    /** The copy being configured — the key its settings are stored under. */
    instanceId: string;
}

/** Where a card leads. */
export interface WidgetTarget {
    /** The module whose view opens. */
    module: string;
    /** Said to the view before it opens: which of its pages to turn to. */
    before?: () => void;
}

export interface DashboardWidgetDefinition {
    /** Unique id, e.g. "tasks.overview". Namespaced by module by convention. */
    id: string;
    /**
     * Header title. Optional only because a widget may prefer the name derived
     * from its id; every widget gets a header either way.
     *
     * A plain string, and therefore in whatever language its author wrote it —
     * which is why `titleKey` exists and is preferred for anything shipped with
     * Zenith. A card reading "CONTENT" over a body reading "элементов" is one
     * card in two languages.
     */
    title?: string;
    /**
     * Translation key for the header title, winning over `title` when the
     * dictionary has it.
     *
     * Both, rather than one: `title` stays as the fallback for the locale that
     * has no translation.
     */
    titleKey?: string;
    /**
     * One line on what the widget shows, for the add-widget gallery. Without it
     * the gallery can only repeat the widget's own name back at the user.
     */
    description?: string;
    /**
     * Translation key for that line, winning over `description` when the
     * dictionary has it — the same pairing as `title` and `titleKey`, and for
     * the same reason: a gallery in one language describing its widgets in
     * another.
     */
    descriptionKey?: string;
    /** Lucide icon name (kebab-case), shown in the header. */
    icon?: string;
    /**
     * The widths this widget comes in: `sm` is half the board, `md` all of it.
     * The user picks one in the card's settings. Offer only a width the widget has
     * something to fill with — a card that shows at full width what it shows
     * at half, with the rest empty, is the thing stage 11 took out. Omit for
     * both. (`lg` is a size a board saved before; it is read as `md`.)
     */
    sizes?: readonly WidgetSize[];
    /** Width used when the widget is first placed. Defaults to `sizes[0]`. */
    defaultSize?: WidgetSize;
    /**
     * How tall the card is, in rows of the board, at either width. For a
     * widget that follows its content (`autoHeight`) it is the most it may
     * grow to; for any other it is the height. Defaults to 2. The widget's,
     * not the user's: a height is a shape the widget has to be drawn for.
     */
    rows?: number;
    /** Sort order (ascending). Defaults to 100. */
    order?: number;
    /**
     * The feature this widget is, when it can be switched off apart from its
     * module (`tasks.widget`). Off, the dashboard treats it the way it treats
     * the widget of a module that is off: not on the board, not in the
     * gallery. See `core/features.ts`.
     */
    feature?: string;
    /**
     * May be placed more than once, each copy configured on its own.
     *
     * Off by default, because most widgets are singular — two clocks tell the
     * same time. A widget that says yes is one whose content the user supplies,
     * so two of them are genuinely two different things.
     */
    multiple?: boolean;
    /**
     * The card may be only as tall as what the widget draws.
     *
     * Its content is measured and the card drawn at that height, up to `rows`.
     * The widget has to be content-sized to say yes: drawn top-down, with no
     * `height: 100%` of its own to fill.
     *
     * Off by default: a picture and a chart fill the cell they are given.
     */
    autoHeight?: boolean;
    /**
     * The view the card is a corner of. Its name is then the way there — the
     * one way, the same on every card — and "3 more" under its list leads to
     * the same place. A widget draws no "open" button of its own.
     */
    opens?: WidgetTarget;
    /**
     * The card has no head: what it draws says what it is. A clock, a picture,
     * a line of text.
     */
    bare?: boolean;
    /**
     * A form for this copy, drawn in the card's settings above its width.
     *
     * Settings that belong to a copy rather than to the widget live here rather
     * than on the module's settings page: the page has no way to say *which*
     * copy, and a board with three pictures on it needs to say that three
     * times. See `widgetConfig.ts` for where the values are kept.
     */
    settings?: ComponentType<WidgetSettingsProps>;
    /**
     * No longer offered: left out of the gallery, while a copy already on a
     * board goes on working. For a card another has taken over from.
     */
    retired?: boolean;
    /** What the widget draws. */
    component?: ComponentType<DashboardWidgetProps>;
    /**
     * The gallery heading it is listed under, for a widget no Zenith module
     * owns: another plugin's, given through the public API. Zenith's own are
     * grouped by the module in their id.
     */
    group?: string;
}

/** The card's height when a widget does not say, in rows. */
export const DEFAULT_ROWS = 2;

/** `lg` was a third size; it is read as the full width it also had. */
const asWidth = (size: WidgetSize): WidgetSize => (size === 'lg' ? 'md' : size);

/** A widget's widths, the one it starts at, and its height in rows. */
export function widgetSizes(def: DashboardWidgetDefinition): {
    sizes: readonly WidgetSize[];
    defaultSize: WidgetSize;
    rows: number;
} {
    const own = def.sizes?.length ? [...new Set(def.sizes.map(asWidth))] : [];
    const sizes: readonly WidgetSize[] = own.length ? own : ['sm', 'md'];
    const wanted = def.defaultSize ? asWidth(def.defaultSize) : sizes[0];
    const defaultSize = sizes.includes(wanted) ? wanted : sizes[0];
    const rows = Math.max(1, Math.round(def.rows ?? DEFAULT_ROWS));
    return { sizes, defaultSize, rows };
}

type Listener = () => void;

/** Turn a namespaced widget id into a readable label, e.g. "dashboard.clock" → "Clock". */
export function prettifyWidgetId(id: string): string {
    const last = id.split('.').pop() ?? id;
    return last
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[-_]/g, ' ')
        .replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * What to call a widget on screen, in the user's own language.
 *
 * Three answers in order of authority: the translated key, the author's
 * literal, then the id made readable. Every place that used to write
 * `def.title ?? prettifyWidgetId(def.id)` goes through this instead — there
 * were seven of them, and a header and a gallery card
 * disagreeing about a widget's name is worse than any of them being wrong.
 */
export function widgetLabel(
    def: Pick<DashboardWidgetDefinition, 'id' | 'title' | 'titleKey'>,
    t: Translator
): string {
    if (def.titleKey && t.has(def.titleKey)) return t(def.titleKey);
    return def.title ?? prettifyWidgetId(def.id);
}

/** The gallery's one line on a widget, in the user's language when there is one. */
export function widgetDescription(
    def: Pick<DashboardWidgetDefinition, 'description' | 'descriptionKey'>,
    t: Translator
): string | undefined {
    if (def.descriptionKey && t.has(def.descriptionKey)) return t(def.descriptionKey);
    return def.description;
}

class DashboardWidgetRegistry {
    private widgets = new Map<string, DashboardWidgetDefinition>();
    private listeners = new Set<Listener>();
    private snapshot: DashboardWidgetDefinition[] = [];

    /** Register (or replace) a widget. Returns a disposer. */
    register(def: DashboardWidgetDefinition): () => void {
        this.widgets.set(def.id, def);
        this.rebuild();
        return () => {
            // Only its own registration: a widget replaced under the same id
            // during a reload belongs to the new instance.
            if (this.widgets.get(def.id) === def) this.unregister(def.id);
        };
    }

    unregister(id: string): void {
        if (this.widgets.delete(id)) this.rebuild();
    }

    /** Stable, sorted snapshot (safe for useSyncExternalStore). */
    getSnapshot = (): DashboardWidgetDefinition[] => this.snapshot;

    /**
     * Lightweight metadata for every registered widget (for settings UI).
     *
     * The untranslated label, deliberately: this is a registry method with no
     * translator to hand, and the callers that show a name to the user go
     * through `widgetLabel` with the one they have.
     */
    listWidgetMeta(): Array<{ id: string; label: string }> {
        return this.snapshot.map((w) => ({
            id: w.id,
            label: w.title ?? prettifyWidgetId(w.id),
        }));
    }

    subscribe = (listener: Listener): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    private rebuild(): void {
        this.snapshot = Array.from(this.widgets.values()).sort(
            (a, b) => (a.order ?? 100) - (b.order ?? 100)
        );
        this.listeners.forEach((l) => l());
    }
}

/** Process-wide registry shared by every module and the dashboard view. */
export const dashboardWidgets = new DashboardWidgetRegistry();

/** React hook: subscribe to the current, sorted list of widgets. */
export function useDashboardWidgets(): DashboardWidgetDefinition[] {
    return useSyncExternalStore(dashboardWidgets.subscribe, dashboardWidgets.getSnapshot);
}
