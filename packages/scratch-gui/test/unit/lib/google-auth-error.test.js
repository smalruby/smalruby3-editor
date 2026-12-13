/**
 * Telling the Google sign-in errors apart, so the alert says what to do (#3456).
 */
import {
    GOOGLE_AUTH_ERROR_KIND,
    GOOGLE_CONNECTIONS_URL,
    alertGoogleAuthError,
    createGoogleAuthError,
    googleAuthErrorKind,
    googleAuthErrorMessage,
} from '../../../src/lib/google-auth-error';

const intl = {
    formatMessage: (descriptor, values) => {
        let text = descriptor.defaultMessage;
        Object.keys(values || {}).forEach((key) => {
            text = text.replace(`{${key}}`, values[key]);
        });
        return `${descriptor.id}|${text}`;
    },
};

describe('createGoogleAuthError', () => {
    test('keeps the Google error code on the error', () => {
        const error = createGoogleAuthError('invalid_request', 'Authentication failed');
        expect(error).toBeInstanceOf(Error);
        expect(error.message).toBe('Authentication failed: invalid_request');
        expect(error.googleAuthError).toBe('invalid_request');
    });
});

describe('googleAuthErrorKind', () => {
    test.each([
        ['admin_policy_enforced', GOOGLE_AUTH_ERROR_KIND.ADMIN_POLICY],
        ['access_denied', GOOGLE_AUTH_ERROR_KIND.DENIED],
        ['popup_closed', GOOGLE_AUTH_ERROR_KIND.CLOSED],
        ['popup_failed_to_open', GOOGLE_AUTH_ERROR_KIND.POPUP_BLOCKED],
        ['invalid_request', GOOGLE_AUTH_ERROR_KIND.OTHER],
        ['unknown', GOOGLE_AUTH_ERROR_KIND.OTHER],
    ])('%s is %s', (code, kind) => {
        expect(googleAuthErrorKind(createGoogleAuthError(code, 'x'))).toBe(kind);
    });

    test('returns null for an error that did not come from the Google sign-in', () => {
        expect(googleAuthErrorKind(new Error('Failed to fetch'))).toBeNull();
        expect(googleAuthErrorKind(null)).toBeNull();
    });
});

describe('googleAuthErrorMessage', () => {
    test('asks to have the school administrator allow Smalruby', () => {
        const message = googleAuthErrorMessage(intl, createGoogleAuthError('admin_policy_enforced', 'x'));
        expect(message).toMatch(/^gui\.googleAuthError\.adminPolicy\|/);
    });

    test('stays quiet when the user did not allow or closed the popup', () => {
        expect(googleAuthErrorMessage(intl, createGoogleAuthError('access_denied', 'x'))).toBe('');
        expect(googleAuthErrorMessage(intl, createGoogleAuthError('popup_closed', 'x'))).toBe('');
    });

    test('asks to allow popups when the popup could not open', () => {
        const message = googleAuthErrorMessage(intl, createGoogleAuthError('popup_failed_to_open', 'x'));
        expect(message).toMatch(/^gui\.googleAuthError\.popupBlocked\|/);
    });

    test('points to the Google account connections page for the other errors', () => {
        const message = googleAuthErrorMessage(intl, createGoogleAuthError('invalid_request', 'x'));
        expect(message).toMatch(/^gui\.googleAuthError\.other\|/);
        expect(message).toContain(GOOGLE_CONNECTIONS_URL);
        expect(GOOGLE_CONNECTIONS_URL).toBe('https://myaccount.google.com/connections');
    });

    test('returns null for an error that did not come from the Google sign-in', () => {
        expect(googleAuthErrorMessage(intl, new Error('boom'))).toBeNull();
    });
});

describe('alertGoogleAuthError', () => {
    let alertSpy;

    beforeEach(() => {
        alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
    });

    afterEach(() => {
        alertSpy.mockRestore();
    });

    test('alerts the message and reports it handled the error', () => {
        expect(alertGoogleAuthError(intl, createGoogleAuthError('invalid_request', 'x'))).toBe(true);
        expect(alertSpy).toHaveBeenCalledTimes(1);
    });

    test('handles a quiet error without an alert', () => {
        expect(alertGoogleAuthError(intl, createGoogleAuthError('access_denied', 'x'))).toBe(true);
        expect(alertSpy).not.toHaveBeenCalled();
    });

    test('leaves other errors to the caller', () => {
        expect(alertGoogleAuthError(intl, new Error('boom'))).toBe(false);
        expect(alertSpy).not.toHaveBeenCalled();
    });
});
