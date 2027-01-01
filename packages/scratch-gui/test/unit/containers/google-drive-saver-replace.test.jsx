// === Smalruby: This file is Smalruby-specific (Google Drive saver HOC tests) ===
// Google ドライブのファイルに、画面の作品と違う中身を書かない・自動保存を止めたままにしない（#5854）。
// updateFile に渡した中身（作品の名前）を見る。
import { act } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { combineReducers, createStore } from 'redux';
import GoogleDriveSaverHOC from '../../../src/containers/google-drive-saver-hoc.jsx';
import { loadProjectWithChecks } from '../../../src/lib/project-loader-utils.js';
import { saveBeforeReplace } from '../../../src/lib/save-before-replace.js';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target.js';
import alertsReducer from '../../../src/reducers/alerts.js';
import googleDriveFileReducer, {
    clearGoogleDriveFile,
    setGoogleDriveFile,
} from '../../../src/reducers/google-drive-file.js';
import projectChangedReducer, { setProjectChanged } from '../../../src/reducers/project-changed.js';
import saveTargetReducer from '../../../src/reducers/save-target.js';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/google-drive-api', () => ({
    __esModule: true,
    default: {
        constructor: { isConfigured: () => true },
        uploadFile: jest.fn(),
        updateFile: jest.fn(),
        requestAccessToken: jest.fn(),
    },
}));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (Component) => Component);

const googleDriveAPI = require('../../../src/lib/google-drive-api').default;

const AUTO_SAVE_MS = 30 * 1000;

const deferred = () => {
    const d = {};
    d.promise = new Promise((resolve, reject) => {
        d.resolve = resolve;
        d.reject = reject;
    });
    d.promise.catch(() => {}); // 直す前の形では、だれも受けないことがある
    return d;
};
const httpError = (status) => Object.assign(new Error(`status ${status}`), { status });

describe('GoogleDriveSaverHOC: never writes another project (#5854)', () => {
    let vm;
    let store;
    let props;
    let convert;

    const settle = () =>
        act(async () => {
            for (let i = 0; i < 30; i++) await Promise.resolve();
        });
    const wait = async (ms) => {
        await act(async () => {
            jest.advanceTimersByTime(ms);
        });
        await settle();
    };
    const edit = async () => {
        act(() => {
            vm.emit('PROJECT_CHANGED');
            store.dispatch(setProjectChanged());
        });
        await settle();
    };
    const writes = () => googleDriveAPI.updateFile.mock.calls.map(([id, , content]) => `${id}<-${content}`);
    const alertIds = () => store.getState().scratchGui.alerts.alertsList.map((a) => a.alertId);
    const projectChanged = () => store.getState().scratchGui.projectChanged;
    // 画面の作品が替わる（VM が空になる → 読み込み終わり）
    const replaceWith = (name) => {
        vm.project = name;
        vm.runtime.emit('PROJECT_LOADED');
    };

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(console, 'error').mockImplementation(() => {});
        googleDriveAPI.updateFile.mockReset().mockResolvedValue({});
        googleDriveAPI.uploadFile.mockReset().mockResolvedValue({ id: 'copy-id' });
        googleDriveAPI.requestAccessToken.mockReset().mockResolvedValue('token');
        vm = new EventEmitter();
        vm.runtime = new EventEmitter();
        vm.project = 'A';
        vm.toJSON = () => vm.project;
        vm.hasMeshV1Project = () => Promise.resolve(false);
        vm.saveProjectSb3 = jest.fn(() => Promise.resolve(vm.project));
        store = createStore(
            combineReducers({
                scratchGui: combineReducers({
                    alerts: alertsReducer,
                    googleDriveFile: googleDriveFileReducer,
                    projectChanged: projectChangedReducer,
                    projectState: (s = { loadingState: 'SHOWING_WITHOUT_ID' }) => s,
                    projectTitle: (s = 'a') => s,
                    saveTarget: saveTargetReducer,
                    vm: (s = vm) => s,
                }),
                locales: (s = { locale: 'en' }) => s,
            }),
        );
        store.dispatch(setGoogleDriveFile('file-a', 'a.sb3', null));
        attachSaveTarget(vm, store);
        convert = jest.fn(async () => ({ result: true, apply: jest.fn(async () => {}), release: jest.fn() }));
        const Saver = GoogleDriveSaverHOC((p) => {
            props = p;
            return <div />;
        });
        renderWithIntl(<Saver store={store} targetCodeToBlocks={convert} />);
    });

    afterEach(() => {
        detachSaveTarget(vm);
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    describe('while another project is loading', () => {
        let loading;
        const startLoading = async () => {
            loading = deferred();
            vm.loadProject = jest.fn(() => {
                vm.project = '(empty)';
                return loading.promise;
            });
            loadProjectWithChecks(vm, jest.fn(), 'B').catch(() => {});
            await settle();
        };

        test('the auto-save timer writes nothing to the file', async () => {
            await edit();
            await startLoading();
            await wait(AUTO_SAVE_MS);
            expect(writes()).toEqual([]);
            replaceWith('B');
            loading.resolve();
            await settle();
            await wait(AUTO_SAVE_MS * 2);
            expect(writes()).toEqual([]);
        });

        test('"Save now" writes nothing to the file', async () => {
            await edit();
            await startLoading();
            await act(async () => {
                await props.onSaveDirectlyToGoogleDrive(true);
            });
            expect(writes()).toEqual([]);
        });

        test('a failed load gives the project back, and its changes are saved to its file', async () => {
            await edit();
            await startLoading();
            await wait(AUTO_SAVE_MS);
            expect(writes()).toEqual([]);
            vm.loadProject.mockImplementationOnce(async (json) => replaceWith(json));
            loading.reject(new Error('broken'));
            await settle();
            expect(vm.project).toBe('A');
            await wait(AUTO_SAVE_MS);
            expect(writes()).toEqual(['file-a<-A']);
            expect(projectChanged()).toBe(false);
        });

        test('a load that fails before it starts does not stop saving', async () => {
            vm.hasMeshV1Project = () => Promise.reject(new Error('cannot read'));
            vm.loadProject = jest.fn();
            await expect(loadProjectWithChecks(vm, jest.fn(), 'B')).rejects.toBeTruthy();
            await edit();
            await wait(AUTO_SAVE_MS);
            expect(writes()).toEqual(['file-a<-A']);
        });
    });

    describe('the project was replaced during a save', () => {
        test('nothing is written after signing in again', async () => {
            const signIn = deferred();
            googleDriveAPI.updateFile.mockRejectedValueOnce(httpError(401));
            googleDriveAPI.requestAccessToken.mockReturnValueOnce(signIn.promise);
            await edit();
            act(() => {
                props.onSaveDirectlyToGoogleDrive(true);
            });
            await settle();
            expect(writes()).toEqual(['file-a<-A']);
            act(() => replaceWith('lesson'));
            signIn.resolve('token');
            await settle();
            expect(writes()).toEqual(['file-a<-A']);
            expect(props.googleDriveSaveDirectStatus).toBe('idle');
        });

        test('the same project is saved after signing in again', async () => {
            googleDriveAPI.updateFile.mockRejectedValueOnce(httpError(401));
            await edit();
            await act(async () => {
                await props.onSaveDirectlyToGoogleDrive(true);
            });
            expect(writes()).toEqual(['file-a<-A', 'file-a<-A']);
        });

        test('a conversion that ends later is released, not applied', async () => {
            const converting = deferred();
            const converter = { result: true, apply: jest.fn(async () => {}), release: jest.fn() };
            convert.mockReturnValueOnce(converting.promise);
            await edit();
            act(() => {
                props.onSaveDirectlyToGoogleDrive(true);
            });
            act(() => replaceWith('B'));
            converting.resolve(converter);
            await settle();
            expect(converter.apply).not.toHaveBeenCalled();
            expect(converter.release).toHaveBeenCalled();
            expect(writes()).toEqual([]);
        });
    });

    describe('after a save that did not go through', () => {
        test.each([401, 500])('the next change starts the auto-save again after a %i', async (status) => {
            googleDriveAPI.updateFile.mockRejectedValueOnce(httpError(status));
            await edit();
            await wait(AUTO_SAVE_MS);
            expect(writes()).toHaveLength(1);
            // 変更が無ければ、くり返し送らない
            await wait(AUTO_SAVE_MS * 3);
            expect(writes()).toHaveLength(1);
            await edit();
            await wait(AUTO_SAVE_MS - 1);
            expect(writes()).toHaveLength(1);
            await wait(1);
            expect(writes()).toHaveLength(2);
            expect(projectChanged()).toBe(false);
            expect(googleDriveAPI.requestAccessToken).not.toHaveBeenCalled();
        });

        test('a change made while the failing save runs is saved later', async () => {
            const upload = deferred();
            googleDriveAPI.updateFile.mockReturnValueOnce(upload.promise);
            await edit();
            await wait(AUTO_SAVE_MS);
            await edit();
            upload.reject(httpError(500));
            await settle();
            await wait(AUTO_SAVE_MS);
            expect(writes()).toHaveLength(2);
        });

        test('lines that cannot be read: told once, then tried again quietly', async () => {
            convert.mockResolvedValue({ result: false });
            await edit();
            await wait(AUTO_SAVE_MS);
            expect(convert).toHaveBeenCalledTimes(1);
            expect(convert.mock.calls[0][1]).toEqual({ silent: true });
            expect(alertIds()).toEqual(['convertRubyToBlocksError']);
            await edit();
            await wait(AUTO_SAVE_MS);
            expect(convert).toHaveBeenCalledTimes(2);
            expect(convert.mock.calls[1][1]).toEqual({ silent: true });
            // The one told before went away by itself, and it is not told again
            expect(alertIds()).toEqual([]);
            expect(writes()).toEqual([]);
            convert.mockResolvedValue({ result: true, apply: async () => {} });
            await edit();
            await wait(AUTO_SAVE_MS);
            expect(writes()).toEqual(['file-a<-A']);
        });

        test('many changes in 30 seconds are written once', async () => {
            await edit();
            await wait(10 * 1000);
            await edit();
            await wait(10 * 1000);
            await edit();
            await wait(10 * 1000);
            expect(writes()).toHaveLength(1);
            await wait(AUTO_SAVE_MS * 2);
            expect(writes()).toHaveLength(1);
        });
    });

    describe('moving on to the next challenge', () => {
        // レッスンの始め方と同じ: 中身を取ったら、つながりを外して次の作品にする
        const moveOn = async () => {
            let moved = false;
            const saving = saveBeforeReplace(vm);
            if (!saving) return false;
            saving.then(() => {
                moved = true;
                store.dispatch(clearGoogleDriveFile());
                replaceWith('next');
            });
            await settle();
            return moved;
        };

        test('nothing to save: does not make the caller wait', () => {
            expect(saveBeforeReplace(vm)).toBeNull();
        });

        test('saves the changes to the file without waiting for the upload', async () => {
            const upload = deferred();
            googleDriveAPI.updateFile.mockReturnValueOnce(upload.promise);
            await edit();
            expect(await moveOn()).toBe(true);
            expect(writes()).toEqual(['file-a<-A']);
            upload.resolve({});
            await settle();
            await wait(AUTO_SAVE_MS * 2);
            expect(writes()).toEqual(['file-a<-A']);
            expect(alertIds()).toEqual([]);
        });

        test('tells with the alert of a failed save', async () => {
            googleDriveAPI.updateFile.mockRejectedValueOnce(httpError(401));
            await edit();
            await moveOn();
            expect(alertIds()).toEqual(['googleDriveSaveFailed']);
            expect(googleDriveAPI.requestAccessToken).not.toHaveBeenCalled();
        });

        test('tells when the project data cannot be made', async () => {
            vm.saveProjectSb3.mockImplementation(() => {
                throw new Error('cannot serialize');
            });
            await edit();
            expect(await moveOn()).toBe(true);
            expect(writes()).toEqual([]);
            expect(alertIds()).toEqual(['googleDriveSaveFailed']);
        });

        test('is sent after the save already on its way, so that the newest is left', async () => {
            const upload = deferred();
            googleDriveAPI.updateFile.mockReturnValueOnce(upload.promise);
            await edit();
            await wait(AUTO_SAVE_MS);
            vm.project = 'A2';
            await edit();
            expect(await moveOn()).toBe(true);
            expect(writes()).toEqual(['file-a<-A']);
            upload.resolve({});
            await settle();
            expect(writes()).toEqual(['file-a<-A', 'file-a<-A2']);
        });

        test('changes made while a copy is uploaded go to the copy', async () => {
            const upload = deferred();
            googleDriveAPI.uploadFile.mockReturnValueOnce(upload.promise);
            await edit();
            act(() => {
                props.onSaveToGoogleDrive('copy.sb3', null);
            });
            await settle();
            vm.project = 'A2';
            await edit();
            expect(await moveOn()).toBe(true);
            upload.resolve({ id: 'copy-id' });
            await settle();
            expect(writes()).toEqual(['copy-id<-A2']);
            expect(store.getState().scratchGui.googleDriveFile.isGoogleDriveFile).toBe(false);
        });

        test('lines that cannot be read: saves the blocks and tells', async () => {
            convert.mockResolvedValue({ result: false });
            await edit();
            expect(await moveOn()).toBe(true);
            expect(writes()).toEqual(['file-a<-A']);
            expect(alertIds()).toEqual(['convertRubyToBlocksError']);
        });

        test('a conversion that never ends does not keep the student waiting', async () => {
            convert.mockReturnValue(new Promise(() => {}));
            await edit();
            const moved = jest.fn();
            saveBeforeReplace(vm).then(moved);
            await wait(5000);
            expect(moved).toHaveBeenCalled();
            expect(writes()).toEqual([]);
        });
    });
});
