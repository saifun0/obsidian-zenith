/**
 * External addresses Zenith links to or speaks with when asked.
 *
 * Kept in one file so the About page, the feedback dialog, the update check
 * and the tests agree on every URL.
 */

export const AUTHOR_SITE_URL = 'https://saifun.space/';
export const AUTHOR_SITE_HOST = 'saifun.space';

/** Direct endpoint where the feedback form posts its JSON payload. */
export const FEEDBACK_ENDPOINT = 'https://saifun.space/api/feedback';

export const GITHUB_REPO = 'saifun0/obsidian-zenith';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
export const GITHUB_NEW_ISSUE_URL = `${GITHUB_REPO_URL}/issues/new`;
export const GITHUB_DISCUSSIONS_URL = `${GITHUB_REPO_URL}/discussions`;
