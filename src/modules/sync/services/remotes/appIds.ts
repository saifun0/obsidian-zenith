/**
 * The app registrations Zenith ships with, and the user's own when they'd
 * rather have one.
 *
 * ── Why shipping one is safe ──
 *
 * A `client_id` is not a secret. RFC 8252 starts from the position that a
 * native app cannot keep one, and PKCE exists precisely so that a public,
 * published client id is still safe to authorize against: the code is useless
 * without the verifier, which never leaves the device. Every desktop
 * application that talks to these providers has its id sitting in the binary.
 *
 * ── Why the override stays ──
 *
 * What a shared registration does cost is shared fate. Provider limits apply
 * partly per app, a registration can be throttled or suspended, and a
 * development-status Dropbox app is capped on linked accounts until it has been
 * through review. None of that is visible to the person it happens to, and all
 * of it is fixed by using an app of your own — so anyone who wants their own
 * limits and their own consent screen can have them, and everyone else never
 * has to open a developer console.
 */

/**
 * Zenith's own Dropbox app key.
 *
 * Empty means "no registration ships with this build", and the settings ask for
 * one instead of offering to fall back. The key that used to sit here was the
 * owner's personal development app, which every install then shared — its
 * linked-account cap, its throttling and its name on the consent screen. Until
 * a registration exists that has been taken through Dropbox's production
 * review for everyone, each person brings their own.
 */
export const SHIPPED_DROPBOX_CLIENT_ID: string = '';

/**
 * The `obsidian://` action Dropbox sends the user back to.
 *
 * Dropbox accepts a custom scheme here, which is the whole reason this flow is
 * worth having: Obsidian registers the handler on desktop and on phones alike,
 * so the browser hands the authorization straight back to the app on every
 * platform. A localhost redirect would have been desktop-only, which for a sync
 * feature is the half that matters least.
 *
 * It has to match the registration exactly. Anyone using their own app key must
 * add this same URI to their own app's Redirect URIs, or Dropbox refuses the
 * authorization before it starts — the settings say so.
 */
export const DROPBOX_PROTOCOL_ACTION = 'zenith-dropbox';
export const DROPBOX_REDIRECT_URI = `obsidian://${DROPBOX_PROTOCOL_ACTION}`;

/** Zenith's own Azure application (client) id. Empty as above. */
export const SHIPPED_ONEDRIVE_CLIENT_ID: string = '';

/**
 * The id to actually authorize with: the user's, or ours.
 *
 * Trimmed before the emptiness test on purpose — a field someone cleared by
 * selecting all and typing a space should fall back, not authorize against a
 * client id made of whitespace and fail with the provider's own unhelpful
 * wording.
 */
export function effectiveClientId(own: string, shipped: string): string {
    return own.trim() || shipped;
}

export const dropboxClientId = (own: string): string =>
    effectiveClientId(own, SHIPPED_DROPBOX_CLIENT_ID);

export const onedriveClientId = (own: string): string =>
    effectiveClientId(own, SHIPPED_ONEDRIVE_CLIENT_ID);

/**
 * Whether this build carries a registration for a provider at all.
 *
 * Read at module load and used to pick which wording the settings show, so the
 * field asks for an app key when there is nothing to fall back to and offers to
 * be left empty when there is.
 */
export const HAS_SHIPPED_DROPBOX = SHIPPED_DROPBOX_CLIENT_ID !== '';
export const HAS_SHIPPED_ONEDRIVE = SHIPPED_ONEDRIVE_CLIENT_ID !== '';
