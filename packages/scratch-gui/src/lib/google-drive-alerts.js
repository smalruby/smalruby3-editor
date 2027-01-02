/**
 * The editor alerts for Google Drive (#3120): what happened, then what to do.
 * They are registered in lib/alerts/index.jsx, so this file must not import the alerts reducer.
 */
import { defineMessages } from 'react-intl';
import { GOOGLE_AUTH_ALERT, googleAuthErrorAlertId, showAdminPolicyNotice } from './google-auth-error';

export const GOOGLE_DRIVE_ALERT = {
    NOT_CONFIGURED: 'googleDriveNotConfigured',
    OPEN_FAILED: 'googleDriveOpenFailed',
    DOWNLOAD_FAILED: 'googleDriveDownloadFailed',
    INVALID_FILE: 'googleDriveInvalidFile',
    SAVE_FAILED: 'googleDriveSaveFailed',
    SIGN_IN_EXPIRED: 'googleDriveSignInExpired',
    FILENAME_REQUIRED: 'googleDriveFilenameRequired',
};

/** Every alert about Google Drive. A new one replaces the earlier one. */
export const GOOGLE_DRIVE_ALERT_IDS = [...Object.values(GOOGLE_DRIVE_ALERT), ...Object.values(GOOGLE_AUTH_ALERT)];

/** The alerts that are out of date once a save succeeds. */
export const GOOGLE_DRIVE_SAVE_ALERT_IDS = [
    GOOGLE_DRIVE_ALERT.SAVE_FAILED,
    GOOGLE_DRIVE_ALERT.SIGN_IN_EXPIRED,
    ...Object.values(GOOGLE_AUTH_ALERT),
];

/** The alerts about the "Save a copy to Google Drive" dialog. They are out of date once it closes. */
export const GOOGLE_DRIVE_SAVE_DIALOG_ALERT_IDS = [
    GOOGLE_DRIVE_ALERT.FILENAME_REQUIRED,
    GOOGLE_DRIVE_ALERT.OPEN_FAILED,
];

export const googleDriveAlertMessages = defineMessages({
    [GOOGLE_DRIVE_ALERT.NOT_CONFIGURED]: {
        id: 'gui.googleDriveAlerts.notConfigured',
        defaultMessage: 'Google Drive is not set up. Please contact the administrator.',
        description: 'Alert when the Google Drive API is not configured',
    },
    [GOOGLE_DRIVE_ALERT.OPEN_FAILED]: {
        id: 'gui.googleDriveAlerts.openFailed',
        defaultMessage: 'Could not open Google Drive. Please check the network and try again.',
        description: 'Alert when the Google Drive file or folder picker could not be opened',
    },
    [GOOGLE_DRIVE_ALERT.DOWNLOAD_FAILED]: {
        id: 'gui.googleDriveAlerts.downloadFailed',
        defaultMessage: 'Could not load the project from Google Drive. Please check the network and load it again.',
        description: 'Alert when a file could not be downloaded from Google Drive',
    },
    [GOOGLE_DRIVE_ALERT.INVALID_FILE]: {
        id: 'gui.googleDriveAlerts.invalidFile',
        defaultMessage: 'Could not read this file as a project. Please choose a Smalruby project file (.sb3).',
        description: 'Alert when the file chosen from Google Drive is not a project that can be loaded',
    },
    [GOOGLE_DRIVE_ALERT.SAVE_FAILED]: {
        id: 'gui.googleDriveAlerts.saveFailed',
        defaultMessage: 'Could not save to Google Drive. Please check the network and save again.',
        description: 'Alert when a project could not be saved to Google Drive',
    },
    [GOOGLE_DRIVE_ALERT.SIGN_IN_EXPIRED]: {
        id: 'gui.googleDriveAlerts.signInExpired',
        defaultMessage:
            'Your Google sign-in ran out, so the project was not saved. Choose "Save" in the menu and sign in again.',
        description:
            'Alert on the mobile screen when the auto-save stopped because the Google sign-in ran out; ' +
            '"Save" is the item of the mobile menu (gui.mobile.drawer.file.save)',
    },
    [GOOGLE_DRIVE_ALERT.FILENAME_REQUIRED]: {
        id: 'gui.googleDriveAlerts.filenameRequired',
        defaultMessage: 'The project cannot be saved without a file name. Please enter a file name.',
        description: 'Alert when the file name is empty in the "Save a copy to Google Drive" dialog',
    },
});

/**
 * Choose the alert for an error thrown while using Google Drive.
 * @param {*} error - The thrown value.
 * @param {string} fallbackAlertId - The alert for an error that is not a Google sign-in error.
 * @returns {?string} The alert id, or null when nothing should be shown (the
 *   user did not allow access or closed the sign-in window).
 */
export const googleDriveErrorAlertId = (error, fallbackAlertId) => {
    const authAlertId = googleAuthErrorAlertId(error);
    if (authAlertId === null) return fallbackAlertId;
    return authAlertId || null;
};

/**
 * Tell the user about an error thrown while using Google Drive: the notice for
 * teachers when the school's administrator blocked the sign-in (#3494), an
 * editor alert for the others.
 * @param {*} error - The thrown value.
 * @param {string} fallbackAlertId - The alert for an error that is not a Google sign-in error.
 * @param {Function} onShowAlert - Shows the alert with the given id.
 */
export const showGoogleDriveError = (error, fallbackAlertId, onShowAlert) => {
    if (showAdminPolicyNotice(error)) return;
    const alertId = googleDriveErrorAlertId(error, fallbackAlertId);
    if (alertId) onShowAlert(alertId);
};
