import React, { useId } from 'react';
import { Info } from 'lucide-react';
import { ICON } from '../../../components/shared/iconSize';
import type { Translator } from '../../../core/i18n';
import { litOnRight, moonPhase, nextNamedPhase, terminatorRatio } from '../moon';

/** Craters, in disc-radius units. Placed by eye, to read as *the* moon. */
const CRATERS = [
    { x: -0.3, y: -0.34, r: 0.26, o: 0.16 },
    { x: 0.16, y: -0.12, r: 0.19, o: 0.12 },
    { x: -0.12, y: 0.34, r: 0.3, o: 0.1 },
    { x: 0.42, y: 0.3, r: 0.15, o: 0.14 },
    { x: -0.55, y: 0.12, r: 0.12, o: 0.13 },
    { x: 0.3, y: -0.55, r: 0.1, o: 0.11 },
];

/**
 * The moon as it currently looks, and where that is in its month.
 *
 * Drawn rather than picked from eight glyphs: the terminator is an ellipse
 * whose horizontal radius tracks the phase continuously, so the shape is right
 * on the days between the named phases too. Which limb is lit flips below the
 * equator, because it does. Blurring the mask is the one liberty taken — a real
 * terminator is soft, and the hard edge is what made the old disc read as a
 * logo rather than as the moon.
 */
export const MoonCard: React.FC<{ latitude: number; t: Translator; at?: Date }> = ({
    latitude,
    t,
    at,
}) => {
    const uid = useId().replace(/:/g, '');
    const maskId = `zenith-moonmask${uid}`;
    const faceId = `zenith-moonface${uid}`;
    const haloId = `zenith-moonhalo${uid}`;
    const softId = `zenith-moonsoft${uid}`;

    const phase = moonPhase(at);
    const r = 24;
    const ratio = terminatorRatio(phase.fraction);
    const right = litOnRight(phase.waxing, latitude);
    const next = nextNamedPhase(phase.fraction);
    const nextDays = Math.round(next.days);

    // Lit half as a disc-wide path: one semicircle for the limb, one elliptical
    // arc for the terminator. `sweep` flips the ellipse between crescent and
    // gibbous; a negative ratio means it bulges the other way.
    const sweepLimb = right ? 1 : 0;
    const sweepTerm = ratio >= 0 ? (right ? 0 : 1) : right ? 1 : 0;
    const lit =
        `M0,${-r} A${r},${r} 0 0 ${sweepLimb} 0,${r} ` +
        `A${Math.abs(ratio) * r},${r} 0 0 ${sweepTerm} 0,${-r} Z`;

    return (
        <div className="zenith-weather__moon">
            <div className="zenith-weather__moon-disc">
                <svg viewBox="-34 -34 68 68" role="img" aria-labelledby={`zenith-moon-name${uid}`}>
                    {/* Not `aria-label`: see LifeWeeksWidget. */}
                    <desc id={`zenith-moon-name${uid}`}>{t(`weather.moon.${phase.phase}`)}</desc>
                    <defs>
                        <radialGradient id={faceId} cx="0.36" cy="0.3" r="0.85">
                            <stop offset="0" className="zenith-weather__moon-stop-in" />
                            <stop offset="1" className="zenith-weather__moon-stop-out" />
                        </radialGradient>
                        <radialGradient id={haloId}>
                            <stop offset="0.55" className="zenith-weather__halo-stop-in" />
                            <stop offset="1" className="zenith-weather__halo-stop-out" />
                        </radialGradient>
                        <filter id={softId}>
                            <feGaussianBlur stdDeviation="0.9" />
                        </filter>
                        <mask id={maskId}>
                            <path d={lit} fill="#fff" filter={`url(#${softId})`} />
                        </mask>
                    </defs>

                    {/* Scaled by illumination: a new moon has no glow to give. */}
                    <circle
                        className="zenith-weather__moon-halo"
                        r={33}
                        fill={`url(#${haloId})`}
                        style={{ opacity: (0.15 + phase.illumination * 0.85).toFixed(3) }}
                    />
                    <circle className="zenith-weather__moon-dark" r={r} />
                    <g mask={`url(#${maskId})`}>
                        <circle r={r} fill={`url(#${faceId})`} />
                        <g className="zenith-weather__moon-craters">
                            {CRATERS.map((c, i) => (
                                <circle
                                    key={i}
                                    cx={c.x * r}
                                    cy={c.y * r}
                                    r={c.r * r}
                                    style={{ opacity: c.o }}
                                />
                            ))}
                        </g>
                    </g>
                    <circle className="zenith-weather__moon-limb" r={r} />
                </svg>
            </div>

            <div className="zenith-weather__moon-text">
                <span className="zenith-weather__moon-name">
                    {t(`weather.moon.${phase.phase}`)}
                </span>
                <span className="zenith-weather__moon-illum">
                    {t('weather.moon.illuminated', { pct: Math.round(phase.illumination * 100) })}
                    <i>·</i>
                    {t('weather.moon.age', { days: Math.round(phase.ageDays) })}
                </span>

                {/* The month as a track, with the quarters marked. The phase
                    name says where the moon is; this says how far that is from
                    the two nights anyone actually plans around. */}
                <div className="zenith-weather__lunation">
                    <div
                        className="zenith-weather__lunation-track"
                        role="img"
                        aria-label={t('weather.moon.lunation')}
                    >
                        {[0.25, 0.5, 0.75].map((q) => (
                            <span
                                key={q}
                                className={`zenith-weather__lunation-tick${
                                    q === 0.5 ? ' is-full' : ''
                                }`}
                                style={{ left: `${q * 100}%` }}
                            />
                        ))}
                        <span
                            className="zenith-weather__lunation-now"
                            style={{ left: `${(phase.fraction * 100).toFixed(2)}%` }}
                        />
                    </div>
                    <span className="zenith-weather__lunation-next">
                        {t(
                            next.phase === 'full'
                                ? 'weather.moon.untilFull'
                                : 'weather.moon.untilNew'
                        )}
                        <b>
                            {nextDays === 0
                                ? t('weather.moon.today')
                                : t.plural('weather.moon.days', nextDays)}
                        </b>
                    </span>
                </div>
            </div>

            {/* Tucked into a tooltip rather than said on screen: it explains an
                absence, which is worth having and not worth a paragraph. */}
            <span
                className="zenith-weather__moon-note"
                title={t('weather.moon.note')}
                aria-label={t('weather.moon.note')}
            >
                <Info size={ICON.sm} />
            </span>
        </div>
    );
};
