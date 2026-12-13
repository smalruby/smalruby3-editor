import EventEmitter from 'events';
import { combineReducers, createStore } from 'redux';
import { WRITE_BLOCKED_KEY } from '../../../src/lib/computer-file';
import { setComputerFilePromptHost } from '../../../src/lib/computer-file-prompts';
import { saveProjectToComputer } from '../../../src/lib/save-project-to-computer';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target';
import googleDriveFileReducer, { setGoogleDriveFile } from '../../../src/reducers/google-drive-file';
import { LoadingState } from '../../../src/reducers/project-state';
import saveTargetReducer from '../../../src/reducers/save-target';

const projectStateReducer = (state = { loadingState: LoadingState.SHOWING_WITHOUT_ID }) => state;

const makeStore = () =>
    createStore(
        combineReducers({
            scratchGui: combineReducers({
                googleDriveFile: googleDriveFileReducer,
                projectState: projectStateReducer,
                saveTarget: saveTargetReducer,
            }),
        }),
    );

const makeVm = () => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    return vm;
};

const domError = (name) => {
    const error = new Error(name);
    error.name = name;
    return error;
};

/**
 * FileSystemFileHandle のまね。
 * @param {string} name - ファイルの名前。
 * @param {object} [options] - createWritable を失敗させるなど。
 * @returns {object} handle のまね。
 */
const makeHandle = (name, options = {}) => {
    const handle = {
        name,
        contents: [],
        createWritable: jest.fn(async () => {
            if (options.createError) throw options.createError;
            let buffered = null;
            return {
                write: async (data) => {
                    buffered = data;
                },
                close: async () => {
                    handle.contents.push(buffered);
                },
                abort: async () => {},
            };
        }),
    };
    return handle;
};

const makeStorage = () => {
    const data = {};
    return {
        getItem: (key) => (key in data ? data[key] : null),
        setItem: (key, value) => {
            data[key] = String(value);
        },
    };
};

const makeWin = (overrides = {}) => {
    const win = {
        showOpenFilePicker: jest.fn(),
        showSaveFilePicker: jest.fn(),
        navigator: { webdriver: false, userActivation: { isActive: true } },
        localStorage: makeStorage(),
        ...overrides,
    };
    win.self = win;
    win.top = win;
    return win;
};

const saveTargetOf = (store) => store.getState().scratchGui.saveTarget;

describe('save project to computer', () => {
    let vm;
    let store;
    let controller;
    let download;
    let notify;
    let content;

    const save = (win, extra = {}) =>
        saveProjectToComputer({
            vm,
            projectFilename: 'Project.sb3',
            getContent: jest.fn(async () => content),
            download,
            notify,
            win,
            ...extra,
        });

    beforeEach(() => {
        vm = makeVm();
        store = makeStore();
        controller = attachSaveTarget(vm, store);
        download = jest.fn();
        notify = jest.fn();
        content = 'sb3-content';
    });

    afterEach(() => {
        detachSaveTarget(vm);
    });

    test('C4 (#3665): tells through the alert on the screen, not window.alert', async () => {
        window.alert = jest.fn();
        const hostNotify = jest.fn();
        const unregister = setComputerFilePromptHost({ notify: hostNotify, ask: jest.fn() });
        try {
            const win = makeWin({
                showSaveFilePicker: jest.fn(async () => Promise.reject(domError('SecurityError'))),
            });
            const result = await save(win, { notify: undefined });
            expect(result).toEqual({ via: 'download', saved: true });
            expect(hostNotify).toHaveBeenCalledWith('writeBlocked');
            expect(window.alert).not.toHaveBeenCalled();
        } finally {
            unregister();
        }
    });

    test('C6: downloads where File System Access is not available', async () => {
        const result = await save(makeWin({ showSaveFilePicker: undefined }));
        expect(result).toEqual({ via: 'download', saved: true });
        expect(download).toHaveBeenCalledWith('Project.sb3', 'sb3-content');
        expect(saveTargetOf(store).kind).toBe('none');
    });

    test('writes the project to the chosen file and connects it', async () => {
        const handle = makeHandle('Chosen.sb3');
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => handle) });
        const result = await save(win);
        expect(result.saved).toBe(true);
        expect(result.via).toBe('file');
        expect(handle.contents).toEqual(['sb3-content']);
        expect(download).not.toHaveBeenCalled();
        // F4: the file keeps the name it was saved as
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'Chosen.sb3', dirtyCount: 0 });
        expect(controller.writePermission).toBe('granted');
    });

    test('A12: saving to a file while connected to Google Drive switches to the file', async () => {
        store.dispatch(setGoogleDriveFile('drive-id', 'Drive.sb3', 'folder'));
        expect(saveTargetOf(store).kind).toBe('googleDrive');
        const handle = makeHandle('C.sb3');
        await save(makeWin({ showSaveFilePicker: jest.fn(async () => handle) }));
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'C.sb3' });
        expect(store.getState().scratchGui.googleDriveFile.isGoogleDriveFile).toBe(false);
    });

    test('C8: cancelling the save picker changes nothing', async () => {
        const a = makeHandle('A.sb3');
        controller.connectSavedComputerFile(a, 'A.sb3');
        vm.emit('PROJECT_CHANGED');
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => Promise.reject(domError('AbortError'))) });
        const result = await save(win);
        expect(result).toEqual({ via: 'none', saved: false, reason: 'cancelled' });
        expect(download).not.toHaveBeenCalled();
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'A.sb3', dirtyCount: 1 });
        expect(a.contents).toEqual([]);
    });

    test('C4: a blocked picker downloads now, tells once, and downloads from then on', async () => {
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => Promise.reject(domError('SecurityError'))) });
        const first = await save(win);
        expect(first).toEqual({ via: 'download', saved: true });
        expect(notify).toHaveBeenCalledTimes(1);
        expect(notify).toHaveBeenCalledWith('writeBlocked');
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe('1');

        const second = await save(win);
        expect(second).toEqual({ via: 'download', saved: true });
        expect(win.showSaveFilePicker).toHaveBeenCalledTimes(1);
        expect(notify).toHaveBeenCalledTimes(1);
        expect(download).toHaveBeenCalledTimes(2);
    });

    test('C4: writing blocked after choosing the file downloads and keeps the previous target', async () => {
        store.dispatch(setGoogleDriveFile('drive-id', 'Drive.sb3', 'folder'));
        const blocked = makeHandle('C.sb3', { createError: domError('NotAllowedError') });
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => blocked) });
        const result = await save(win);
        expect(result).toEqual({ via: 'download', saved: true });
        expect(notify).toHaveBeenCalledWith('writeBlocked');
        expect(saveTargetOf(store).kind).toBe('googleDrive');
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe('1');
    });

    test('C7: a failed write tells it and keeps the project changed and the previous target', async () => {
        const a = makeHandle('A.sb3');
        controller.connectSavedComputerFile(a, 'A.sb3');
        vm.emit('PROJECT_CHANGED');
        const full = makeHandle('Full.sb3', { createError: domError('QuotaExceededError') });
        const result = await save(makeWin({ showSaveFilePicker: jest.fn(async () => full) }));
        expect(result.saved).toBe(false);
        expect(notify).toHaveBeenCalledWith('saveFailed');
        expect(download).not.toHaveBeenCalled();
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'A.sb3', dirtyCount: 1 });
        expect(controller.hasComputerFile()).toBe(true);
    });

    test('downloads this time when the picker cannot be opened outside a user action', async () => {
        const win = makeWin({ navigator: { userActivation: { isActive: false } } });
        const result = await save(win);
        expect(result).toEqual({ via: 'download', saved: true });
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe(null);
    });

    test('Ctrl+S overwrites the connected file without asking where to save', async () => {
        const a = makeHandle('A.sb3');
        controller.connectSavedComputerFile(a, 'A.sb3');
        vm.emit('PROJECT_CHANGED');
        const win = makeWin();
        const result = await save(win, { overwrite: true });
        expect(result).toMatchObject({ via: 'overwrite', saved: true });
        expect(win.showSaveFilePicker).not.toHaveBeenCalled();
        expect(a.contents).toEqual(['sb3-content']);
        expect(saveTargetOf(store).dirtyCount).toBe(0);
    });

    test('E4: Ctrl+S without a connected file saves like "Save to your computer"', async () => {
        const handle = makeHandle('Project.sb3');
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => handle) });
        const result = await save(win, { overwrite: true });
        expect(result.via).toBe('file');
        expect(win.showSaveFilePicker).toHaveBeenCalledTimes(1);
    });

    test('Ctrl+S tells a failed overwrite', async () => {
        const a = makeHandle('A.sb3', { createError: domError('NotReadableError') });
        controller.connectSavedComputerFile(a, 'A.sb3');
        const result = await save(makeWin(), { overwrite: true });
        expect(result).toMatchObject({ via: 'overwrite', saved: false, reason: 'error' });
        expect(notify).toHaveBeenCalledWith('saveFailed');
    });

    test('C4: Ctrl+S on an opened file whose writing is blocked saves like "Save to your computer"', async () => {
        // 書きこみを止めた端末で開いたファイル: 上書きを断られたら、選ぶ画面か書きこみで止められてダウンロードにする
        const opened = makeHandle('A.sb3', { createError: domError('NotAllowedError') });
        controller.connectSavedComputerFile(opened, 'A.sb3');
        vm.emit('PROJECT_CHANGED');
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => Promise.reject(domError('SecurityError'))) });
        const result = await save(win, { overwrite: true });
        expect(result).toEqual({ via: 'download', saved: true });
        expect(download).toHaveBeenCalledWith('Project.sb3', 'sb3-content');
        expect(notify).toHaveBeenCalledTimes(1);
        expect(notify).toHaveBeenCalledWith('writeBlocked');
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe('1');

        // 以後の Ctrl+S は、知らせずにダウンロードする
        const second = await save(win, { overwrite: true });
        expect(second).toEqual({ via: 'download', saved: true });
        expect(notify).toHaveBeenCalledTimes(1);
        expect(download).toHaveBeenCalledTimes(2);
    });

    test('Ctrl+S on an opened file whose writing was refused asks where to save', async () => {
        // 許可を断ったファイル: 「コンピューターに保存する」と同じく選ぶ画面を出し、選んだファイルにつなぐ
        const opened = makeHandle('A.sb3', { createError: domError('NotAllowedError') });
        controller.connectSavedComputerFile(opened, 'A.sb3');
        const chosen = makeHandle('C.sb3');
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => chosen) });
        const result = await save(win, { overwrite: true });
        expect(result).toMatchObject({ via: 'file', saved: true });
        expect(chosen.contents).toEqual(['sb3-content']);
        expect(notify).not.toHaveBeenCalled();
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'C.sb3' });
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe(null);
    });

    test('C2 (#3657): Ctrl+S on an opened file asks for the permission and overwrites when allowed', async () => {
        const opened = makeHandle('A.sb3');
        opened.queryPermission = jest.fn(async () => 'prompt');
        opened.requestPermission = jest.fn(async () => 'granted');
        controller.connectSavedComputerFile(opened, 'A.sb3');
        const win = makeWin();
        const result = await save(win, { overwrite: true });
        expect(result).toMatchObject({ via: 'overwrite', saved: true });
        expect(opened.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
        expect(opened.contents).toEqual(['sb3-content']);
        expect(win.showSaveFilePicker).not.toHaveBeenCalled();
    });

    test('C2 (#3657): Ctrl+S on an opened file whose permission is refused asks where to save', async () => {
        const opened = makeHandle('A.sb3');
        opened.queryPermission = jest.fn(async () => 'prompt');
        opened.requestPermission = jest.fn(async () => 'denied');
        controller.connectSavedComputerFile(opened, 'A.sb3');
        const chosen = makeHandle('C.sb3');
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => chosen) });
        const result = await save(win, { overwrite: true });
        expect(result).toMatchObject({ via: 'file', saved: true });
        expect(opened.createWritable).not.toHaveBeenCalled();
        expect(chosen.contents).toEqual(['sb3-content']);
        expect(notify).not.toHaveBeenCalled();
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'C.sb3' });
    });

    test('C2 (#3657): when the person action has ended after the refused permission, it downloads this time', async () => {
        const opened = makeHandle('A.sb3');
        opened.queryPermission = jest.fn(async () => 'prompt');
        opened.requestPermission = jest.fn(async () => 'denied');
        controller.connectSavedComputerFile(opened, 'A.sb3');
        // 許可の画面に答えているあいだに、人の操作の続きが切れた
        const win = makeWin({ navigator: { userActivation: { isActive: false } } });
        const result = await save(win, { overwrite: true });
        expect(result).toEqual({ via: 'download', saved: true });
        expect(opened.createWritable).not.toHaveBeenCalled();
        expect(win.showSaveFilePicker).not.toHaveBeenCalled();
        expect(download).toHaveBeenCalledWith('Project.sb3', content);
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe(null);
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'A.sb3', problem: 'permission' });
    });

    describe('#3512: the connected file was changed elsewhere', () => {
        /**
         * 更新時刻を返す handle をつなぐ。
         * @param {object} [options] - missing でファイルが見つからない。
         * @returns {object} handle。
         */
        const connectTimed = (options = {}) => {
            const a = makeHandle('A.sb3');
            a.lastModified = 100;
            a.getFile = jest.fn(async () => {
                if (options.missing) throw domError('NotFoundError');
                return { lastModified: a.lastModified };
            });
            controller.connectSavedComputerFile(a, 'A.sb3');
            controller.lastModified = 100;
            vm.emit('PROJECT_CHANGED');
            return a;
        };

        test('B5: asks before overwriting, and overwrites when the person agrees', async () => {
            const a = connectTimed();
            a.lastModified = 150;
            // 問いはデザインシステムの確認のダイアログで、答えは Promise で返る（#3665）
            const ask = jest.fn(async () => true);
            const result = await save(makeWin(), { overwrite: true, ask });
            expect(ask).toHaveBeenCalledWith('overwriteConflict');
            expect(result).toMatchObject({ via: 'overwrite', saved: true });
            expect(a.contents).toEqual(['sb3-content']);
            expect(saveTargetOf(store).problem).toBeNull();
        });

        test('B5 (#3673): closes the "stopped" notice before asking, so it does not cover the dialog', async () => {
            const a = connectTimed();
            a.lastModified = 150;
            const order = [];
            const dismiss = jest.fn((kind) => order.push(`dismiss:${kind}`));
            const ask = jest.fn(async (kind) => {
                order.push(`ask:${kind}`);
                return false;
            });
            const result = await save(makeWin(), { overwrite: true, ask, dismiss });
            // 止めた知らせと、前に出た書けなかった知らせを閉じてから聞く（どれも見出しに重なる）
            expect(order).toEqual([
                'dismiss:conflict',
                'dismiss:missing',
                'dismiss:error',
                'dismiss:saveFailed',
                'ask:overwriteConflict',
            ]);
            // キャンセルでは書かず、知らせも出し直さない（「直ちに保存」の注意で分かる）
            expect(result).toMatchObject({ via: 'overwrite', saved: false, reason: 'conflict' });
            expect(a.contents).toEqual([]);
            expect(notify).not.toHaveBeenCalled();
        });

        test('B5: keeps the file and the changes when the person does not agree', async () => {
            const a = connectTimed();
            a.lastModified = 150;
            const result = await save(makeWin(), { overwrite: true, ask: async () => false });
            expect(result).toMatchObject({ via: 'overwrite', saved: false, reason: 'conflict' });
            expect(a.contents).toEqual([]);
            expect(saveTargetOf(store)).toMatchObject({ dirtyCount: 1, problem: 'conflict' });
        });

        test('B5 (#3665): asks through the dialog on the screen, not window.confirm', async () => {
            const a = connectTimed();
            a.lastModified = 150;
            window.confirm = jest.fn(() => true);
            const ask = jest.fn(async () => true);
            const unregister = setComputerFilePromptHost({ notify: jest.fn(), ask });
            try {
                const result = await save(makeWin(), { overwrite: true });
                expect(ask).toHaveBeenCalledWith('overwriteConflict');
                expect(window.confirm).not.toHaveBeenCalled();
                expect(result).toMatchObject({ via: 'overwrite', saved: true });
            } finally {
                unregister();
            }
        });

        test('B5 (#3665): without the dialog on the screen, does not overwrite', async () => {
            const a = connectTimed();
            a.lastModified = 150;
            window.confirm = jest.fn(() => true);
            const result = await save(makeWin(), { overwrite: true });
            expect(window.confirm).not.toHaveBeenCalled();
            expect(result).toMatchObject({ via: 'overwrite', saved: false, reason: 'conflict' });
            expect(a.contents).toEqual([]);
        });

        test('B6: a file that is gone asks where to save', async () => {
            const a = connectTimed({ missing: true });
            const chosen = makeHandle('C.sb3');
            const win = makeWin({ showSaveFilePicker: jest.fn(async () => chosen) });
            const result = await save(win, { overwrite: true });
            expect(result).toMatchObject({ via: 'file', saved: true });
            expect(a.createWritable).not.toHaveBeenCalled();
            expect(chosen.contents).toEqual(['sb3-content']);
            expect(saveTargetOf(store)).toMatchObject({ name: 'C.sb3', problem: null });
        });

        test('B6 (#3673): closes the "not found" notice before asking where to save', async () => {
            connectTimed({ missing: true });
            const order = [];
            const dismiss = jest.fn((kind) => order.push(`dismiss:${kind}`));
            const showSaveFilePicker = jest.fn(async () => {
                order.push('picker');
                throw domError('AbortError');
            });
            const result = await save(makeWin({ showSaveFilePicker }), { overwrite: true, dismiss });
            expect(order).toEqual(['dismiss:missing', 'picker']);
            expect(result).toMatchObject({ via: 'none', saved: false, reason: 'cancelled' });
        });

        test('#3673: closes the notice through the host on the screen', async () => {
            const a = connectTimed();
            a.lastModified = 150;
            const hostDismiss = jest.fn();
            const unregister = setComputerFilePromptHost({
                notify: jest.fn(),
                ask: jest.fn(async () => true),
                dismiss: hostDismiss,
            });
            try {
                await save(makeWin(), { overwrite: true });
                expect(hostDismiss).toHaveBeenCalledWith('conflict');
            } finally {
                unregister();
            }
        });
    });

    test('a second save while the picker is open does nothing and does not remember a blocked browser', async () => {
        // Chrome は選ぶ画面が開いているあいだの 2 つめを NotAllowedError で断る。書きこみの禁止と取りちがえない
        let choose;
        const handle = makeHandle('C.sb3');
        const win = makeWin({
            showSaveFilePicker: jest.fn(() => {
                if (choose) return Promise.reject(domError('NotAllowedError'));
                return new Promise((resolve) => {
                    choose = () => resolve(handle);
                });
            }),
        });
        const first = save(win);
        await new Promise((resolve) => setTimeout(resolve, 0));
        const second = await save(win);
        expect(second).toEqual({ via: 'none', saved: false, reason: 'busy' });
        choose();
        expect(await first).toMatchObject({ via: 'file', saved: true });
        expect(win.showSaveFilePicker).toHaveBeenCalledTimes(1);
        expect(notify).not.toHaveBeenCalled();
        expect(download).not.toHaveBeenCalled();
        expect(win.localStorage.getItem(WRITE_BLOCKED_KEY)).toBe(null);
    });

    test('does not connect the file when the project was replaced while choosing the content', async () => {
        const handle = makeHandle('C.sb3');
        const win = makeWin({ showSaveFilePicker: jest.fn(async () => handle) });
        const result = await save(win, {
            getContent: jest.fn(async () => {
                vm.runtime.emit('PROJECT_LOADED');
                return content;
            }),
        });
        expect(result.saved).toBe(false);
        expect(handle.contents).toEqual([]);
        expect(saveTargetOf(store).kind).toBe('none');
    });
});
