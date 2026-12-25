/**
 * The failures of Google Drive, the Ruby version and the mesh v1 migration are editor alerts,
 * not the browser's alert (#3120).
 */
import { createIntl } from 'react-intl';
import alerts, { AlertLevels } from '../../../src/lib/alerts/index.jsx';
import { createGoogleAuthError } from '../../../src/lib/google-auth-error';
import { GOOGLE_DRIVE_ALERT, googleDriveErrorAlertId } from '../../../src/lib/google-drive-alerts';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

const GOOGLE_AUTH_ALERT_IDS = ['googleAuthAdminPolicy', 'googleAuthPopupBlocked', 'googleAuthOther'];
const WARN_IDS = [...Object.values(GOOGLE_DRIVE_ALERT), ...GOOGLE_AUTH_ALERT_IDS, 'cannotSwitchToV1'];

const findAlert = (alertId) => alerts.find((alert) => alert.alertId === alertId);

/**
 * The message id of an alert whose content is a span around a FormattedMessage.
 * @param {string} alertId The alert id.
 * @returns {string} The message id.
 */
const messageIdOf = (alertId) => findAlert(alertId).content.props.children.props.id;

describe('the alerts', () => {
    test.each(WARN_IDS)('%s is an orange warning that can be closed', (alertId) => {
        expect(findAlert(alertId)).toMatchObject({ level: AlertLevels.WARN, closeButton: true });
    });

    test.each([...WARN_IDS, 'meshV1AutoMigrated'])('%s is written in the 3 languages', (alertId) => {
        const id = messageIdOf(alertId);
        [
            ['en', en],
            ['ja', ja],
            ['ja', jaHira],
        ].forEach(([locale, messages]) => {
            expect(messages[id]).toBeTruthy();
            const intl = createIntl({ locale, messages });
            expect(intl.formatMessage({ id }, { url: 'URL' })).toBeTruthy();
        });
        expect(jaHira[id]).not.toMatch(/[一-龠]/);
    });

    test('a new Google Drive alert replaces the earlier one', () => {
        [...Object.values(GOOGLE_DRIVE_ALERT), ...GOOGLE_AUTH_ALERT_IDS].forEach((alertId) => {
            expect(findAlert(alertId).clearList).toEqual(
                expect.arrayContaining([...Object.values(GOOGLE_DRIVE_ALERT), ...GOOGLE_AUTH_ALERT_IDS]),
            );
        });
    });

    test('the sign-in alert links to the Google account connections page in a new tab', () => {
        const { container } = renderWithIntl(findAlert('googleAuthOther').content);
        const link = container.querySelector('a');
        expect(link.getAttribute('href')).toBe('https://myaccount.google.com/connections');
        expect(link.getAttribute('target')).toBe('_blank');
    });
});

describe('googleDriveErrorAlertId', () => {
    test('uses the alert of the Google sign-in error', () => {
        const error = createGoogleAuthError('admin_policy_enforced', 'x');
        expect(googleDriveErrorAlertId(error, GOOGLE_DRIVE_ALERT.SAVE_FAILED)).toBe('googleAuthAdminPolicy');
    });

    test('shows nothing when the user closed the sign-in window', () => {
        const error = createGoogleAuthError('popup_closed', 'x');
        expect(googleDriveErrorAlertId(error, GOOGLE_DRIVE_ALERT.SAVE_FAILED)).toBeNull();
    });

    test('uses the fallback for the other errors', () => {
        expect(googleDriveErrorAlertId(new Error('x'), GOOGLE_DRIVE_ALERT.SAVE_FAILED)).toBe('googleDriveSaveFailed');
    });
});
