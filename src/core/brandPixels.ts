/**
 * Zenith's logo as pixels: the cells of docs/images/logo.svg, so the About page
 * draws the same picture as the README without loading a file.
 *
 * A ball at the zenith over a cut stone of obsidian, 32×32, in graphite and
 * silver lit from the top left — the manner of the author's avatar and the
 * saifun.space logo. tests/brandIcon.test.ts keeps this and the SVG equal:
 * change one, change the other.
 */

/** The tile's colour. */
export const LOGO_TILE = '#111111';

/** The cells, one path per grey, darkest first. */
export const LOGO_PATHS: ReadonlyArray<readonly [fill: string, d: string]> = [
    ['#131313', 'M19 6h1v1h-1zM22 24h1v1h-1zM18 27h1v1h-1z'],
    ['#141414', 'M19 5h1v1h-1zM24 18h1v1h-1zM10 25h1v1h-1z'],
    ['#171717', 'M12 6h1v1h-1zM13 27h1v1h-1z'],
    ['#181818', 'M19 26h1v1h-1z'],
    ['#1a1a1a', 'M22 14h1v1h-1z'],
    ['#1c1c1c', 'M17 2h1v1h-1zM9 24h1v1h-1z'],
    ['#1d1d1d', 'M23 22h1v1h-1z'],
    ['#1e1e1e', 'M7 18h1v1h-1zM20 25h1v1h-1z'],
    [
        '#1f1f1f',
        'M18 3h1v1h-1zM21 20h1v1h-1zM20 21h2v1h-2zM8 22h1v1h-1zM18 22h4v1h-4zM18 23h3v1h-3zM17 24h1v1h-1zM20 24h1v1h-1zM16 25h1v1h-1zM18 25h1v1h-1zM16 26h2v1h-2z',
    ],
    ['#202020', 'M17 8h1v1h-1zM14 11h1v1h-1zM24 17h1v1h-1zM16 28h1v1h-1z'],
    ['#222222', 'M14 2h1v1h-1zM7 16h1v1h-1z'],
    ['#232323', 'M18 7h1v1h-1zM12 26h1v1h-1z'],
    ['#242424', 'M12 5h1v1h-1zM17 11h1v1h-1zM23 21h1v1h-1z'],
    ['#252525', 'M21 24h1v1h-1z'],
    ['#272727', 'M17 27h1v1h-1z'],
    ['#282828', 'M14 8h1v1h-1z'],
    ['#2a2a2a', 'M16 8h1v1h-1z'],
    ['#2c2c2c', 'M18 26h1v1h-1z'],
    ['#2d2d2d', 'M23 20h1v1h-1z'],
    [
        '#2f2f2f',
        'M18 6h1v1h-1zM22 18h1v1h-1zM21 19h2v1h-2zM20 20h1v1h-1zM22 20h1v1h-1zM19 21h1v1h-1zM22 21h1v1h-1zM17 23h1v1h-1zM21 23h1v1h-1zM11 25h1v1h-1zM19 25h1v1h-1zM16 27h1v1h-1z',
    ],
    ['#303030', 'M20 13h1v1h-1z'],
    ['#323232', 'M15 28h1v1h-1z'],
    ['#333333', 'M10 14h1v1h-1z'],
    ['#353535', 'M24 16h1v1h-1zM14 27h1v1h-1z'],
    ['#363636', 'M23 19h1v1h-1zM8 21h1v1h-1z'],
    ['#373737', 'M15 8h1v1h-1z'],
    ['#383838', 'M10 24h1v1h-1z'],
    ['#3a3a3a', 'M23 15h1v1h-1zM7 17h1v1h-1z'],
    ['#3c3c3c', 'M13 3h1v1h-1zM13 26h1v1h-1z'],
    [
        '#3e3e3e',
        'M17 7h1v1h-1zM21 17h3v1h-3zM16 18h6v1h-6zM23 18h1v1h-1zM16 19h5v1h-5zM17 20h3v1h-3zM17 21h2v1h-2zM17 22h1v1h-1zM22 22h1v1h-1zM11 24h6v1h-6zM12 25h4v1h-4zM14 26h2v1h-2zM15 27h1v1h-1z',
    ],
    ['#404040', 'M13 7h1v1h-1z'],
    ['#424242', 'M16 2h1v1h-1z'],
    ['#444444', 'M22 23h1v1h-1z'],
    ['#474747', 'M13 12h1v1h-1z'],
    ['#494949', 'M15 2h1v1h-1z'],
    ['#4a4a4a', 'M18 4h1v1h-1z'],
    ['#4d4d4d', 'M8 20h1v1h-1z'],
    ['#4e4e4e', 'M18 5h1v1h-1zM18 17h3v1h-3zM16 20h1v1h-1zM16 21h1v1h-1z'],
    ['#555555', 'M18 12h1v1h-1z'],
    ['#5e5e5e', 'M16 7h1v1h-1zM16 17h2v1h-2zM15 18h1v1h-1z'],
    ['#5f5f5f', 'M21 14h1v1h-1z'],
    [
        '#6d6d6d',
        'M17 6h1v1h-1zM14 7h1v1h-1zM9 15h1v1h-1zM22 16h2v1h-2zM15 19h1v1h-1zM9 20h1v1h-1zM9 21h2v1h-2zM9 22h1v1h-1zM16 22h1v1h-1z',
    ],
    ['#737373', 'M8 19h1v1h-1z'],
    ['#757575', 'M9 23h1v1h-1z'],
    ['#7a7a7a', 'M17 3h1v1h-1z'],
    [
        '#7d7d7d',
        'M15 7h1v1h-1zM20 16h2v1h-2zM8 18h5v1h-5zM9 19h4v1h-4zM10 20h4v1h-4zM11 21h4v1h-4zM10 22h5v1h-5zM10 23h7v1h-7z',
    ],
    ['#7f7f7f', 'M22 15h1v1h-1z'],
    ['#848484', 'M12 13h1v1h-1z'],
    [
        '#8d8d8d',
        'M17 4h1v1h-1zM17 5h1v1h-1zM13 6h1v1h-1zM19 13h1v1h-1zM21 15h1v1h-1zM16 16h4v1h-4zM8 17h2v1h-2zM15 17h1v1h-1zM13 18h1v1h-1zM13 19h1v1h-1zM14 20h2v1h-2zM15 22h1v1h-1z',
    ],
    ['#9a9a9a', 'M20 14h1v1h-1z'],
    [
        '#9c9c9c',
        'M16 6h1v1h-1zM17 14h3v1h-3zM16 15h5v1h-5zM10 17h1v1h-1zM14 19h1v1h-1zM15 21h1v1h-1z',
    ],
    ['#a2a2a2', 'M13 4h1v1h-1z'],
    ['#a6a6a6', 'M16 11h1v1h-1z'],
    ['#aaaaaa', 'M15 11h1v1h-1zM8 16h1v1h-1z'],
    ['#acacac', 'M13 5h1v1h-1zM17 13h2v1h-2zM16 14h1v1h-1zM11 17h2v1h-2zM14 18h1v1h-1z'],
    ['#b4b4b4', 'M17 12h1v1h-1z'],
    ['#bcbcbc', 'M16 3h1v1h-1zM14 6h1v1h-1zM16 13h1v1h-1zM15 16h1v1h-1zM13 17h1v1h-1z'],
    ['#c1c1c1', 'M11 14h1v1h-1z'],
    ['#c5c5c5', 'M14 3h1v1h-1z'],
    ['#cbcbcb', 'M15 6h1v1h-1zM16 12h1v1h-1zM15 15h1v1h-1z'],
    ['#dbdbdb', 'M15 3h1v1h-1zM16 5h1v1h-1zM15 14h1v1h-1z'],
    ['#dddddd', 'M14 12h1v1h-1z'],
    ['#e0e0e0', 'M10 15h1v1h-1z'],
    ['#e7e7e7', 'M13 13h1v1h-1z'],
    [
        '#eaeaea',
        'M16 4h1v1h-1zM15 13h1v1h-1zM12 14h2v1h-2zM11 15h3v1h-3zM9 16h5v1h-5zM14 17h1v1h-1z',
    ],
    [
        '#fafafa',
        'M14 4h2v1h-2zM14 5h2v1h-2zM15 12h1v1h-1zM14 13h1v1h-1zM14 14h1v1h-1zM14 15h1v1h-1zM14 16h1v1h-1z',
    ],
];
