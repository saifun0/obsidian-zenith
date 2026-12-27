import {
    createContext,
    useContext,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type RefObject,
} from 'react';

/**
 * The room a widget has been given, as the card measured it.
 *
 * A widget used to be told a word — `sm`, `md`, `lg` — and to draw one of
 * three pictures. The word is a preset, though, not a size: a card's width and
 * height can be set apart from it, a board has anywhere from two columns to
 * six, and on a phone every preset is the same 343 pixels wide. So `md` meant
 * 1200 pixels on one board, 608 on another and a phone's column on a third,
 * and a widget that drew "the wide picture" for it drew it into all three.
 * That is where the half-empty cards came from.
 *
 * The room is the truth instead: how wide the card's body is, and how tall it
 * may be. A widget lays itself out from that — in CSS through the card's
 * container (`@container zenith-card`), and here for the decisions CSS cannot
 * make, like how many rows of a list fit.
 */
export interface CardRoom {
    /** The body's inner width, in px. Zero until the card has been measured once. */
    width: number;
    /**
     * The most the content may be tall, in px. On a card held at its height
     * this is the height; on one that follows its content it is the ceiling,
     * which does not move with what is drawn.
     */
    height: number;
    /** The card follows its content, so `height` is a limit rather than a size. */
    fit: boolean;
    /**
     * The board is one column, and the card is as tall as what is in it: a
     * phone has no room for a page that scrolls inside a page. `height` is then
     * the most a widget should take of its own accord — a long text folds at it.
     */
    grows: boolean;
    /**
     * Go where the card's name goes: the module's own view, or the card's
     * window. Absent on a card that is the whole of itself — a clock, a
     * picture — and while the board is being arranged.
     */
    open?: () => void;
    /**
     * Open the card's settings. Absent where they cannot be opened from inside:
     * a board being arranged.
     *
     * For the line a widget draws when it has not been set up: "choose a
     * picture" is a line to press, not a line to read and then go looking for
     * the three dots.
     */
    openBack?: () => void;
}

const UNMEASURED: CardRoom = { width: 0, height: 0, fit: false, grows: false };

export const CardRoomContext = createContext<CardRoom>(UNMEASURED);

/** The room the card has given this widget. Zeros before the first measure, and off a card. */
export function useCardRoom(): CardRoom {
    return useContext(CardRoomContext);
}

/** Where a widget puts the few words its card's head carries at the far end. */
export const CardNoteContext = createContext<((note: string) => void) | null>(null);

/**
 * The note beside the card's title: "2 overdue · 9 today", "4 under way". One
 * fact about the whole card, so its body can start with what it is a list of.
 */
export function useCardNote(note: string | null | undefined): void {
    const set = useContext(CardNoteContext);
    const said = note ?? '';
    useEffect(() => {
        set?.(said);
    }, [set, said]);
}

/** Where a widget says what its card's name opens, when that is not a module's view. */
export const CardOpenContext = createContext<((open: (() => void) | null) => void) | null>(null);

/**
 * What a press on the card's name does, for a widget that opens a window of its
 * own — the forecast. A widget that leads to its module's view says so in its
 * definition (`opens`) instead. `ready` false leaves the name a name.
 */
export function useCardOpen(open: () => void, ready = true): void {
    const set = useContext(CardOpenContext);
    const latest = useRef(open);
    latest.current = open;
    useEffect(() => {
        if (!set || !ready) return;
        set(() => latest.current());
        return () => set(null);
    }, [set, ready]);
}

/**
 * The widths a card's composition changes at, in px of body width.
 *
 * Stated once because the stylesheet has to agree with them: a container query
 * cannot read a variable, so `widget-kit.css` repeats these three numbers and
 * says so.
 *
 * - under MEDIUM: one column. A phone, a third of a six-column board.
 * - MEDIUM up: room for two things side by side — a figure and its rows.
 * - WIDE up: two panes, or a list in columns. Half a default board.
 * - GRAND up: the whole board's width.
 */
export const ROOM_MEDIUM = 380;
export const ROOM_WIDE = 560;
export const ROOM_GRAND = 820;

export type RoomSpan = 'narrow' | 'medium' | 'wide' | 'grand';

/** Which of the four compositions a body of this width gets. */
export function roomSpan(width: number): RoomSpan {
    if (width >= ROOM_GRAND) return 'grand';
    if (width >= ROOM_WIDE) return 'wide';
    if (width >= ROOM_MEDIUM) return 'medium';
    return 'narrow';
}

/**
 * The inner box of a card's body: what is left of it inside its padding.
 *
 * Read before the first paint, so a widget that plans from its room plans once
 * rather than drawing a guess and correcting it.
 */
export function useBodyBox(ref: RefObject<HTMLElement>, deps: readonly unknown[] = []): {
    width: number;
    height: number;
} {
    const [box, setBox] = useState({ width: 0, height: 0 });
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const read = () => {
            const cs = getComputedStyle(el);
            const px = (v: string) => parseFloat(v) || 0;
            const width = Math.max(0, el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight));
            const height = Math.max(0, el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom));
            setBox((prev) =>
                Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
                    ? prev
                    : { width, height }
            );
        };
        read();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(read);
        ro.observe(el);
        return () => ro.disconnect();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller says what remounts the body.
    }, deps);
    return box;
}
