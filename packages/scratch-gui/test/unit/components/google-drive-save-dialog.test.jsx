/* eslint-env jest */
/**
 * The folder picker is drawn by Google outside React. When the "save a copy" dialog closes while the picker is
 * open (on a phone, a back swipe closes the modal through popstate), the picker must close with it; otherwise a
 * folder picked there reaches a dialog that is gone and nothing is saved (#3779).
 */
import '@testing-library/jest-dom';
import { fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import GoogleDriveSaveDialog from '../../../src/components/google-drive-save-dialog/google-drive-save-dialog.jsx';
import googleDriveAPI from '../../../src/lib/google-drive-api';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

jest.mock('../../../src/lib/google-drive-api', () => ({
    __esModule: true,
    default: {
        showFolderPicker: jest.fn().mockResolvedValue(undefined),
        closeFolderPicker: jest.fn(),
    },
}));

// The real container needs the redux store and pushes history; the dialog's own behavior is what matters here.
jest.mock('../../../src/containers/modal.jsx', () => {
    const MockModal = ({ children, contentLabel, headerTitle }) => (
        <div aria-label={contentLabel} data-testid="modal">
            <div data-testid="modal-title">{headerTitle}</div>
            {children}
        </div>
    );
    return MockModal;
});

const renderDialog = (props = {}) => {
    const all = {
        defaultFilename: 'a',
        isVisible: true,
        locale: 'en',
        onCancel: jest.fn(),
        onSave: jest.fn(),
        ...props,
    };
    const store = configureStore()({});
    const element = (next) => (
        <Provider store={store}>
            <IntlProvider locale="en">
                <GoogleDriveSaveDialog {...all} {...next} />
            </IntlProvider>
        </Provider>
    );
    const view = render(element());
    const alertIds = (type) =>
        store
            .getActions()
            .filter((a) => a.type === `scratch-gui/alerts/${type}`)
            .map((a) => a.alertId);
    return {
        ...view,
        props: all,
        rerender: (next) => view.rerender(element(next)),
        shownAlertIds: () => alertIds('SHOW_ALERT'),
        closedAlertIds: () => alertIds('CLOSE_ALERTS_WITH_ID'),
    };
};

describe('GoogleDriveSaveDialog: the folder picker closes with the dialog (#3779)', () => {
    beforeEach(() => {
        googleDriveAPI.showFolderPicker.mockClear();
        googleDriveAPI.closeFolderPicker.mockClear();
    });

    test('opens the folder picker when "Select folder" is chosen', () => {
        const { container } = renderDialog();
        fireEvent.change(container.querySelector('#location'), { target: { value: 'select-folder' } });
        expect(googleDriveAPI.showFolderPicker).toHaveBeenCalledTimes(1);
    });

    test('closes the folder picker when the dialog is hidden', () => {
        const { rerender } = renderDialog();
        expect(googleDriveAPI.closeFolderPicker).not.toHaveBeenCalled();
        rerender({ isVisible: false });
        expect(googleDriveAPI.closeFolderPicker).toHaveBeenCalledTimes(1);
    });

    test('closes the folder picker when the dialog is unmounted', () => {
        const { unmount } = renderDialog();
        unmount();
        expect(googleDriveAPI.closeFolderPicker).toHaveBeenCalledTimes(1);
    });

    test('does not close the picker while the dialog stays open', () => {
        const { rerender } = renderDialog();
        rerender({ defaultFilename: 'b' });
        expect(googleDriveAPI.closeFolderPicker).not.toHaveBeenCalled();
    });
});

describe('GoogleDriveSaveDialog: failures are shown as editor alerts (#3120)', () => {
    const selectFolder = (container) =>
        fireEvent.change(container.querySelector('#location'), { target: { value: 'select-folder' } });

    beforeEach(() => {
        googleDriveAPI.showFolderPicker.mockClear();
    });

    test('asks for a file name when it is empty, and does not save', () => {
        const { getByText, props, shownAlertIds } = renderDialog({ defaultFilename: ' ' });
        fireEvent.click(getByText('Save'));
        expect(shownAlertIds()).toEqual(['googleDriveFilenameRequired']);
        expect(props.onSave).not.toHaveBeenCalled();
    });

    test('tells that Google Drive could not be opened when the folder picker fails', async () => {
        googleDriveAPI.showFolderPicker.mockRejectedValueOnce(new Error('Failed to fetch'));
        const { container, shownAlertIds } = renderDialog();
        selectFolder(container);
        await waitFor(() => expect(shownAlertIds()).toEqual(['googleDriveOpenFailed']));
        expect(container.querySelector('#location').value).toBe('my-drive');
    });

    test('tells what to do about a Google sign-in error', async () => {
        googleDriveAPI.showFolderPicker.mockRejectedValueOnce(
            Object.assign(new Error('x'), { googleAuthError: 'popup_failed_to_open' }),
        );
        const { container, shownAlertIds } = renderDialog();
        selectFolder(container);
        await waitFor(() => expect(shownAlertIds()).toEqual(['googleAuthPopupBlocked']));
    });

    test('tells about an error reported by the folder picker', () => {
        const { container, shownAlertIds } = renderDialog();
        selectFolder(container);
        googleDriveAPI.showFolderPicker.mock.calls[0][0]({ error: 'boom' });
        expect(shownAlertIds()).toEqual(['googleDriveOpenFailed']);
    });

    // These alerts have no timeout, and on a phone they cover the file name field.
    test('closes the file name alert once a file name is typed', () => {
        const { closedAlertIds, container, getByText } = renderDialog({ defaultFilename: '' });
        fireEvent.click(getByText('Save'));
        expect(closedAlertIds()).toEqual([]);
        fireEvent.change(container.querySelector('#filename'), { target: { value: 'a' } });
        expect(closedAlertIds()).toEqual(['googleDriveFilenameRequired']);
    });

    test('closes the alerts of the dialog when it is hidden (saved or cancelled)', () => {
        const { closedAlertIds, rerender } = renderDialog();
        rerender({ isVisible: false });
        expect(closedAlertIds()).toEqual(['googleDriveFilenameRequired', 'googleDriveOpenFailed']);
    });

    test('closes the alerts of the dialog when it is unmounted while shown (on a phone)', () => {
        const { closedAlertIds, unmount } = renderDialog();
        unmount();
        expect(closedAlertIds()).toEqual(['googleDriveFilenameRequired', 'googleDriveOpenFailed']);
    });
});

describe('GoogleDriveSaveDialog: the title', () => {
    // On a narrow screen, the title wraps at the marks (U+200B) before the close button
    test.each([
        ['ja', ja, ['Googleドライブに', 'コピーを', '保存']],
        ['ja-Hira', jaHira, ['Googleドライブに', 'コピーを', 'ほぞん']],
    ])('wraps at the phrases in %s, and its name has no marks', (locale, messages, phrases) => {
        const { getByTestId } = render(
            <Provider store={configureStore()({})}>
                <IntlProvider locale="ja" messages={messages}>
                    <GoogleDriveSaveDialog isVisible locale={locale} onCancel={jest.fn()} onSave={jest.fn()} />
                </IntlProvider>
            </Provider>,
        );
        expect(getByTestId('modal-title').textContent.split('\u200B')).toEqual(phrases);
        expect(getByTestId('modal')).toHaveAttribute('aria-label', phrases.join(''));
    });
});
