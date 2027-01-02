// === Smalruby: This file is Smalruby-specific (Google Drive saver HOC tests) ===
// Google ドライブのファイルに、画面の作品と違う中身を書かない・自動保存を止めたままにしない（#5854）。
// updateFile に渡した中身（作品の名前）を見る。
import { act } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { combineReducers, createStore } from 'redux';
import GoogleDriveSaverHOC from '../../../src/containers/google-drive-saver-hoc.jsx';
import { createGoogleAuthError } from '../../../src/lib/google-auth-error';
import { setSaveStopped } from '../../../src/lib/lessons/answer-problems/lesson-save-stop';
import { loadProjectWithChecks } from '../../../src/lib/project-loader-utils.js';
import { saveBeforeReplace } from '../../../src/lib/save-before-replace.js';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target.js';
import alertsReducer, { closeAlertsWithId } from '../../../src/reducers/alerts.js';
import googleDriveFileReducer, {
    clearGoogleDriveFile,
    setGoogleDriveFile,
} from '../../../src/reducers/google-drive-file.js';
import projectChangedReducer, { setProjectChanged } from '../../../src/reducers/project-changed.js';
import saveTargetReducer from '../../../src/reducers/save-target.js';
import textbookLayoutReducer, { setMobileGui } from '../../../src/reducers/textbook-layout.js';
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
    let remount;
    let showMobileScreen;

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
                    textbookLayout: textbookLayoutReducer,
                    vm: (s = vm) => s,
                }),
                locales: (s = { locale: 'en' }) => s,
            }),
        );
        store.dispatch(setGoogleDriveFile('file-a', 'a.sb3', null));
        attachSaveTarget(vm, store);
        convert = jest.fn(async () => ({ result: true, apply: jest.fn(async () => {}), release: jest.fn() }));
        const Inner = (p) => {
            props = p;
            return <div />;
        };
        let Saver = GoogleDriveSaverHOC(Inner);
        let screen = renderWithIntl(<Saver store={store} targetCodeToBlocks={convert} />);
        remount = () => {
            screen.unmount();
            screen = renderWithIntl(<Saver store={store} targetCodeToBlocks={convert} />);
        };
        // スマホの画面に切りかわる（GUI が作り直され、ドロワーの方が自動保存を受け持つ）
        showMobileScreen = () => {
            act(() => {
                store.dispatch(setMobileGui(true));
            });
            Saver = GoogleDriveSaverHOC(Inner, { forMobileGui: true });
            remount();
        };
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

    // 同じエラーのお知らせは、直るまで 1 回だけ（#5953）
    describe('the alert of a failing auto-save', () => {
        const SAVE_FAILED = 'googleDriveSaveFailed';
        const failWith = (status) => googleDriveAPI.updateFile.mockRejectedValue(httpError(status));
        const closeAlert = () => act(() => store.dispatch(closeAlertsWithId(SAVE_FAILED)));
        // 変えて 30 秒待ち、そのときに出たお知らせを返して、閉じておく
        const autoSave = async () => {
            await edit();
            await wait(AUTO_SAVE_MS);
            const shown = alertIds();
            closeAlert();
            return shown;
        };
        const saveByUser = async () => {
            await act(async () => {
                await props.onSaveDirectlyToGoogleDrive(true);
            });
            const shown = alertIds();
            closeAlert();
            return shown;
        };

        test('is shown once while the saves go on failing, and the saves are still tried', async () => {
            failWith(500);
            expect(await autoSave()).toEqual([SAVE_FAILED]);
            expect(await autoSave()).toEqual([]);
            expect(await autoSave()).toEqual([]);
            expect(writes()).toHaveLength(3);
        });

        test('is shown once more when a save fails after one went through', async () => {
            failWith(500);
            await autoSave();
            googleDriveAPI.updateFile.mockResolvedValue({});
            expect(await autoSave()).toEqual([]);
            expect(projectChanged()).toBe(false);
            failWith(500);
            expect(await autoSave()).toEqual([SAVE_FAILED]);
            expect(await autoSave()).toEqual([]);
        });

        test('a sign-in that ran out after it is still told by the status', async () => {
            failWith(500);
            await autoSave();
            failWith(401);
            await autoSave();
            expect(props.googleDriveSaveDirectStatus).toBe('auth_error');
        });

        test('is shown for another project, even when it is the same file', async () => {
            failWith(500);
            await autoSave();
            act(() => {
                replaceWith('B');
                store.dispatch(setGoogleDriveFile('file-a', 'a.sb3', null));
            });
            await wait(2000); // 読み込みの直後の変化は、変更として数えない
            expect(await autoSave()).toEqual([SAVE_FAILED]);
            expect(await autoSave()).toEqual([]);
        });

        test('is shown for another file', async () => {
            failWith(500);
            await autoSave();
            act(() => {
                store.dispatch(setGoogleDriveFile('file-b', 'b.sb3', null));
            });
            expect(await autoSave()).toEqual([SAVE_FAILED]);
        });

        test('is shown every time the user presses the save, and the auto-save does not repeat it', async () => {
            failWith(500);
            await edit();
            expect(await saveByUser()).toEqual([SAVE_FAILED]);
            expect(await saveByUser()).toEqual([SAVE_FAILED]);
            expect(await autoSave()).toEqual([]);
            expect(await saveByUser()).toEqual([SAVE_FAILED]);
        });

        test('is shown after a copy that failed: the copy is another file', async () => {
            failWith(500);
            googleDriveAPI.uploadFile.mockRejectedValue(httpError(500));
            await act(async () => {
                await props.onSaveToGoogleDrive('copy.sb3', null);
            });
            expect(alertIds()).toEqual([SAVE_FAILED]);
            closeAlert();
            expect(await autoSave()).toEqual([SAVE_FAILED]);
        });

        test('is shown once more after the save before a move went through and the project stayed', async () => {
            failWith(500);
            await autoSave();
            googleDriveAPI.updateFile.mockResolvedValue({});
            await edit();
            await act(async () => {
                await saveBeforeReplace(vm);
            });
            await settle();
            failWith(500);
            expect(await autoSave()).toEqual([SAVE_FAILED]);
        });

        test('is shown once more after the late save of the project before closed it', async () => {
            const sending = deferred();
            googleDriveAPI.updateFile.mockReturnValueOnce(sending.promise);
            await edit();
            await act(async () => {
                await saveBeforeReplace(vm);
            });
            act(() => {
                replaceWith('B');
                store.dispatch(setGoogleDriveFile('file-b', 'b.sb3', null));
            });
            await wait(2000); // 読み込みの直後の変化は、変更として数えない
            failWith(500);
            await edit();
            await wait(AUTO_SAVE_MS);
            expect(alertIds()).toEqual([SAVE_FAILED]);
            sending.resolve({});
            await settle();
            expect(alertIds()).toEqual([]);
            expect(await autoSave()).toEqual([SAVE_FAILED]);
            expect(await autoSave()).toEqual([]);
        });

        test('is not shown again after the screen is made again (mobile <-> desktop)', async () => {
            failWith(500);
            await autoSave();
            remount();
            expect(await autoSave()).toEqual([]);
            expect(writes()).toHaveLength(2);
        });
    });

    // スマホの画面には「再認証して保存」のボタンが無いので、お知らせで伝える（#5967）
    describe('the alert of a sign-in that ran out', () => {
        const SAVE_FAILED = 'googleDriveSaveFailed';
        const SIGN_IN_EXPIRED = 'googleDriveSignInExpired';
        const failWith = (error) => googleDriveAPI.updateFile.mockRejectedValue(error);
        const closeAlerts = () =>
            act(() => [SAVE_FAILED, SIGN_IN_EXPIRED].forEach((id) => store.dispatch(closeAlertsWithId(id))));
        const autoSave = async () => {
            await edit();
            await wait(AUTO_SAVE_MS);
            return alertIds();
        };

        test('is shown once on the mobile screen, without asking to sign in', async () => {
            showMobileScreen();
            failWith(httpError(401));
            expect(await autoSave()).toEqual([SIGN_IN_EXPIRED]);
            closeAlerts();
            expect(await autoSave()).toEqual([]);
            expect(writes()).toHaveLength(2);
            expect(props.googleDriveSaveDirectStatus).toBe('auth_error');
            expect(googleDriveAPI.requestAccessToken).not.toHaveBeenCalled();
        });

        test('is shown when the sign-in itself failed in the auto-save', async () => {
            showMobileScreen();
            failWith(createGoogleAuthError('popup_failed_to_open', 'x'));
            expect(await autoSave()).toEqual([SIGN_IN_EXPIRED]);
        });

        test('takes the place of the alert of a network failure told before it', async () => {
            showMobileScreen();
            failWith(httpError(500));
            expect(await autoSave()).toEqual([SAVE_FAILED]);
            failWith(httpError(401));
            expect(await autoSave()).toEqual([SIGN_IN_EXPIRED]);
        });

        test('closes when the user saves and signs in again, and the next one is told again', async () => {
            showMobileScreen();
            failWith(httpError(401));
            await autoSave();
            googleDriveAPI.updateFile.mockReset().mockRejectedValueOnce(httpError(401)).mockResolvedValue({});
            await act(async () => {
                await props.onSaveDirectlyToGoogleDrive(true);
            });
            expect(googleDriveAPI.requestAccessToken).toHaveBeenCalledTimes(1);
            expect(writes()).toEqual(['file-a<-A', 'file-a<-A']);
            expect(projectChanged()).toBe(false);
            expect(alertIds()).toEqual([]);
            failWith(httpError(401));
            expect(await autoSave()).toEqual([SIGN_IN_EXPIRED]);
        });

        test('is not shown on the desktop screen, and is shown after changing to the mobile screen', async () => {
            failWith(httpError(401));
            expect(await autoSave()).toEqual([]);
            expect(props.googleDriveSaveDirectStatus).toBe('auth_error');
            showMobileScreen();
            expect(await autoSave()).toEqual([SIGN_IN_EXPIRED]);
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

    // 通し練習で時間を計っているあいだ（保存した作品を開くと、答えが分かる）
    describe('while saving is stopped in a lesson', () => {
        beforeEach(() => setSaveStopped(true));
        afterEach(() => setSaveStopped(false));

        test('the auto-save writes nothing and says nothing, then saves by itself', async () => {
            await edit();
            expect(saveBeforeReplace(vm)).toBeNull();
            await wait(AUTO_SAVE_MS);
            expect(writes()).toEqual([]);
            expect(alertIds()).toEqual([]);
            expect(projectChanged()).toBe(true);
            setSaveStopped(false);
            await wait(AUTO_SAVE_MS);
            expect(writes()).toEqual(['file-a<-A']);
        });

        test.each([
            ['onSaveDirectlyToGoogleDrive', []],
            ['onStartSavingToGoogleDrive', []],
            ['onSaveToGoogleDrive', ['b.sb3', null]],
        ])('%s by the user writes nothing and tells why', async (name, args) => {
            act(() => {
                props[name](...args);
            });
            await settle();
            expect(writes()).toEqual([]);
            expect(googleDriveAPI.uploadFile).not.toHaveBeenCalled();
            expect(props.googleDriveSaveDialogVisible).toBe(false);
            expect(alertIds()).toEqual(['lessonSaveStopped']);
        });
    });
});
