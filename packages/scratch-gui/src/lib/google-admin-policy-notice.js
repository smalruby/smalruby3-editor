/**
 * Opens the notice for teachers when the school's administrator blocks the
 * Google sign-in (admin_policy_enforced, #3494).
 *
 * The sign-in fails in places without redux (the save dialog, the Google
 * Classroom hook), so the container on the page
 * (containers/google-admin-policy-notice.jsx) registers itself here.
 */
let host = null;

/**
 * Register the place that shows the notice.
 * @param {Function} open - Opens the notice.
 * @returns {Function} Unregisters it.
 */
export const setAdminPolicyNoticeHost = (open) => {
    host = open;
    return () => {
        if (host === open) host = null;
    };
};

/**
 * Open the notice.
 * @returns {boolean} False when there is no place on the page to show it.
 */
export const openAdminPolicyNotice = () => {
    if (!host) return false;
    host();
    return true;
};
