// メニューバーの右の「直ちに保存」（パソコンのファイル・#3512・D2・C1・C3・B9）。
import { act, fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ComputerFileSaveStatus from '../../../src/containers/computer-file-save-status.jsx';
import googleDriveFileReducer, { setGoogleDriveFile } from '../../../src/reducers/google-drive-file';
import saveTargetReducer, {
    connectComputerSaveTarget,
    setSaveTargetDirtyCount,
    setSaveTargetProblem,
    setSaveTargetStatus,
} from '../../../src/reducers/save-target';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

const makeStore = () =>
    createStore(
        combineReducers({
            scratchGui: combineReducers({
                googleDriveFile: googleDriveFileReducer,
                saveTarget: saveTargetReducer,
            }),
        }),
    );

const BUTTON = 'computer-file-save-directly-button';

describe('ComputerFileSaveStatus', () => {
    let store;
    let onSaveNow;

    beforeEach(() => {
        jest.useFakeTimers();
        store = makeStore();
        onSaveNow = jest.fn();
        renderWithIntl(
            <Provider store={store}>
                <ComputerFileSaveStatus onSaveNow={onSaveNow} />
            </Provider>,
        );
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    const dispatch = (action) =>
        act(() => {
            store.dispatch(action);
        });

    test('shows nothing when not connected to a computer file, even with changes', () => {
        dispatch(setSaveTargetDirtyCount(2));
        expect(screen.queryByTestId(BUTTON)).toBeNull();
        dispatch(setGoogleDriveFile('id1', 'drive.sb3', null));
        expect(screen.queryByTestId(BUTTON)).toBeNull();
    });

    test('A1: shows nothing for a connected file without changes', () => {
        dispatch(connectComputerSaveTarget('a.sb3', 0));
        expect(screen.queryByTestId(BUTTON)).toBeNull();
    });

    test('D2: shows "Save directly" for a connected file with changes and saves on click', () => {
        dispatch(connectComputerSaveTarget('a.sb3', 0));
        dispatch(setSaveTargetDirtyCount(1));
        const button = screen.getByTestId(BUTTON);
        expect(button.textContent).toBe('Save directly');
        expect(button.getAttribute('title')).toBeNull();
        fireEvent.click(button);
        expect(onSaveNow).toHaveBeenCalledTimes(1);
        expect(onSaveNow).toHaveBeenCalledWith({ overwrite: true });
    });

    test('shows "Saving project..." while writing and "Project saved." for 3 seconds after', () => {
        dispatch(connectComputerSaveTarget('a.sb3', 1));
        dispatch(setSaveTargetStatus('saving'));
        expect(screen.getByText('Saving project...')).toBeTruthy();
        expect(screen.queryByTestId(BUTTON)).toBeNull();
        dispatch(setSaveTargetDirtyCount(0));
        dispatch(setSaveTargetStatus('idle'));
        expect(screen.getByText('Project saved.')).toBeTruthy();
        act(() => {
            jest.advanceTimersByTime(3000);
        });
        expect(screen.queryByText('Project saved.')).toBeNull();
    });

    test('C1/C3: without the write permission the button says that clicking allows saving', () => {
        dispatch(connectComputerSaveTarget('a.sb3', 0));
        dispatch(setSaveTargetProblem('permission'));
        const button = screen.getByTestId(BUTTON);
        expect(button.getAttribute('title')).toBe('Click to allow saving to the file and save the project.');
    });

    test('B9: after autosave stopped, the button stays and says so', () => {
        dispatch(connectComputerSaveTarget('a.sb3', 1));
        dispatch(setSaveTargetStatus('saving'));
        dispatch(setSaveTargetStatus('error'));
        dispatch(setSaveTargetProblem('failed'));
        expect(screen.queryByText('Project saved.')).toBeNull();
        const button = screen.getByTestId(BUTTON);
        expect(button.getAttribute('title')).toBe('Automatic saving has stopped. Click to save the project now.');
    });
});
