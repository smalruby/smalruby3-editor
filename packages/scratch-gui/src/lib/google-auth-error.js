/**
 * Google sign-in (Google Identity Services) errors, told apart so the alert
 * says what the user can do about each one (#3456).
 *
 * The token client reports two kinds of failure:
 * - `callback` with `response.error` (an OAuth error code such as
 *   `access_denied`, `admin_policy_enforced` or `invalid_request`);
 * - `error_callback` with `{type}` (`popup_closed`, `popup_failed_to_open` or
 *   `unknown`) when the popup never produced a response.
 * Both are turned into an Error carrying the code in `googleAuthError`.
 */
import { defineMessages } from 'react-intl';
import { openAdminPolicyNotice } from './google-admin-policy-notice';

/**
 * The page where a Google account removes the access it gave to an app.
 * Removing Smalruby's access there clears a stale grant that otherwise makes
 * Google stop the sign-in with invalid_request.
 */
export const GOOGLE_CONNECTIONS_URL = 'https://myaccount.google.com/connections';

export const GOOGLE_AUTH_ERROR_KIND = {
    ADMIN_POLICY: 'adminPolicy',
    DENIED: 'denied',
    CLOSED: 'closed',
    POPUP_BLOCKED: 'popupBlocked',
    OTHER: 'other',
};

/** The editor alert for each kind. The kinds that are not here show nothing. */
export const GOOGLE_AUTH_ALERT = {
    [GOOGLE_AUTH_ERROR_KIND.ADMIN_POLICY]: 'googleAuthAdminPolicy',
    [GOOGLE_AUTH_ERROR_KIND.POPUP_BLOCKED]: 'googleAuthPopupBlocked',
    [GOOGLE_AUTH_ERROR_KIND.OTHER]: 'googleAuthOther',
};

const KIND_BY_CODE = {
    admin_policy_enforced: GOOGLE_AUTH_ERROR_KIND.ADMIN_POLICY,
    access_denied: GOOGLE_AUTH_ERROR_KIND.DENIED,
    popup_closed: GOOGLE_AUTH_ERROR_KIND.CLOSED,
    popup_failed_to_open: GOOGLE_AUTH_ERROR_KIND.POPUP_BLOCKED,
};

export const googleAuthErrorMessages = defineMessages({
    adminPolicy: {
        id: 'gui.googleAuthError.adminPolicy',
        defaultMessage:
            'Your school (or organization) does not allow Smalruby to use this Google account. ' +
            'Please ask the administrator to allow Smalruby.',
        description: 'Alert when the Google Workspace administrator has not allowed Smalruby (admin_policy_enforced)',
    },
    popupBlocked: {
        id: 'gui.googleAuthError.popupBlocked',
        defaultMessage:
            'The Google sign-in window could not be opened. Please allow pop-ups for this site and try again.',
        description: 'Alert when the browser blocked the Google sign-in popup (popup_failed_to_open)',
    },
    other: {
        id: 'gui.googleAuthError.other',
        defaultMessage:
            'Could not sign in to Google. In your Google account, open "Third-party apps & services" ' +
            "({url}), remove Smalruby's access, and then try again.",
        description:
            'Alert for other Google sign-in errors such as invalid_request; {url} is the Google account connections page',
    },
});

/**
 * Build the Error for a Google sign-in failure.
 * @param {string} code - OAuth error code or GIS error_callback type.
 * @param {string} prefix - Start of the message, e.g. 'Authentication failed'.
 * @returns {Error} Error with the code in `googleAuthError`.
 */
export const createGoogleAuthError = (code, prefix) => {
    const error = new Error(`${prefix}: ${code}`);
    error.googleAuthError = code;
    return error;
};

/**
 * Tell which kind of Google sign-in failure an error is.
 * @param {*} error - Value thrown while getting a Google access token.
 * @returns {?string} One of GOOGLE_AUTH_ERROR_KIND, or null when the error did
 *   not come from the Google sign-in.
 */
export const googleAuthErrorKind = (error) => {
    const code = error && error.googleAuthError;
    if (typeof code !== 'string' || !code) return null;
    return KIND_BY_CODE[code] || GOOGLE_AUTH_ERROR_KIND.OTHER;
};

/**
 * The message to show for a Google sign-in failure.
 * @param {object} intl - react-intl intl object.
 * @param {*} error - Value thrown while getting a Google access token.
 * @returns {?string} The message; '' when nothing should be shown (the user
 *   did not allow access or closed the popup); null when the error did not come
 *   from the Google sign-in.
 */
export const googleAuthErrorMessage = (intl, error) => {
    switch (googleAuthErrorKind(error)) {
        case null:
            return null;
        case GOOGLE_AUTH_ERROR_KIND.DENIED:
        case GOOGLE_AUTH_ERROR_KIND.CLOSED:
            return '';
        case GOOGLE_AUTH_ERROR_KIND.ADMIN_POLICY:
            return intl.formatMessage(googleAuthErrorMessages.adminPolicy);
        case GOOGLE_AUTH_ERROR_KIND.POPUP_BLOCKED:
            return intl.formatMessage(googleAuthErrorMessages.popupBlocked);
        default:
            return intl.formatMessage(googleAuthErrorMessages.other, { url: GOOGLE_CONNECTIONS_URL });
    }
};

/**
 * The editor alert for a Google sign-in failure (registered in lib/alerts/index.jsx).
 * @param {*} error - Value thrown while getting a Google access token.
 * @returns {?string} The alert id; '' when nothing should be shown (the user
 *   did not allow access or closed the popup); null when the error did not come
 *   from the Google sign-in.
 */
export const googleAuthErrorAlertId = (error) => {
    const kind = googleAuthErrorKind(error);
    if (kind === null) return null;
    return GOOGLE_AUTH_ALERT[kind] || '';
};

/**
 * Open the notice for teachers when the school's administrator blocked the
 * sign-in (#3494).
 * @param {*} error - Value thrown while getting a Google access token.
 * @returns {boolean} True when the notice was opened; false for any other
 *   error, or when there is no place on the page to show the notice.
 */
export const showAdminPolicyNotice = (error) =>
    googleAuthErrorKind(error) === GOOGLE_AUTH_ERROR_KIND.ADMIN_POLICY && openAdminPolicyNotice();
