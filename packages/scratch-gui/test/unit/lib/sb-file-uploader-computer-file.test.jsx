// 「コンピューターから読み込む」を showOpenFilePicker で開き、開いたファイルにつなぐ（#3511・A4〜A9）。
// 本物の redux（project-state・save-target）と保存先のコントローラーで、読み込みの流れ全体を確かめる。
import { act, waitFor } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import { WRITE_BLOCKED_KEY } from '../../../src/lib/computer-file';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target';
import SBFileUploaderHOC from '../../../src/lib/sb-file-uploader-hoc.jsx';
import googleDriveFileReducer from '../../../src/reducers/google-drive-file';
import projectStateReducer, { LoadingState } from '../../../src/reducers/project-state';
import projectTitleReducer from '../../../src/reducers/project-title';
import saveTargetReducer from '../../../src/reducers/save-target';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

const GOOD = 'good-project';
const BROKEN = 'broken-project';

/**
 * VM のまね。loadProject は Promise の中で PROJECT_LOADED を出す。壊れた中身は失敗する。
 * @returns {object} VM のまね。
 */
const makeVm = () => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    vm.loaded = [];
    vm.loadProject = jest.fn((data) =>
        Promise.resolve().then(() => {
            const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
            if (text === BROKEN) throw new Error('broken');
            vm.loaded.push(text);
            vm.runtime.emit('PROJECT_LOADED');
        }),
    );
    vm.toJSON = jest.fn(() => 'previous-project');
    vm.hasMeshV1Project = jest.fn(() => Promise.resolve(false));
    return vm;
};

const makeStore = (vm) =>
    createStore(
        combineReducers({
            scratchGui: combineReducers({
                googleDriveFile: googleDriveFileReducer,
                projectState: projectStateReducer,
                projectTitle: projectTitleReducer,
                saveTarget: saveTargetReducer,
                projectChanged: (state = true) => state,
                test: (state = { isTest: false }) => state,
                lessonMode: (state = null) => state,
                vm: (state = vm) => state,
            }),
            session: (state = {}) => state,
        }),
        {
            scratchGui: {
                projectState: {
                    error: null,
                    projectData: null,
                    projectId: '0',
                    loadingState: LoadingState.SHOWING_WITHOUT_ID,
                },
            },
        },
    );

const domError = (name) => {
    const error = new Error(name);
    error.name = name;
    return error;
};

/**
 * 開くファイルの handle のまね。
 * @param {string} name - ファイルの名前。
 * @param {string} text - 中身。
 * @param {string} [permission] - 書きこみの許可を聞いたときの答え。
 * @returns {object} handle のまね。
 */
const makeHandle = (name, text, permission = 'prompt') => ({
    name,
    getFile: jest.fn(async () => new File([text], name, { lastModified: 1234 })),
    // 開いたときは許可を聞かない（#3657）。いまの許可（queryPermission）だけを見る
    queryPermission: jest.fn(async () => permission),
    requestPermission: jest.fn(async () => 'granted'),
    createWritable: jest.fn(),
});

let captured;
const Child = (props) => {
    captured = props;
    return <div />;
};
const Uploader = SBFileUploaderHOC(Child);

describe('SBFileUploaderHOC with File System Access (#3511)', () => {
    let vm;
    let store;
    let controller;

    const saveTarget = () => store.getState().scratchGui.saveTarget;
    const open = async () => {
        await act(async () => {
            captured.onStartSelectingFileUpload();
        });
    };
    const settle = async () => {
        await waitFor(() =>
            expect(store.getState().scratchGui.projectState.loadingState).toBe(LoadingState.SHOWING_WITHOUT_ID),
        );
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    };

    beforeEach(() => {
        vm = makeVm();
        store = makeStore(vm);
        controller = attachSaveTarget(vm, store);
        window.showOpenFilePicker = jest.fn();
        window.showSaveFilePicker = jest.fn();
        window.confirm = jest.fn(() => true);
        window.alert = jest.fn();
        window.localStorage.removeItem(WRITE_BLOCKED_KEY);
        renderWithIntl(
            <Provider store={store}>
                <Uploader canSave={false} />
            </Provider>,
        );
    });

    afterEach(() => {
        detachSaveTarget(vm);
        delete window.showOpenFilePicker;
        delete window.showSaveFilePicker;
    });

    /**
     * いまの作品を A につないでおく。
     * @returns {object} A の handle。
     */
    const connectA = () => {
        const a = makeHandle('A.sb3', 'a');
        controller.connectSavedComputerFile(a, 'A.sb3');
        return a;
    };

    test('A4: opening B connects B without asking for write permission, and names the project B', async () => {
        connectA();
        const b = makeHandle('B.sb3', GOOD);
        window.showOpenFilePicker.mockResolvedValue([b]);
        await open();
        await settle();
        expect(vm.loaded).toEqual([GOOD]);
        // #3657: 開いた直後に許可の画面を出さない。許可は「直ちに保存」を押したときに聞く
        expect(b.requestPermission).not.toHaveBeenCalled();
        expect(b.queryPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
        expect(saveTarget()).toMatchObject({ kind: 'computer', name: 'B.sb3', dirtyCount: 0, problem: null });
        expect(controller.handle).toBe(b);
        expect(controller.writePermission).toBe('prompt');
        // #3512: autosave compares the time of the file before writing
        expect(controller.lastModified).toBe(1234);
        expect(store.getState().scratchGui.projectTitle).toBe('B');
        // the <input> is not used
        expect(document.querySelector('input[type=file]')).toBe(null);
    });

    test('C1: a file already allowed to be written is opened with the permission and is saved automatically', async () => {
        const b = makeHandle('B.sb3', GOOD, 'granted');
        window.showOpenFilePicker.mockResolvedValue([b]);
        await open();
        await settle();
        expect(b.requestPermission).not.toHaveBeenCalled();
        expect(controller.writePermission).toBe('granted');
    });

    test('C2: a denied permission still opens the project; the connection remembers the answer', async () => {
        const b = makeHandle('B.sb3', GOOD, 'denied');
        window.showOpenFilePicker.mockResolvedValue([b]);
        await open();
        await settle();
        expect(vm.loaded).toEqual([GOOD]);
        expect(saveTarget().kind).toBe('computer');
        expect(controller.writePermission).toBe('denied');
    });

    test('A5: cancelling the picker keeps A and the project', async () => {
        const a = connectA();
        vm.emit('PROJECT_CHANGED');
        window.showOpenFilePicker.mockRejectedValue(domError('AbortError'));
        await open();
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(vm.loadProject).not.toHaveBeenCalled();
        expect(saveTarget()).toMatchObject({ kind: 'computer', name: 'A.sb3', dirtyCount: 1 });
        expect(controller.handle).toBe(a);
    });

    test('A6: cancelling "replace the project?" keeps A', async () => {
        const a = connectA();
        window.confirm = jest.fn(() => false);
        window.showOpenFilePicker.mockResolvedValue([makeHandle('B.sb3', GOOD)]);
        await open();
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(window.confirm).toHaveBeenCalled();
        expect(vm.loadProject).not.toHaveBeenCalled();
        expect(saveTarget()).toMatchObject({ kind: 'computer', name: 'A.sb3' });
        expect(controller.handle).toBe(a);
    });

    test('A8: a broken file goes back to the previous project and keeps A', async () => {
        const a = connectA();
        window.showOpenFilePicker.mockResolvedValue([makeHandle('Broken.sb3', BROKEN)]);
        await open();
        await settle();
        expect(window.alert).toHaveBeenCalled();
        expect(vm.loaded).toEqual(['previous-project']);
        expect(saveTarget()).toMatchObject({ kind: 'computer', name: 'A.sb3' });
        expect(controller.handle).toBe(a);
    });

    test.each(['old.sb2', 'older.sb', 'other.zip'])('A9: %s opens the project but connects nothing', async (name) => {
        connectA();
        const handle = makeHandle(name, GOOD);
        window.showOpenFilePicker.mockResolvedValue([handle]);
        await open();
        await settle();
        expect(vm.loaded).toEqual([GOOD]);
        expect(handle.requestPermission).not.toHaveBeenCalled();
        expect(saveTarget().kind).toBe('none');
        expect(controller.handle).toBe(null);
    });

    test('C4: a blocked picker falls back to the <input> and remembers it', async () => {
        window.showOpenFilePicker.mockRejectedValue(domError('SecurityError'));
        await open();
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(document.querySelector('input[type=file]')).not.toBe(null);
        expect(window.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe('1');
    });

    test('C6: without File System Access, the <input> is used as before', async () => {
        delete window.showOpenFilePicker;
        await open();
        expect(document.querySelector('input[type=file]')).not.toBe(null);
    });

    test('a file opened through the <input> is not connected', async () => {
        connectA();
        delete window.showOpenFilePicker;
        await open();
        const input = document.querySelector('input[type=file]');
        Object.defineProperty(input, 'files', { value: [new File([GOOD], 'B.sb3')] });
        await act(async () => {
            input.onchange({ target: input });
        });
        await settle();
        expect(vm.loaded).toEqual([GOOD]);
        expect(saveTarget().kind).toBe('none');
    });
});
