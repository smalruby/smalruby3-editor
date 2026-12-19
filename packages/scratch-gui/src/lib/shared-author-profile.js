/**
 * Author profile persistence for みんなの課題 — EPIC #1066 D6.
 *
 * The public profile is deliberately minimal (display name + optional
 * affiliation; no email, no real-name requirement) and is remembered in
 * localStorage so a teacher types it once.
 */

export const SHARED_AUTHOR_PROFILE_STORAGE_KEY = 'smalruby:sharedAuthorProfile';
const STORAGE_KEY = SHARED_AUTHOR_PROFILE_STORAGE_KEY;

/**
 * Load the remembered author profile.
 * @returns {{authorName: string, authorAffiliation: string}} the profile
 *     (empty strings when nothing is stored)
 */
export const detectSharedAuthorProfile = () => {
    const empty = { authorName: '', authorAffiliation: '' };
    if (typeof window === 'undefined' || !window.localStorage) return empty;
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return empty;
        const parsed = JSON.parse(raw);
        return {
            authorName: typeof parsed.authorName === 'string' ? parsed.authorName : '',
            authorAffiliation: typeof parsed.authorAffiliation === 'string' ? parsed.authorAffiliation : '',
        };
    } catch {
        return empty;
    }
};

/**
 * Remember the author profile for the next share.
 * @param {{authorName: string, authorAffiliation?: string}} profile - profile to store
 */
export const persistSharedAuthorProfile = (profile) => {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                authorName: profile.authorName || '',
                authorAffiliation: profile.authorAffiliation || '',
            }),
        );
    } catch {
        // Storage may be unavailable (private mode) — sharing still works.
    }
};

/**
 * Pick the author profile from the caller's own posts (#3013): the display
 * name and affiliation of the most recently updated post that has a display
 * name. Limited (passcode) posts may have none.
 * @param {Array<{authorName?: string, authorAffiliation?: string, updatedAt?: string, createdAt?: string}>} items -
 *     own posts (the 自分の投稿 list)
 * @returns {{authorName: string, authorAffiliation: string}} the profile
 *     (empty strings when no post has a display name)
 */
export const pickAuthorProfileFromPosts = (items) => {
    const named = (Array.isArray(items) ? items : []).filter(
        (it) => it && typeof it.authorName === 'string' && it.authorName.trim(),
    );
    if (named.length === 0) return { authorName: '', authorAffiliation: '' };
    const stamp = (it) => it.updatedAt || it.createdAt || '';
    const newest = named.reduce((a, b) => (stamp(b) > stamp(a) ? b : a));
    return {
        authorName: newest.authorName.trim(),
        authorAffiliation: typeof newest.authorAffiliation === 'string' ? newest.authorAffiliation : '',
    };
};
