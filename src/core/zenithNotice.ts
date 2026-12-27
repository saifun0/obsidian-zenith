import { Notice, setIcon } from 'obsidian';

/**
 * Every notice Zenith raises, in one form: what state it is in on the left,
 * what happened in the middle, and one thing to press on the right.
 *
 * The plate stays Obsidian's. It used to be painted in the theme's colours,
 * and on an iPhone — where Obsidian's own notices are glass — ours were the
 * only opaque ones on the screen. So nothing here has a colour of its own but
 * the mark: the words and the button take theirs from the plate's ink, which
 * is right on a dark plate, on a light one and on glass.
 */

export type NoticeTone = 'accent' | 'good' | 'warn' | 'bad';

export type NoticeMark =
    /** A glyph, by its Lucide name. */
    | { icon: string; tone?: NoticeTone }
    /** The hour it is about, set as it is in the margin of the task list. */
    | { time: string }
    /** How much is done, 0 to 1, with a few letters or a glyph inside. */
    | { ring: number; tone?: NoticeTone; text?: string; icon?: string }
    /** A ring running out: how long there is to change one's mind, in ms. */
    | { fading: number; icon?: string };

export interface NoticeAction {
    label: string;
    run: () => void;
    /** Drawn as a glyph, the label read out: "stop". */
    icon?: string;
    primary?: boolean;
    /** The notice stays: it says itself what comes next. */
    keep?: boolean;
}

export interface NoticeSpec {
    mark: NoticeMark;
    title: string;
    body?: string;
    action?: NoticeAction;
    /** More than one answer, in a row of their own under the words. */
    answers?: NoticeAction[];
    /** A press anywhere but on a button. */
    onPress?: () => void;
    /** 0 stays until it is closed. */
    timeout?: number;
    /** Something is wrong, or waits for an answer: read out at once. */
    alert?: boolean;
}

const RING = 2 * Math.PI * 14;
const SVG = 'http://www.w3.org/2000/svg';

export class ZenithNotice {
    private readonly notice: Notice;
    private readonly root: HTMLElement;
    private readonly markEl: HTMLElement;
    private readonly titleEl: HTMLElement;
    private readonly bodyEl: HTMLElement;
    private readonly endEl: HTMLElement;
    private ring: SVGCircleElement | null = null;
    private ringKind = '';
    private inside: HTMLElement | null = null;

    constructor(spec: NoticeSpec) {
        const fragment = createFragment();
        this.root = fragment.createDiv({
            // A surface, so Zenith's own sizes and motion resolve out here,
            // where there is no root above.
            cls: 'zenith-surface zenith-note',
            attr: { role: spec.alert ? 'alert' : 'status' },
        });
        this.markEl = this.root.createSpan({ cls: 'zenith-note__mark' });
        const words = this.root.createDiv({ cls: 'zenith-note__words' });
        this.titleEl = words.createDiv({ cls: 'zenith-note__title' });
        this.bodyEl = words.createDiv({ cls: 'zenith-note__body' });
        this.endEl = this.root.createDiv({ cls: 'zenith-note__end' });

        this.set(spec);
        if (spec.answers?.length) {
            const row = this.root.createDiv({ cls: 'zenith-note__answers' });
            for (const answer of spec.answers) this.button(row, answer);
            this.root.addClass('has-answers');
        }
        if (spec.onPress) {
            const press = spec.onPress;
            this.root.addClass('is-link');
            this.root.addEventListener('click', () => {
                this.hide();
                press();
            });
        }
        this.notice = new Notice(fragment, spec.timeout ?? 10_000);
        this.notice.messageEl?.addClass('zenith-note-host');
    }

    /** Change what it says while it stands: a run on its way. */
    set(spec: Partial<Pick<NoticeSpec, 'mark' | 'title' | 'body' | 'action'>>): void {
        if (spec.mark) this.drawMark(spec.mark);
        if (spec.title !== undefined) this.titleEl.setText(spec.title);
        if (spec.body !== undefined) this.bodyEl.setText(spec.body);
        if ('action' in spec) {
            this.endEl.empty();
            if (spec.action) this.button(this.endEl, spec.action);
        }
    }

    hide(): void {
        this.notice.hide();
    }

    private button(host: HTMLElement, action: NoticeAction): void {
        const button = host.createEl('button', {
            cls: `zenith-note__act${action.primary ? ' is-primary' : ''}${action.icon ? ' is-icon' : ''}`,
            attr: { type: 'button', ...(action.icon ? { 'aria-label': action.label } : {}) },
        });
        if (action.icon) setIcon(button, action.icon);
        else button.setText(action.label);
        button.addEventListener('click', (e) => {
            // Obsidian closes a notice pressed anywhere: the button says itself
            // whether that is so.
            e.stopPropagation();
            if (!action.keep) this.hide();
            action.run();
        });
    }

    private drawMark(mark: NoticeMark): void {
        const el = this.markEl;
        const tone = 'tone' in mark && mark.tone ? ` is-${mark.tone}` : '';
        el.className = `zenith-note__mark${tone}`;

        if ('ring' in mark || 'fading' in mark) {
            const kind = 'ring' in mark ? 'ring' : 'fading';
            // Drawn once and turned: a ring built anew for every file would
            // start its easing over each time.
            if (this.ringKind !== kind) {
                el.empty();
                const svg = el.appendChild(document.createElementNS(SVG, 'svg'));
                svg.setAttribute('class', 'zenith-note__dial');
                svg.setAttribute('viewBox', '0 0 32 32');
                svg.setAttribute('aria-hidden', 'true');
                for (const cls of ['zenith-note__track', `zenith-note__ring is-${kind}`]) {
                    const circle = svg.appendChild(document.createElementNS(SVG, 'circle'));
                    circle.setAttribute('class', cls);
                    circle.setAttribute('cx', '16');
                    circle.setAttribute('cy', '16');
                    circle.setAttribute('r', '14');
                    this.ring = circle;
                }
                this.inside = el.createSpan({ cls: 'zenith-note__inside' });
                this.ringKind = kind;
            }
            const share = 'ring' in mark ? Math.min(1, Math.max(0, mark.ring)) : 1;
            this.ring?.style.setProperty('stroke-dasharray', String(RING));
            this.ring?.style.setProperty('stroke-dashoffset', String(RING * (1 - share)));
            if ('fading' in mark) {
                this.ring?.style.setProperty('animation-duration', `${mark.fading}ms`);
            }
            const inside = this.inside;
            if (!inside) return;
            inside.empty();
            if (mark.icon) setIcon(inside, mark.icon);
            else if ('text' in mark && mark.text) inside.setText(mark.text);
            return;
        }

        el.empty();
        this.ringKind = '';
        this.ring = null;
        this.inside = null;
        if ('time' in mark) {
            el.addClass('is-time');
            el.setText(mark.time);
        } else setIcon(el, mark.icon);
    }
}
