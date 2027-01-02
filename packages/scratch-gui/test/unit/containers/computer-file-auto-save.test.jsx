// つながったパソコンのファイルへの自動保存（#3512・F1・F2・B5・B8）。
import { act } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ComputerFileAutoSave from '../../../src/containers/computer-file-auto-save.jsx';
import ComputerFilePrompts from '../../../src/containers/computer-file-prompts.jsx';
import { AUTO_SAVE_DELAY_MS } from '../../../src/lib/computer-file-autosave';
import { setSaveStopped } from '../../../src/lib/lessons/answer-problems/lesson-save-stop';
import { holdSavingWhile } from '../../../src/lib/project-loader-utils';
import RubyToBlocksConverterHOC from '../../../src/lib/ruby-to-blocks-converter-hoc.jsx';
import { saveBeforeReplace } from '../../../src/lib/save-before-replace';
import { detachSaveTarget, getSaveTargetController } from '../../../src/lib/save-target';
import alertsReducer, { closeAlertsWithId } from '../../../src/reducers/alerts';
import googleDriveFileReducer from '../../../src/reducers/google-drive-file';
import projectChangedReducer from '../../../src/reducers/project-changed';
import { LoadingState } from '../../../src/reducers/project-state';
import saveTargetReducer from '../../../src/reducers/save-target';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/ruby-to-blocks-converter', () => ({
    NullRubyToBlocksConverter: { result: true, errors: [], apply: () => Promise.resolve() },
    targetCodeToBlocks: jest.fn(),
}));

jest.mock('../../../src/lib/module-sync', () => ({
    syncModules: jest.fn(async () => {}),
}));

const { targetCodeToBlocks } = require('../../../src/lib/ruby-to-blocks-converter');
const { syncModules } = require('../../../src/lib/module-sync');

const SET_RUBY = 'test/SET_RUBY';
const target = { id: 'sprite1', isStage: false };

const makeVm = () => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    vm.saveProjectSb3 = jest.fn(async () => 'sb3');
    vm.setEditingTarget = jest.fn();
    return vm;
};

const makeStore = (vm) =>
    createStore(
        combineReducers({
            scratchGui: combineReducers({
                alerts: alertsReducer,
                dnclMode: (state = { dnclMode: false, japaneseEditError: false }) => state,
                googleDriveFile: googleDriveFileReducer,
                projectChanged: projectChangedReducer,
                projectState: (state = { loadingState: LoadingState.SHOWING_WITHOUT_ID }) => state,
                rubyCode: (state = { target, code: '', modified: false }, action) =>
                    action.type === SET_RUBY ? { ...state, code: action.code, modified: true } : state,
                saveTarget: saveTargetReducer,
                settings: (state = { rubyVersion: '2' }) => state,
                targets: (state = { editingTarget: 'sprite1' }) => state,
                vm: (state = vm) => state,
            }),
        }),
    );

const shownAlertIds = (store) => store.getState().scratchGui.alerts.alertsList.map((a) => a.alertId);

const makeHandle = () => {
    const handle = {
        name: 'A.sb3',
        contents: [],
        lastModified: 100,
        getFile: jest.fn(async () => ({ lastModified: handle.lastModified })),
        queryPermission: jest.fn(async () => 'granted'),
        createWritable: jest.fn(async () => {
            let buffered = null;
            return {
                write: async (data) => {
                    buffered = data;
                },
                close: async () => {
                    handle.contents.push(buffered);
                    handle.lastModified += 1;
                },
                abort: async () => {},
            };
        }),
    };
    return handle;
};

describe('ComputerFileAutoSave', () => {
    let vm;
    let store;
    let controller;
    let handle;

    beforeEach(() => {
        jest.useFakeTimers();
        targetCodeToBlocks.mockReset();
        syncModules.mockClear();
        window.alert = jest.fn();
        vm = makeVm();
        store = makeStore(vm);
        renderWithIntl(
            <Provider store={store}>
                <ComputerFileAutoSave />
                <ComputerFilePrompts />
            </Provider>,
        );
        controller = getSaveTargetController(vm);
        handle = makeHandle();
        controller.connectSavedComputerFile(handle, 'A.sb3');
        controller.lastModified = 100;
    });

    afterEach(() => {
        detachSaveTarget(vm);
        jest.useRealTimers();
    });

    const waitDelay = () =>
        act(async () => {
            await jest.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS);
        });

    test('saves the blocks 30 seconds after a change', async () => {
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        await waitDelay();
        expect(handle.contents).toEqual(['sb3']);
        expect(store.getState().scratchGui.saveTarget.dirtyCount).toBe(0);
    });

    // 通し練習で時間を計っているあいだ（保存した作品を開くと、答えが分かる）
    test('while saving is stopped in a lesson: writes nothing and says nothing, then saves by itself', async () => {
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        setSaveStopped(true);
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        await waitDelay();
        expect(saveBeforeReplace(vm)).toBeNull();
        expect(handle.contents).toEqual([]);
        expect(shownAlertIds(store)).toEqual([]);
        expect(store.getState().scratchGui.saveTarget.dirtyCount).toBeGreaterThan(0);
        act(() => setSaveStopped(false));
        await waitDelay();
        expect(handle.contents).toEqual(['sb3']);
    });

    test('F1: an edit in the Ruby tab is converted to blocks before saving', async () => {
        const apply = jest.fn(async () => {});
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply });
        act(() => {
            store.dispatch({ type: SET_RUBY, code: 'move(10)' });
        });
        await waitDelay();
        expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
        expect(targetCodeToBlocks.mock.calls[0][2]).toBe('move(10)');
        expect(apply).toHaveBeenCalledTimes(1);
        expect(handle.contents).toEqual(['sb3']);
    });

    test('F1: modules edited in the Ruby tab are synced to the other sprites, as leaving the tab does', async () => {
        const apply = jest.fn(async () => {});
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply });
        act(() => {
            store.dispatch({ type: SET_RUBY, code: 'module M\nend' });
        });
        await waitDelay();
        expect(syncModules).toHaveBeenCalledTimes(1);
        expect(syncModules.mock.calls[0][0]).toBe(vm);
        expect(syncModules.mock.calls[0][1]).toBe(target);
        expect(syncModules.mock.calls[0][3]).toBe('2');
        expect(apply.mock.invocationCallOrder[0]).toBeLessThan(syncModules.mock.invocationCallOrder[0]);
        expect(handle.contents).toEqual(['sb3']);
    });

    test('F1: a change of the blocks only does not sync modules', async () => {
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        await waitDelay();
        expect(syncModules).not.toHaveBeenCalled();
        expect(handle.contents).toEqual(['sb3']);
    });

    test('F2: Ruby with an error skips the save quietly and keeps the changes', async () => {
        targetCodeToBlocks.mockResolvedValue({ result: false, errors: [{ row: 1 }], apply: jest.fn() });
        act(() => {
            store.dispatch({ type: SET_RUBY, code: 'move(' });
        });
        await waitDelay();
        expect(handle.createWritable).not.toHaveBeenCalled();
        expect(vm.setEditingTarget).not.toHaveBeenCalled();
        expect(window.alert).not.toHaveBeenCalled();
        expect(shownAlertIds(store)).toEqual([]);
        expect(store.getState().scratchGui.saveTarget).toMatchObject({ dirtyCount: 1, problem: null });
    });

    test('B5: a file changed in another tab is not overwritten; told once', async () => {
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        handle.lastModified = 500;
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        await waitDelay();
        expect(handle.contents).toEqual([]);
        // デザインシステムの注意のアラートで知らせる。ブラウザの alert は使わない（#3665）
        expect(window.alert).not.toHaveBeenCalled();
        expect(shownAlertIds(store)).toEqual(['computerFileAutoSaveConflict']);
        const [shown] = store.getState().scratchGui.alerts.alertsList;
        expect(shown).toMatchObject({ level: 'warn', closeButton: true });
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        await waitDelay();
        expect(shownAlertIds(store)).toEqual(['computerFileAutoSaveConflict']);
        expect(store.getState().scratchGui.saveTarget.problem).toBe('conflict');
    });

    test('#3665: a write that fails stops the automatic saving and tells with the warning alert', async () => {
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        handle.createWritable.mockImplementation(async () => {
            const error = new Error('disk full');
            error.name = 'QuotaExceededError';
            throw error;
        });
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        await waitDelay();
        expect(window.alert).not.toHaveBeenCalled();
        expect(shownAlertIds(store)).toEqual(['computerFileAutoSaveFailed']);
    });

    test('#5953: a write that goes on failing is told once; a save that fails after one went through is told again', async () => {
        targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        const open = handle.createWritable.getMockImplementation();
        const failing = async () => {
            throw new Error('NoModificationAllowedError');
        };
        const autoSave = async () => {
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            await waitDelay();
            const shown = shownAlertIds(store);
            act(() => {
                shown.forEach((id) => store.dispatch(closeAlertsWithId(id)));
            });
            return shown;
        };
        handle.createWritable.mockImplementation(failing);
        expect(await autoSave()).toEqual(['computerFileAutoSaveFailed']);
        expect(await autoSave()).toEqual([]);
        expect(await autoSave()).toEqual([]);
        // The user saves it, and the automatic saving starts again
        handle.createWritable.mockImplementation(open);
        await act(async () => {
            await controller.save({ getContent: () => vm.saveProjectSb3() });
        });
        handle.createWritable.mockImplementation(failing);
        expect(await autoSave()).toEqual(['computerFileAutoSaveFailed']);
        expect(await autoSave()).toEqual([]);
    });

    // #3664: 変換のあいだに作品が差しかわると書かずに終わる。apply しないので、変換のロックを外して
    // おかないと、あとの変換（タブを離れる・緑の旗・保存・提出）がページを読み込み直すまで待ち続ける。
    test('#3664: a save that ends stale without applying lets the next conversion go on', async () => {
        let otherTargetCodeToBlocks;
        const Probe = (props) => {
            otherTargetCodeToBlocks = props.targetCodeToBlocks;
            return null;
        };
        const WrappedProbe = RubyToBlocksConverterHOC(Probe);
        renderWithIntl(<WrappedProbe store={store} />);

        const staleApply = jest.fn(async () => {});
        const nextApply = jest.fn(async () => {});
        targetCodeToBlocks
            .mockImplementationOnce(async () => {
                // 自動保存の変換のあいだに、作品を開いた
                vm.runtime.emit('PROJECT_LOADED');
                return { result: true, errors: [], apply: staleApply };
            })
            .mockResolvedValueOnce({ result: true, errors: [], apply: nextApply });
        act(() => {
            store.dispatch({ type: SET_RUBY, code: 'move(10)' });
        });
        await waitDelay();
        expect(staleApply).not.toHaveBeenCalled();
        expect(handle.contents).toEqual([]);

        let converter = null;
        await act(async () => {
            otherTargetCodeToBlocks(null).then((c) => {
                converter = c;
            });
            await jest.advanceTimersByTimeAsync(1000);
        });
        expect(converter).not.toBeNull();
        expect(targetCodeToBlocks).toHaveBeenCalledTimes(2);
        await converter.apply();
        expect(nextApply).toHaveBeenCalledTimes(1);
    });

    // #5854: 作品 A のファイルに、読み込みの途中の空の作品を書かない
    describe('#5854: while another project is loading', () => {
        const hide = () =>
            act(async () => {
                Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
                document.dispatchEvent(new Event('visibilitychange'));
                await jest.advanceTimersByTimeAsync(0);
            });

        afterEach(() => {
            delete document.visibilityState;
        });

        beforeEach(() => {
            targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        });

        test('neither the timer nor hiding the tab writes the file', async () => {
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            let finish;
            const loading = holdSavingWhile(vm, () => new Promise((resolve) => (finish = resolve)));
            await waitDelay();
            await hide();
            expect(handle.contents).toEqual([]);
            vm.runtime.emit('PROJECT_LOADED');
            finish();
            await loading;
            await waitDelay();
            expect(handle.contents).toEqual([]);
        });

        test('a change left when the loading ends is saved 30 seconds later', async () => {
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            const loading = holdSavingWhile(vm, () => Promise.reject(new Error('cancelled')));
            await expect(loading).rejects.toThrow('cancelled');
            await waitDelay();
            expect(handle.contents).toEqual(['sb3']);
        });
    });

    describe('#5854: moving on to the next challenge', () => {
        beforeEach(() => {
            targetCodeToBlocks.mockResolvedValue({ result: true, errors: [], apply: jest.fn(async () => {}) });
        });

        const moveOn = () =>
            act(async () => {
                await saveBeforeReplace(vm);
                vm.saveProjectSb3.mockImplementation(async () => 'next');
                vm.runtime.emit('PROJECT_LOADED');
                await jest.advanceTimersByTimeAsync(0);
            });

        test('nothing to save: does not make the caller wait', () => {
            expect(saveBeforeReplace(vm)).toBeNull();
        });

        test('writes the project before the move to its file, not the next one', async () => {
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            await moveOn();
            await waitDelay();
            expect(handle.contents).toEqual(['sb3']);
            expect(shownAlertIds(store)).toEqual([]);
        });

        test('is written after the save already running', async () => {
            const gate = {};
            gate.promise = new Promise((resolve) => (gate.open = resolve));
            const create = handle.createWritable.getMockImplementation();
            handle.createWritable.mockImplementationOnce(async () => {
                await gate.promise;
                return create();
            });
            vm.saveProjectSb3.mockImplementationOnce(async () => 'old');
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            await waitDelay();
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            const saving = saveBeforeReplace(vm);
            await act(async () => {
                await saving;
                gate.open();
                await jest.advanceTimersByTimeAsync(0);
            });
            expect(handle.contents).toEqual(['old', 'sb3']);
        });

        test('tells when the project data cannot be made', async () => {
            vm.saveProjectSb3.mockImplementationOnce(() => {
                throw new Error('cannot serialize');
            });
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            await moveOn();
            expect(handle.contents).toEqual([]);
            expect(shownAlertIds(store)).toEqual(['computerFileSaveFailed']);
        });

        test('tells when it could not be written, and the notice stays after the move', async () => {
            // 自動保存が止まっていた（ほかで変わった）ファイル
            handle.lastModified = 500;
            act(() => {
                vm.emit('PROJECT_CHANGED');
            });
            await waitDelay();
            expect(shownAlertIds(store)).toEqual(['computerFileAutoSaveConflict']);
            await moveOn();
            await waitDelay();
            expect(handle.contents).toEqual([]);
            expect(shownAlertIds(store)).toEqual(['computerFileSaveFailed']);
        });
    });
});
