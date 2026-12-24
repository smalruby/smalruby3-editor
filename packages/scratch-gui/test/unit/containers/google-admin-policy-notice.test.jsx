/**
 * The notice for teachers when the school's administrator blocks the Google sign-in (#3494).
 */
import '@testing-library/jest-dom';
import { act, fireEvent, screen } from '@testing-library/react';
import React from 'react';
import GoogleAdminPolicyNotice from '../../../src/containers/google-admin-policy-notice.jsx';
import { alertGoogleAuthError, createGoogleAuthError } from '../../../src/lib/google-auth-error';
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

const intl = { formatMessage: (descriptor) => descriptor.defaultMessage };
const fail = (code) => {
    let handled;
    act(() => {
        handled = alertGoogleAuthError(intl, createGoogleAuthError(code, 'x'));
    });
    return handled;
};

describe('GoogleAdminPolicyNotice', () => {
    let alertSpy;

    beforeEach(() => {
        alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
    });

    afterEach(() => {
        alertSpy.mockRestore();
        delete navigator.clipboard;
        delete document.execCommand;
    });

    test('opens instead of the alert on admin_policy_enforced, and closes', () => {
        renderWithIntl(<GoogleAdminPolicyNotice />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        expect(fail('admin_policy_enforced')).toBe(true);
        expect(screen.getByRole('dialog', { name: 'For teachers' })).toBeInTheDocument();
        expect(alertSpy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId('google-admin-policy-notice-close'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    test.each(['access_denied', 'popup_closed', 'popup_failed_to_open', 'invalid_request'])(
        'does not open on %s',
        (code) => {
            renderWithIntl(<GoogleAdminPolicyNotice />);
            expect(fail(code)).toBe(true);
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        },
    );

    test('falls back to the alert when the notice is not on the page', () => {
        const { unmount } = renderWithIntl(<GoogleAdminPolicyNotice />);
        unmount();
        expect(fail('admin_policy_enforced')).toBe(true);
        expect(alertSpy).toHaveBeenCalledTimes(1);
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
