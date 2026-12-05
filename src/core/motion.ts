/**
 * The motion scale, for code that animates from script.
 *
 * The stylesheet's scale (`variables.css`, "Motion") is the source; this is
 * its mirror for the Web Animations API and for inline transitions, which
 * cannot read a custom property in their timing without a round trip through
 * `getComputedStyle`. The two are held equal by `tests/designSystem.test.ts`:
 * change a step there and the test names the number to change here.
 *
 * Before this, every scripted animation carried its own numbers — a swap at
 * 150/200 ms on one curve, a count-up at 650 ms, a habit grid on two more
 * curves, a swipe on a sixth — each "about the same" as the stylesheet's, and
 * together the reason a card's content did not move like the card around it.
 */

/** Milliseconds, step for step with `--zenith-dur-*`. */
export const DUR = {
    /** A control giving under the finger. */
    press: 90,
    /** Hover, colour, a state flipping; a departure. */
    fast: 140,
    /** Something small appearing. */
    base: 200,
    /** Something large arriving. */
    slow: 280,
    /** Data being drawn — a bar filling, a figure running up. */
    draw: 520,
} as const;

/** Easing curves, one for one with `--zenith-ease-*`. */
export const EASE = {
    /** Anything that changes in place. */
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    /** An arrival: fast out of the gate, slow to stop. */
    settle: 'cubic-bezier(0.16, 1, 0.3, 1)',
    /** A departure: gathers speed and is gone. */
    exit: 'cubic-bezier(0.4, 0, 1, 1)',
    /** A small overshoot, for a mark being made — and nowhere else. */
    spring: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
} as const;

export type MotionDuration = keyof typeof DUR;
export type MotionEase = keyof typeof EASE;

/** A CSS `transition` value for one property, on the scale. */
export function transitionOf(
    property: string,
    duration: MotionDuration = 'base',
    ease: MotionEase = 'standard'
): string {
    return `${property} ${DUR[duration]}ms ${EASE[ease]}`;
}
