/**
 * Icon sizes: four, and nothing between them.
 *
 * There were seventeen — 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22 … —
 * chosen icon by icon against whatever stood beside it, so two rows of the
 * same list could carry a 13 and a 14 and a toolbar three sizes of glyph.
 * An icon is sized by what it stands next to, and there are only so many
 * things it stands next to:
 *
 *   xs  12  beside a caption or a count — a pip's drop, a date's pin
 *   sm  14  beside a row's text or a control's label — most icons
 *   md  16  in a compact icon button, beside text to be read
 *   lg  18  an icon button on its own, a menu's or a page's own icon — the
 *           size Obsidian draws its own (`--icon-m`), so a Zenith toolbar
 *           and Obsidian's beside it are one size
 *
 * From 24px up an icon is an illustration — an empty state, a big mark —
 * and is sized to its place. `tests/designSystem.test.ts` holds the rest to
 * the scale.
 */
export const ICON = {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
} as const;
