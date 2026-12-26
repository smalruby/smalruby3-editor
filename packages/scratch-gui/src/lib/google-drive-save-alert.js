/**
 * Decide the Google Drive save notices on the mobile screen (#3766).
 *
 * The PC menu bar shows "Saving project..." / "Project saved." next to the menus, but the mobile
 * screen has no menu bar and the drawer closes when "Save" is pressed. The drawer watches the
 * save statuses from GoogleDriveSaverHOC and shows the existing alerts instead.
 */

export const GOOGLE_DRIVE_SAVING_ALERT_ID = 'googleDriveSaving';
export const GOOGLE_DRIVE_SAVED_ALERT_ID = 'googleDriveSaved';

export const GOOGLE_DRIVE_SAVE_ALERT_SAVING = 'saving';
export const GOOGLE_DRIVE_SAVE_ALERT_SAVED = 'saved';
export const GOOGLE_DRIVE_SAVE_ALERT_CLOSE_SAVING = 'close-saving';

/**
 * Merge the two save statuses ("Save a copy" and "Save directly") into one.
 * @param {string} [saveStatus] - "Save a copy" status ('idle' | 'saving' | 'saved').
 * @param {string} [saveDirectStatus] - "Save directly" status ('idle' | 'saving' | 'saved' | 'auth_error').
 * @returns {string} 'saving', 'saved' or 'idle'.
 */
export const mergeGoogleDriveSaveStatus = (saveStatus, saveDirectStatus) => {
    if (saveStatus === 'saving' || saveDirectStatus === 'saving') return 'saving';
    if (saveStatus === 'saved' || saveDirectStatus === 'saved') return 'saved';
    return 'idle';
};

/**
 * Decide which notice to show when the merged status changes.
 * The "saved" alert closes itself after a few seconds, so going back to idle from saved does nothing.
 * @param {string} prev - The merged status before.
 * @param {string} next - The merged status now.
 * @returns {?string} One of the GOOGLE_DRIVE_SAVE_ALERT_* values, or null to do nothing.
 */
export const decideGoogleDriveSaveAlert = (prev, next) => {
    if (prev === next) return null;
    if (next === 'saving') return GOOGLE_DRIVE_SAVE_ALERT_SAVING;
    if (next === 'saved') return GOOGLE_DRIVE_SAVE_ALERT_SAVED;
    if (prev === 'saving') return GOOGLE_DRIVE_SAVE_ALERT_CLOSE_SAVING;
    return null;
};
