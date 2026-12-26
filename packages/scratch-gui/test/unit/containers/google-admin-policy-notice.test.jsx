/**
 * The notice for teachers when the school's administrator blocks the Google sign-in (#3494).
 */
import '@testing-library/jest-dom';
import { act, fireEvent, screen } from '@testing-library/react';
import React from 'react';
import GoogleAdminPolicyNotice from '../../../src/containers/google-admin-policy-notice.jsx';
import { createGoogleAuthError } from '../../../src/lib/google-auth-error';
import { GOOGLE_DRIVE_ALERT, showGoogleDriveError } from '../../../src/lib/google-drive-alerts';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

// The real container needs the redux store and pushes history.
jest.mock('../../../src/containers/modal.jsx', () => {
    const MockModal = ({ children, contentLabel, onRequestClose }) => (
        <div aria-label={contentLabel} role="dialog">
            <button data-testid="modal-close" onClick={onRequestClose} />
            {children}
        </div>
    );
    return MockModal;
});

const onShowAlert = jest.fn();
const fail = (code) => {
    act(() => {
        showGoogleDriveError(createGoogleAuthError(code, 'x'), GOOGLE_DRIVE_ALERT.SAVE_FAILED, onShowAlert);
    });
};

describe('GoogleAdminPolicyNotice', () => {
    beforeEach(() => {
        onShowAlert.mockClear();
    });

    afterEach(() => {
        delete navigator.clipboard;
        delete document.execCommand;
    });

    test('opens instead of the alert on admin_policy_enforced, and closes', () => {
        renderWithIntl(<GoogleAdminPolicyNotice />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fail('admin_policy_enforced');
        expect(screen.getByRole('dialog', { name: 'For teachers' })).toBeInTheDocument();
        expect(onShowAlert).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId('google-admin-policy-notice-close'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    test.each([
        ['access_denied', []],
        ['popup_closed', []],
        ['popup_failed_to_open', [['googleAuthPopupBlocked']]],
        ['invalid_request', [['googleAuthOther']]],
    ])('does not open on %s', (code, alerts) => {
        renderWithIntl(<GoogleAdminPolicyNotice />);
        fail(code);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(onShowAlert.mock.calls).toEqual(alerts);
    });

    test('falls back to the alert when the notice is not on the page', () => {
        const { unmount } = renderWithIntl(<GoogleAdminPolicyNotice />);
        unmount();
        fail('admin_policy_enforced');
        expect(onShowAlert.mock.calls).toEqual([['googleAuthAdminPolicy']]);
    });

    test('copies exactly the text it shows', async () => {
        const writeText = jest.fn().mockResolvedValue();
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        renderWithIntl(<GoogleAdminPolicyNotice />);
        fail('admin_policy_enforced');

        const button = screen.getByTestId('google-admin-policy-notice-copy');
        expect(button).toHaveTextContent('Copy');
        await act(async () => {
            fireEvent.click(button);
        });

        const shown = screen.getByTestId('google-admin-policy-notice-text').textContent;
        expect(shown).toContain('https://www.googleapis.com/auth/drive.file');
        expect(writeText).toHaveBeenCalledWith(shown);
        expect(button).toHaveTextContent('Copied');
    });

    test('says to copy by hand when the browser refuses to copy', async () => {
        const writeText = jest.fn().mockRejectedValue(new Error('denied'));
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        document.execCommand = jest.fn(() => false);
        renderWithIntl(<GoogleAdminPolicyNotice />);
        fail('admin_policy_enforced');

        await act(async () => {
            fireEvent.click(screen.getByTestId('google-admin-policy-notice-copy'));
        });

        expect(screen.getByTestId('google-admin-policy-notice-copy')).not.toHaveTextContent('Copied');
        expect(screen.getByRole('status')).toHaveTextContent('Could not copy');
    });
});
