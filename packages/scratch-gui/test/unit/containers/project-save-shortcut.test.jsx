// Ctrl+S（Mac は ⌘S）で作品を保存する（#3511・E1〜E4）。
import { render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ProjectSaveShortcut from '../../../src/containers/project-save-shortcut.jsx';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target';
import googleDriveFileReducer, { setGoogleDriveFile } from '../../../src/reducers/google-drive-file';
import { LoadingState } from '../../../src/reducers/project-state';
import saveTargetReducer from '../../../src/reducers/save-target';

const makeVm = () => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    return vm;
};

const makeStore = (vm) =>
    createStore(
        combineReducers({
            scratchGui: combineReducers({
                googleDriveFile: googleDriveFileReducer,
                projectState: (state = { loadingState: LoadingState.SHOWING_WITHOUT_ID }) => state,
                saveTarget: saveTargetReducer,
                vm: (state = vm) => state,
            }),
        }),
    );

/**
 * キーを押す。
 * @param {EventTarget} target - 押す場所。
 * @param {object} init - キーの中身。
 * @returns {KeyboardEvent} 送ったイベント。
 */
const press = (target, init) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
};

const CTRL_S = { ctrlKey: true, key: 's', code: 'KeyS' };

describe('ProjectSaveShortcut', () => {
    let vm;
    let store;
    let controller;
    let props;
    let view;

    const mount = (extra = {}) => {
        props = {
            canSave: false,
            isMac: false,
            onClickSave: jest.fn(),
            onSaveDirectlyToGoogleDrive: jest.fn(),
            onSaveToComputer: jest.fn(),
            ...extra,
        };
        view = render(
            <Provider store={store}>
                <ProjectSaveShortcut {...props} />
                <div data-testid="modal">
                    <textarea data-testid="input" />
                </div>
            </Provider>,
        );
    };

    beforeEach(() => {
        vm = makeVm();
        store = makeStore(vm);
        controller = attachSaveTarget(vm, store);
    });

    afterEach(() => {
        detachSaveTarget(vm);
    });

    test('E1 / E4: Ctrl+S without a connection does not open the browser page save and saves to the computer', () => {
        mount();
        const event = press(document.body, CTRL_S);
        expect(event.defaultPrevented).toBe(true);
        expect(props.onSaveToComputer).toHaveBeenCalledWith({ overwrite: true });
        expect(props.onSaveDirectlyToGoogleDrive).not.toHaveBeenCalled();
        expect(props.onClickSave).not.toHaveBeenCalled();
    });

    test('overwrites the connected computer file', () => {
        controller.connectSavedComputerFile({ name: 'A.sb3' }, 'A.sb3');
        mount();
        press(document.body, CTRL_S);
        expect(props.onSaveToComputer).toHaveBeenCalledWith({ overwrite: true });
    });

    test('saves directly to the connected Google Drive file', () => {
        store.dispatch(setGoogleDriveFile('id', 'Drive.sb3', 'folder'));
        mount();
        press(document.body, CTRL_S);
        expect(props.onSaveDirectlyToGoogleDrive).toHaveBeenCalledWith(true);
        expect(props.onSaveToComputer).not.toHaveBeenCalled();
    });

    test('keeps the upstream server save when it is available', () => {
        mount({ canSave: true });
        press(document.body, CTRL_S);
        expect(props.onClickSave).toHaveBeenCalledTimes(1);
        expect(props.onSaveToComputer).not.toHaveBeenCalled();
    });

    test('E2: works while typing in an input inside a modal, even when the modal stops the key', () => {
        mount();
        const modal = view.getByTestId('modal');
        modal.addEventListener('keydown', (e) => e.stopPropagation());
        const event = press(view.getByTestId('input'), CTRL_S);
        expect(event.defaultPrevented).toBe(true);
        expect(props.onSaveToComputer).toHaveBeenCalledTimes(1);
    });

    test('E3: Cmd+S on Mac', () => {
        mount({ isMac: true });
        press(document.body, { metaKey: true, key: 's', code: 'KeyS' });
        expect(props.onSaveToComputer).toHaveBeenCalledTimes(1);
        const ctrl = press(document.body, CTRL_S);
        expect(ctrl.defaultPrevented).toBe(false);
        expect(props.onSaveToComputer).toHaveBeenCalledTimes(1);
    });

    test('holding the keys down saves once', () => {
        mount();
        press(document.body, CTRL_S);
        const repeated = press(document.body, { ...CTRL_S, repeat: true });
        expect(repeated.defaultPrevented).toBe(true);
        expect(props.onSaveToComputer).toHaveBeenCalledTimes(1);
    });

    test('other keys are left alone', () => {
        mount();
        const event = press(document.body, { ctrlKey: true, key: 'c', code: 'KeyC' });
        expect(event.defaultPrevented).toBe(false);
        expect(props.onSaveToComputer).not.toHaveBeenCalled();
    });

    test('stops listening when unmounted', () => {
        mount();
        view.unmount();
        const event = press(document.body, CTRL_S);
        expect(event.defaultPrevented).toBe(false);
    });
});
