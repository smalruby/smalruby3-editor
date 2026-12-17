/* eslint-env jest */
/**
 * The folder picker is drawn by Google outside React. When the "save a copy" dialog closes while the picker is
 * open (on a phone, a back swipe closes the modal through popstate), the picker must close with it; otherwise a
 * folder picked there reaches a dialog that is gone and nothing is saved (#3779).
 */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import GoogleDriveSaveDialog from '../../../src/components/google-drive-save-dialog/google-drive-save-dialog.jsx';
import googleDriveAPI from '../../../src/lib/google-drive-api';

jest.mock('../../../src/lib/google-drive-api', () => ({
    __esModule: true,
    default: {
        showFolderPicker: jest.fn().mockResolvedValue(undefined),
        closeFolderPicker: jest.fn(),
    },
}));

// The real container needs the redux store and pushes history; the dialog's own behavior is what matters here.
jest.mock('../../../src/containers/modal.jsx', () => {
    const MockModal = ({ children }) => <div data-testid="modal">{children}</div>;
    return MockModal;
});

const renderDialog = (props = {}) => {
    const all = { defaultFilename: 'a', isVisible: true, locale: 'en', onCancel: jest.fn(), onSave: jest.fn(), ...props };
    const view = render(
        <IntlProvider locale="en">
            <GoogleDriveSaveDialog {...all} />
        </IntlProvider>,
    );
    const rerender = (next) =>
        view.rerender(
            <IntlProvider locale="en">
                <GoogleDriveSaveDialog {...all} {...next} />
            </IntlProvider>,
        );
    return { ...view, rerender };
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
