import React, { useRef, useState, type FC } from 'react';

/** A stretch of the day something holds. Minutes from midnight. */
export interface DayLinePart {
    key: string;
    start: number;
    end: number;
    /** A class is blue, what is on now takes the accent, the rest is quiet. */
    tone?: 'task' | 'class' | 'now';
    /** Its name, where the line is tall enough to hold one. */
    label?: string;
    title?: string;
}

/** A stretch nothing holds, which can be pressed to put something there. */
export interface DayLineGap {
    start: number;
    end: number;
    title?: string;
}

interface DayLineProps {
    parts: readonly DayLinePart[];
    /** The minute it is now; absent on a day that is not today. */
    now?: number | null;
    gaps?: readonly DayLineGap[];
    onGap?: (gap: DayLineGap) => void;
    /** `strip`: a thread under a date. `small`: a card's. `full`: a page's. */
    size?: 'strip' | 'small' | 'full';
    /** What a long stretch with nothing in it is called: "4 h free". */
    freeLabel?: (minutes: number) => string;
    /** What the line says, for a screen reader; without it the line is a picture. */
    label?: string;
}

const HOUR = 60;
/** The day a line is drawn for when nothing asks for more of it. */
const FROM = 8 * HOUR;
const TO = 24 * HOUR;
/** Hours between two labels under the line. */
const LABEL_STEP = 4 * HOUR;

/** The shortest part a page's line writes a name into, and room for one after a shorter. */
const NAMED = 75;
const BESIDE = 55;
/** The shortest empty stretch worth calling free. */
const FREE = 2 * HOUR;

const clock = (m: number): string =>
    `${Math.floor(m / 60) % 24}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

/** The stretch of the day drawn: from eight to midnight, earlier if something is. */
export function dayLineFrom(parts: readonly DayLinePart[], now?: number | null): number {
    const first = Math.min(FROM, ...parts.map((p) => p.start), now ?? FROM);
    // By whole label steps, so the hours under the line stay the same ones.
    return Math.max(0, Math.floor(first / LABEL_STEP) * LABEL_STEP);
}

/**
 * The day as one line: what holds it, how much of it has gone, and where now
 * is. The same line on the dashboard, in the calendar, on the study page and
 * under the prayers, so it is learned once.
 *
 * What has gone by fills in when the line is first seen, and the needle comes
 * after it; a pointer along the line reads the hour off it.
 */
export const DayLine: FC<DayLineProps> = ({
    parts,
    now = null,
    gaps = [],
    onGap,
    size = 'small',
    freeLabel,
    label,
}) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const [hover, setHover] = useState<number | null>(null);
    const from = dayLineFrom(parts, now);
    const span = TO - from;
    const at = (m: number) => `${(Math.max(0, Math.min(span, m - from)) / span) * 100}%`;
    const width = (a: number, b: number) =>
        `${((Math.min(TO, b) - Math.max(from, a)) / span) * 100}%`;
    const strip = size === 'strip';

    const read = (e: React.PointerEvent) => {
        const box = trackRef.current?.getBoundingClientRect();
        if (!box || !box.width || e.pointerType === 'touch') return;
        const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
        const x = (rtl ? box.right - e.clientX : e.clientX - box.left) / box.width;
        setHover(Math.round((from + Math.max(0, Math.min(1, x)) * span) / 5) * 5);
    };

    // What stands in the empty stretch after a part: the name of one too short
    // to hold it, or how long the stretch is.
    const beside: Array<{ key: string; start: number; end: number; text: string; free: boolean }> =
        [];
    if (size === 'full') {
        const ends = [...parts].sort((a, b) => a.start - b.start);
        ends.forEach((part, i) => {
            if (ends.some((p) => p !== part && p.start <= part.end && p.end > part.end)) return;
            const end = ends[i + 1]?.start ?? TO;
            const short = part.end - part.start < NAMED;
            const free = !short && end - part.end >= FREE && end !== TO;
            if (short && part.label && end - part.end >= BESIDE)
                beside.push({ key: part.key, start: part.end, end, text: part.label, free: false });
            else if (free && freeLabel && part.end >= (now ?? 0))
                beside.push({
                    key: part.key,
                    start: part.end,
                    end,
                    text: freeLabel(end - part.end),
                    free,
                });
        });
    }

    const marks: number[] = [];
    for (let m = from; m < TO; m += LABEL_STEP) marks.push(m);

    return (
        <div
            className={`zenith-dayline is-${size}`}
            // A picture with a name, unless there are gaps in it to press.
            role={label ? (onGap ? 'group' : 'img') : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
            onPointerMove={strip ? undefined : read}
            onPointerLeave={strip ? undefined : () => setHover(null)}
        >
            <div className="zenith-dayline__line" ref={trackRef}>
                {now !== null && now > from && (
                    <span className="zenith-dayline__past" style={{ width: at(now) }} />
                )}
                {onGap &&
                    gaps.map((gap) => (
                        <button
                            key={gap.start}
                            type="button"
                            className="zenith-btn zenith-btn--flush zenith-dayline__gap"
                            style={{
                                insetInlineStart: at(gap.start),
                                width: width(gap.start, gap.end),
                            }}
                            title={gap.title}
                            aria-label={gap.title}
                            onClick={() => onGap(gap)}
                        />
                    ))}
                {parts.map((part) => (
                    <span
                        key={part.key}
                        className={`zenith-dayline__part is-${part.tone ?? 'task'}`}
                        style={{
                            insetInlineStart: at(part.start),
                            width: width(part.start, part.end),
                        }}
                        title={strip ? undefined : part.title}
                    >
                        {size === 'full' && part.end - part.start >= NAMED && (
                            <>
                                <i>{clock(part.start)}</i>
                                <b>{part.label}</b>
                            </>
                        )}
                    </span>
                ))}
                {beside.map((b) => (
                    <span
                        key={`beside:${b.key}`}
                        className={`zenith-dayline__beside${b.free ? ' is-free' : ''}`}
                        style={{ insetInlineStart: at(b.start), maxWidth: width(b.start, b.end) }}
                    >
                        {b.text}
                    </span>
                ))}
                {now !== null && (
                    <span
                        className="zenith-dayline__needle"
                        style={{ insetInlineStart: at(now) }}
                    />
                )}
                {hover !== null && (
                    <span
                        className="zenith-dayline__ghost"
                        style={{ insetInlineStart: at(hover) }}
                    />
                )}
            </div>
            {!strip && (
                <>
                    {now !== null && hover === null && (
                        <span className="zenith-dayline__now" style={{ insetInlineStart: at(now) }}>
                            {clock(now)}
                        </span>
                    )}
                    {hover !== null && (
                        <span
                            className="zenith-dayline__now is-ghost"
                            style={{ insetInlineStart: at(hover) }}
                        >
                            {clock(hover)}
                        </span>
                    )}
                    <div className="zenith-dayline__hours" aria-hidden="true">
                        {marks.map((m) => (
                            <span key={m} style={{ insetInlineStart: at(m) }}>
                                {m / 60}
                            </span>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
};
