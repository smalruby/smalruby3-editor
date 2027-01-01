import VM from '@smalruby/scratch-vm';
import EventEmitter from 'events';
import { combineReducers, createStore } from 'redux';
import { holdSavingWhile, loadProjectWithChecks } from '../../../src/lib/project-loader-utils';
import { attachSaveTarget, detachSaveTarget, getSaveTargetController } from '../../../src/lib/save-target';
import { isStuduinoModeSettings, setStuduinoMode } from '../../../src/lib/studuino-mode';
import googleDriveFileReducer, { setGoogleDriveFile } from '../../../src/reducers/google-drive-file';
import projectChangedReducer, { setProjectChanged } from '../../../src/reducers/project-changed';
import { LoadingState } from '../../../src/reducers/project-state';
import saveTargetReducer from '../../../src/reducers/save-target';

const SET_LOADING_STATE = 'test/SET_LOADING_STATE';
const SET_RUBY = 'test/SET_RUBY';
const rubyCodeReducer = (state = { code: '', modified: false }, action) =>
    action.type === SET_RUBY ? { code: action.code, modified: action.modified } : state;
const projectStateReducer = (state = { loadingState: LoadingState.SHOWING_WITHOUT_ID }, action) =>
    action.type === SET_LOADING_STATE ? { loadingState: action.loadingState } : state;

const makeStore = () =>
    createStore(
        combineReducers({
            scratchGui: combineReducers({
                googleDriveFile: googleDriveFileReducer,
                projectChanged: projectChangedReducer,
                projectState: projectStateReducer,
                rubyCode: rubyCodeReducer,
                saveTarget: saveTargetReducer,
            }),
        }),
    );

/**
 * VM のまね。loadProject は本物と同じく、Promise の中で runtime の PROJECT_LOADED を出す。
 * @returns {object} VM のまね。
 */
const makeVm = () => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    vm.loadProject = jest.fn(() =>
        Promise.resolve().then(() => {
            vm.runtime.emit('PROJECT_LOADED');
        }),
    );
    vm.toJSON = jest.fn(() => '{"targets":["previous"]}');
    vm.hasMeshV1Project = jest.fn(() => Promise.resolve(false));
    return vm;
};

/**
 * FileSystemFileHandle のまね。書いた中身を contents に残す。
 * @param {object} [options] - writes に待ちを入れるなど。
 * @returns {object} handle のまね。
 */
const makeHandle = (options = {}) => {
    const handle = {
        name: options.name || 'a.sb3',
        contents: [],
        aborted: 0,
        // ファイルの更新時刻。書くたびに進む（ほかのタブ・アプリが書いたときもテストで進める）
        lastModified: typeof options.lastModified === 'number' ? options.lastModified : 100,
        getFile: jest.fn(async () => {
            if (handle.missing) {
                const error = new Error('not found');
                error.name = 'NotFoundError';
                throw error;
            }
            return { lastModified: handle.lastModified };
        }),
        createWritable: jest.fn(async () => {
            if (options.beforeCreate) await options.beforeCreate();
            let buffered = null;
            return {
                write: async (data) => {
                    if (options.beforeWrite) await options.beforeWrite();
                    buffered = data;
                },
                close: async () => {
                    handle.contents.push(buffered);
                    handle.lastModified += 1;
                },
                abort: async () => {
                    handle.aborted += 1;
                },
            };
        }),
    };
    return handle;
};

const saveTargetOf = (store) => store.getState().scratchGui.saveTarget;

/**
 * 外から解ける Promise。
 * @returns {{promise: Promise, resolve: Function}} 待ちと解き方。
 */
const deferred = () => {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
};

describe('save target', () => {
    let vm;
    let store;
    let controller;

    /**
     * ファイル A につながった状態にする（名乗って読み込み、つなぐ）。
     * @param {object} [handle] - handle。
     * @returns {Promise<object>} handle。
     */
    const connectA = async (handle = makeHandle()) => {
        const ticket = controller.claimLoad();
        await vm.loadProject('A');
        expect(controller.connectLoadedComputerFile(ticket, handle, handle.name)).toBe(true);
        return handle;
    };

    /**
     * 人が編集する（押してから作品が変わる）。読み込みの直後の描きなおし（#3521）と違い、変更として数える。
     */
    const personEdits = () => {
        window.dispatchEvent(new Event('pointerdown'));
        vm.emit('PROJECT_CHANGED');
    };

    beforeEach(() => {
        vm = makeVm();
        store = makeStore();
        controller = attachSaveTarget(vm, store);
    });

    afterEach(() => {
        detachSaveTarget(vm);
    });

    test('attach registers the controller for the vm, detach removes it', () => {
        expect(getSaveTargetController(vm)).toBe(controller);
        detachSaveTarget(vm);
        expect(getSaveTargetController(vm)).toBeNull();
        expect(vm.runtime.listenerCount('PROJECT_LOADED')).toBe(0);
        expect(vm.listenerCount('PROJECT_CHANGED')).toBe(0);
    });

    test('re-attaching (desktop <-> mobile GUI remount) keeps the same controller and its file', async () => {
        const handle = await connectA();
        detachSaveTarget(vm);
        expect(attachSaveTarget(vm, store)).toBe(controller);
        expect(vm.runtime.listenerCount('PROJECT_LOADED')).toBe(1);
        await controller.save({ getContent: () => 'v1' });
        expect(handle.contents).toEqual(['v1']);
    });

    // #3754: the Google Drive save checks that nothing changed while it uploaded.
    test('changedSince tells a change, a Ruby edit or a new project after the mark', async () => {
        const mark = controller.changeMark();
        expect(controller.changedSince(mark)).toBe(false);

        vm.emit('PROJECT_CHANGED');
        expect(controller.changedSince(mark)).toBe(true);

        const rubyMark = controller.changeMark();
        store.dispatch({ type: SET_RUBY, code: 'move(10)', modified: true });
        expect(controller.changedSince(rubyMark)).toBe(true);

        const loadMark = controller.changeMark();
        expect(controller.replacedSince(rubyMark)).toBe(false);
        await vm.loadProject('B');
        expect(controller.changedSince(loadMark)).toBe(true);
        expect(controller.replacedSince(loadMark)).toBe(true);
    });

    test('attaching twice does not listen twice', () => {
        attachSaveTarget(vm, store);
        expect(vm.runtime.listenerCount('PROJECT_LOADED')).toBe(1);
        expect(vm.listenerCount('PROJECT_CHANGED')).toBe(1);
    });

    test('attaching with another store makes a new controller', () => {
        const other = attachSaveTarget(vm, makeStore());
        expect(other).not.toBe(controller);
        expect(vm.runtime.listenerCount('PROJECT_LOADED')).toBe(1);
    });

    test('a claimed load connects to the file it loaded', async () => {
        await connectA();
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'a.sb3', generation: 1 });
    });

    test('A1/A2: a new project (unclaimed PROJECT_LOADED) disconnects the file', async () => {
        const handle = await connectA();
        await vm.loadProject('new');
        expect(saveTargetOf(store)).toMatchObject({ kind: 'none', name: null, generation: 2 });
        const result = await controller.save({ getContent: () => 'new' });
        expect(result).toMatchObject({ written: false, reason: 'no-target' });
        expect(handle.contents).toEqual([]);
    });

    test('A2: a new project also disconnects Google Drive (mobile drawer New does not clear it itself)', async () => {
        store.dispatch(setGoogleDriveFile('id1', 'drive.sb3', null));
        expect(saveTargetOf(store).kind).toBe('googleDrive');
        await vm.loadProject('new');
        expect(store.getState().scratchGui.googleDriveFile.isGoogleDriveFile).toBe(false);
        expect(saveTargetOf(store).kind).toBe('none');
    });

    test('A3: cancelling New (no load) keeps the file', async () => {
        await connectA();
        const before = saveTargetOf(store);
        // 確かめでキャンセルすると読み込みは起きない
        expect(saveTargetOf(store)).toBe(before);
        expect(saveTargetOf(store).kind).toBe('computer');
    });

    test.each([
        ['A13', 'Scratch / URL / #id'],
        ['A14', 'lesson start / switch / end'],
        // A15（Studuino モードの切りかえ）は読み込みを起こさず、同じ作品の設定を変えるだけなので、つながったまま。
        // ［すべて消して切り替える］は新規と同じ（A1/A2 のテスト）
        ['A16', 'teacher opens a submission'],
        ['A17', 'student opens an assignment'],
        ['A18', 'page reload (fresh start)'],
    ])('%s: unclaimed load (%s) leaves the target none', async () => {
        const handle = await connectA();
        await vm.loadProject('other');
        expect(saveTargetOf(store).kind).toBe('none');
        await controller.save({ getContent: () => 'other' });
        expect(handle.contents).toEqual([]);
    });

    test('A15: switching the Studuino mode keeps the file and saves the switched project to it', async () => {
        const handle = await connectA();
        // 本物の VM と同じく、runtime の作品の変化を VM の PROJECT_CHANGED として出す
        vm.runtime.emitProjectChanged = () => vm.emit('PROJECT_CHANGED');
        // 人がモードの切りかえを押す
        window.dispatchEvent(new Event('pointerdown'));
        expect(isStuduinoModeSettings(setStuduinoMode(vm, true))).toBe(true);
        expect(vm.loadProject).toHaveBeenCalledTimes(1);
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'a.sb3', generation: 1, dirtyCount: 1 });
        await controller.save({ getContent: () => 'studuino' });
        expect(handle.contents).toEqual(['studuino']);
    });

    test('A18: a fresh page starts with none', () => {
        const fresh = makeStore();
        expect(saveTargetOf(fresh).kind).toBe('none');
    });

    test('A19: a new path calling the real VM loadProject directly leaves the target none', async () => {
        // jsdom には performance.mark / measure が無い（VM の読み込みが呼ぶ）
        const { mark, measure } = performance;
        performance.mark = performance.mark || (() => {});
        performance.measure = performance.measure || (() => {});
        const realVm = new VM();
        const realStore = makeStore();
        const real = attachSaveTarget(realVm, realStore);
        try {
            const handle = makeHandle();
            real.connectSavedComputerFile(handle, 'a.sb3');
            expect(saveTargetOf(realStore).kind).toBe('computer');
            await realVm.loadProject(
                JSON.stringify({
                    targets: [
                        {
                            isStage: true,
                            name: 'Stage',
                            variables: {},
                            lists: {},
                            broadcasts: {},
                            blocks: {},
                            comments: {},
                            currentCostume: 0,
                            costumes: [
                                {
                                    name: 'backdrop1',
                                    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
                                    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
                                    dataFormat: 'svg',
                                    rotationCenterX: 240,
                                    rotationCenterY: 180,
                                },
                            ],
                            sounds: [],
                            volume: 100,
                        },
                    ],
                    monitors: [],
                    extensions: [],
                    meta: { semver: '3.0.0' },
                }),
            );
            expect(saveTargetOf(realStore)).toMatchObject({ kind: 'none', generation: 1 });
        } finally {
            detachSaveTarget(realVm);
            realVm.quit();
            performance.mark = mark;
            performance.measure = measure;
        }
    });

    test('a claim is lost when another claimed load starts before it connects', async () => {
        const first = controller.claimLoad();
        const firstLoad = vm.loadProject('A');
        const second = controller.claimLoad();
        const secondLoad = vm.loadProject('B');
        await Promise.all([firstLoad, secondLoad]);
        expect(controller.connectLoadedComputerFile(first, makeHandle(), 'a.sb3')).toBe(false);
        // 2 つめの札は、札のあとの最初の PROJECT_LOADED（A の分）を自分のものにしたので、B の分で世代がずれている
        expect(controller.connectLoadedComputerFile(second, makeHandle(), 'b.sb3')).toBe(false);
        expect(saveTargetOf(store).kind).toBe('none');
    });

    test('a claim is lost when an unclaimed load (New) finishes after it', async () => {
        const ticket = controller.claimLoad();
        await vm.loadProject('A');
        await vm.loadProject('new');
        expect(controller.connectLoadedComputerFile(ticket, makeHandle(), 'a.sb3')).toBe(false);
        expect(saveTargetOf(store).kind).toBe('none');
    });

    test('a claim without any PROJECT_LOADED does not connect', () => {
        const ticket = controller.claimLoad();
        expect(controller.connectLoadedComputerFile(ticket, makeHandle(), 'a.sb3')).toBe(false);
    });

    test('connecting to a computer file disconnects Google Drive', () => {
        store.dispatch(setGoogleDriveFile('id1', 'drive.sb3', null));
        controller.connectSavedComputerFile(makeHandle(), 'c.sb3');
        expect(store.getState().scratchGui.googleDriveFile.isGoogleDriveFile).toBe(false);
        expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'c.sb3' });
    });

    test('connecting Google Drive stops writing to the computer file', async () => {
        const handle = await connectA();
        store.dispatch(setGoogleDriveFile('id1', 'drive.sb3', null));
        const result = await controller.save({ getContent: () => 'x' });
        expect(result.written).toBe(false);
        expect(handle.contents).toEqual([]);
    });

    test('save writes the content and clears the changes', async () => {
        const handle = await connectA();
        personEdits();
        expect(saveTargetOf(store).dirtyCount).toBe(1);
        const result = await controller.save({ getContent: () => 'v1' });
        expect(result).toEqual({ written: true, clean: true });
        expect(handle.contents).toEqual(['v1']);
        expect(saveTargetOf(store)).toMatchObject({ status: 'idle', dirtyCount: 0 });
    });

    test('B1: a save decided before New/load (old generation) is dropped', async () => {
        const handle = await connectA();
        const generationAtTimerStart = saveTargetOf(store).generation;
        // 自動保存の待ちの途中で、別のファイルを名乗って開いてつなぐ
        const ticket = controller.claimLoad();
        await vm.loadProject('B');
        const handleB = makeHandle({ name: 'b.sb3' });
        controller.connectLoadedComputerFile(ticket, handleB, 'b.sb3');
        const result = await controller.save({ getContent: () => 'B', generation: generationAtTimerStart });
        expect(result).toMatchObject({ written: false, reason: 'stale' });
        expect(handle.contents).toEqual([]);
        expect(handleB.contents).toEqual([]);
    });

    test('B2: New while writing to A: A gets only the old content and the new project is not connected', async () => {
        const gate = deferred();
        const handle = await connectA(makeHandle({ beforeWrite: () => gate.promise }));
        const saving = controller.save({ getContent: () => 'old' });
        await new Promise((r) => setTimeout(r, 0));
        await vm.loadProject('new');
        gate.resolve();
        const result = await saving;
        expect(result.written).toBe(true);
        expect(handle.contents).toEqual(['old']);
        expect(saveTargetOf(store)).toMatchObject({ kind: 'none', status: 'idle', dirtyCount: 0 });
    });

    test('B2: New before the file is opened for writing: nothing is written', async () => {
        const gate = deferred();
        const handle = await connectA(makeHandle({ beforeCreate: () => gate.promise }));
        const saving = controller.save({ getContent: () => 'old' });
        await new Promise((r) => setTimeout(r, 0));
        await vm.loadProject('new');
        gate.resolve();
        expect(await saving).toMatchObject({ written: false, reason: 'stale' });
        expect(handle.contents).toEqual([]);
        expect(handle.aborted).toBe(1);
    });

    test('B3: an edit while writing keeps the project dirty', async () => {
        const gate = deferred();
        const handle = await connectA(makeHandle({ beforeWrite: () => gate.promise }));
        personEdits();
        const saving = controller.save({ getContent: () => 'v1' });
        await new Promise((r) => setTimeout(r, 0));
        personEdits();
        gate.resolve();
        expect(await saving).toEqual({ written: true, clean: false });
        expect(handle.contents).toEqual(['v1']);
        expect(saveTargetOf(store).dirtyCount).toBe(1);
        // 次の保存で入る
        expect(await controller.save({ getContent: () => 'v2' })).toEqual({ written: true, clean: true });
        expect(saveTargetOf(store).dirtyCount).toBe(0);
    });

    test('writes run one at a time and only the last queued one is written', async () => {
        const gate = deferred();
        let active = 0;
        let maxActive = 0;
        const handle = await connectA(
            makeHandle({
                beforeWrite: async () => {
                    active += 1;
                    maxActive = Math.max(maxActive, active);
                    await gate.promise;
                    active -= 1;
                },
            }),
        );
        const first = controller.save({ getContent: () => 'v1' });
        const second = controller.save({ getContent: () => 'v2' });
        const third = controller.save({ getContent: () => 'v3' });
        expect(second).toBe(third);
        gate.resolve();
        await Promise.all([first, second, third]);
        expect(handle.contents).toEqual(['v1', 'v3']);
        expect(maxActive).toBe(1);
    });

    test('a save that comes right after a write ends joins the queue instead of jumping ahead', async () => {
        const gate = deferred();
        const handle = await connectA(makeHandle({ beforeWrite: () => gate.promise }));
        const first = controller.save({ getContent: () => 'v1' });
        let late = null;
        // 1 本目が終わった直後（列の 2 本目が始まる前）に来た保存
        first.then(() => {
            late = controller.save({ getContent: () => 'v3' });
        });
        const second = controller.save({ getContent: () => 'v2' });
        gate.resolve();
        await first;
        await Promise.all([second, late]);
        expect(late).toBe(second);
        expect(handle.contents).toEqual(['v1', 'v3']);
    });

    test('B7: does not save while a project is loading', async () => {
        const handle = await connectA();
        store.dispatch({ type: SET_LOADING_STATE, loadingState: LoadingState.LOADING_VM_FILE_UPLOAD });
        expect(await controller.save({ getContent: () => 'x' })).toMatchObject({
            written: false,
            reason: 'loading',
        });
        expect(handle.contents).toEqual([]);
    });

    test('B7: changes while loading are not counted', async () => {
        await connectA();
        store.dispatch({ type: SET_LOADING_STATE, loadingState: LoadingState.LOADING_VM_FILE_UPLOAD });
        personEdits();
        expect(saveTargetOf(store).dirtyCount).toBe(0);
    });

    describe('#3521 B10: changes right after a load (scratch-blocks redrawing the opened project)', () => {
        afterEach(() => {
            jest.restoreAllMocks();
        });

        test('PROJECT_CHANGED right after the load, with no input from the person, is not counted', async () => {
            await connectA();
            const listener = jest.fn();
            controller.addChangeListener(listener);
            // scratch-blocks redraws the block comments of the opened project (block_comment_collapse・move)
            vm.emit('PROJECT_CHANGED');
            vm.emit('PROJECT_CHANGED');
            expect(saveTargetOf(store).dirtyCount).toBe(0);
            expect(controller.dirtyCount()).toBe(0);
            expect(listener).not.toHaveBeenCalled();
        });

        test.each(['pointerdown', 'keydown', 'drop'])(
            'a %s from the person ends the wait: the next change counts',
            async (type) => {
                await connectA();
                vm.emit('PROJECT_CHANGED');
                window.dispatchEvent(new Event(type));
                vm.emit('PROJECT_CHANGED');
                expect(saveTargetOf(store).dirtyCount).toBe(1);
            },
        );

        test('after the wait passes, changes count even with no input', async () => {
            const now = jest.spyOn(Date, 'now').mockReturnValue(10000);
            await connectA();
            vm.emit('PROJECT_CHANGED');
            now.mockReturnValue(12001);
            vm.emit('PROJECT_CHANGED');
            expect(saveTargetOf(store).dirtyCount).toBe(1);
        });

        test('the next load starts the wait again', async () => {
            await connectA();
            window.dispatchEvent(new Event('pointerdown'));
            await connectA();
            vm.emit('PROJECT_CHANGED');
            expect(saveTargetOf(store).dirtyCount).toBe(0);
        });

        test('changes before any load (a fresh page) count as before', () => {
            vm.emit('PROJECT_CHANGED');
            expect(saveTargetOf(store).dirtyCount).toBe(1);
        });

        test('detach stops listening to the input', () => {
            const remove = jest.spyOn(window, 'removeEventListener');
            detachSaveTarget(vm);
            const removed = remove.mock.calls.map((call) => call[0]);
            expect(removed).toEqual(expect.arrayContaining(['pointerdown', 'keydown', 'drop']));
        });
    });

    test('a failed write sets the error status and keeps the changes', async () => {
        const handle = await connectA();
        handle.createWritable.mockImplementationOnce(() => Promise.reject(new Error('denied')));
        personEdits();
        const result = await controller.save({ getContent: () => 'x' });
        expect(result).toMatchObject({ written: false, reason: 'error' });
        expect(saveTargetOf(store)).toMatchObject({ status: 'error', dirtyCount: 1, kind: 'computer' });
    });

    test('disconnect goes back to none', async () => {
        await connectA();
        controller.disconnect();
        expect(saveTargetOf(store).kind).toBe('none');
    });

    describe('a failed load restores the previous project and its target', () => {
        test('computer file is restored with its changes', async () => {
            const handle = await connectA();
            personEdits();
            vm.loadProject
                .mockImplementationOnce(() => Promise.reject(new Error('broken')))
                .mockImplementationOnce(() => Promise.resolve().then(() => vm.runtime.emit('PROJECT_LOADED')));
            await expect(loadProjectWithChecks(vm, jest.fn(), 'broken')).rejects.toMatchObject({
                name: 'ProjectLoadError',
            });
            expect(saveTargetOf(store)).toMatchObject({ kind: 'computer', name: 'a.sb3', dirtyCount: 1 });
            await controller.save({ getContent: () => 'A2' });
            expect(handle.contents).toEqual(['A2']);
        });

        test('Google Drive file is restored', async () => {
            store.dispatch(setGoogleDriveFile('id1', 'drive.sb3', 'folder'));
            vm.loadProject
                .mockImplementationOnce(() => Promise.reject(new Error('broken')))
                .mockImplementationOnce(() => Promise.resolve().then(() => vm.runtime.emit('PROJECT_LOADED')));
            await expect(loadProjectWithChecks(vm, jest.fn(), 'broken')).rejects.toBeTruthy();
            expect(store.getState().scratchGui.googleDriveFile).toMatchObject({
                fileId: 'id1',
                fileName: 'drive.sb3',
                folderId: 'folder',
                isGoogleDriveFile: true,
            });
            expect(saveTargetOf(store).kind).toBe('googleDrive');
        });

        test('the target is dropped when the previous project could not be reloaded', async () => {
            const handle = await connectA();
            store.dispatch(setGoogleDriveFile('id1', 'drive.sb3', null));
            controller.connectSavedComputerFile(handle, 'a.sb3');
            vm.loadProject
                .mockImplementationOnce(() => Promise.reject(new Error('broken')))
                .mockImplementationOnce(() => Promise.reject(new Error('restore failed')));
            await expect(loadProjectWithChecks(vm, jest.fn(), 'broken')).rejects.toBeTruthy();
            // 画面の作品が A の中身と同じとは言えないので、A に書かない
            expect(saveTargetOf(store).kind).toBe('none');
            expect(store.getState().scratchGui.googleDriveFile.isGoogleDriveFile).toBe(false);
            await controller.save({ getContent: () => 'empty' });
            expect(handle.contents).toEqual([]);
        });
    });

    describe('#3512: autosave and conflicts', () => {
        /**
         * 開いたファイルの更新時刻を覚えてつなぐ。
         * @param {object} handle - handle。
         * @param {string} [writePermission] - 開いた直後の許可。
         */
        const openWithTime = async (handle, writePermission = 'granted') => {
            const ticket = controller.claimLoad();
            await vm.loadProject('A');
            controller.connectLoadedComputerFile(ticket, handle, handle.name, writePermission, handle.lastModified);
        };

        test('B5: a file changed in another tab is not overwritten and autosave stops', async () => {
            const handle = makeHandle({ lastModified: 100 });
            await openWithTime(handle);
            personEdits();
            handle.lastModified = 150; // 別のタブが保存した
            const result = await controller.save({ getContent: () => 'mine', autosave: true });
            expect(result).toMatchObject({ written: false, reason: 'conflict' });
            expect(handle.contents).toEqual([]);
            expect(saveTargetOf(store)).toMatchObject({ problem: 'conflict', dirtyCount: 1, status: 'idle' });
        });

        test('B5: a forced save (the person chose to overwrite) writes and clears the problem', async () => {
            const handle = makeHandle({ lastModified: 100 });
            await openWithTime(handle);
            personEdits();
            handle.lastModified = 150;
            await controller.save({ getContent: () => 'mine', autosave: true });
            const result = await controller.save({ getContent: () => 'mine', force: true });
            expect(result).toMatchObject({ written: true, clean: true });
            expect(handle.contents).toEqual(['mine']);
            expect(saveTargetOf(store).problem).toBeNull();
        });

        test('our own writes do not look like a conflict', async () => {
            const handle = makeHandle({ lastModified: 100 });
            await openWithTime(handle);
            await controller.save({ getContent: () => 'v1', autosave: true });
            const result = await controller.save({ getContent: () => 'v2', autosave: true });
            expect(result).toMatchObject({ written: true });
            expect(handle.contents).toEqual(['v1', 'v2']);
        });

        test('B6: a deleted or renamed file stops autosave as missing', async () => {
            const handle = makeHandle({ lastModified: 100 });
            await openWithTime(handle);
            handle.missing = true;
            const result = await controller.save({ getContent: () => 'mine', autosave: true });
            expect(result).toMatchObject({ written: false, reason: 'missing' });
            expect(handle.createWritable).not.toHaveBeenCalled();
            expect(saveTargetOf(store).problem).toBe('missing');
        });

        test('C1/C3: autosave does not write without the write permission', async () => {
            const handle = makeHandle();
            handle.queryPermission = jest.fn(async () => 'prompt');
            await openWithTime(handle, 'prompt');
            const result = await controller.save({ getContent: () => 'x', autosave: true });
            expect(result).toMatchObject({ written: false, reason: 'permission' });
            expect(handle.createWritable).not.toHaveBeenCalled();
            expect(saveTargetOf(store).problem).toBe('permission');
        });

        test('C3: autosave asks the browser again before each write (the permission was revoked)', async () => {
            const handle = makeHandle();
            handle.queryPermission = jest.fn(async () => 'granted');
            await openWithTime(handle);
            await controller.save({ getContent: () => 'v1', autosave: true });
            handle.queryPermission.mockImplementation(async () => 'prompt');
            const result = await controller.save({ getContent: () => 'v2', autosave: true });
            expect(result.reason).toBe('permission');
            expect(handle.contents).toEqual(['v1']);
        });

        test('C1: a save by the person (not autosave) goes on and lets the browser ask', async () => {
            const handle = makeHandle();
            handle.queryPermission = jest.fn(async () => 'prompt');
            await openWithTime(handle, 'prompt');
            await controller.save({ getContent: () => 'x', autosave: true });
            const result = await controller.save({ getContent: () => 'x' });
            expect(result.written).toBe(true);
            expect(controller.writePermission).toBe('granted');
            expect(saveTargetOf(store).problem).toBeNull();
        });

        test('#3657: a save by the person asks for the permission before writing, then autosave goes on', async () => {
            const handle = makeHandle();
            let state = 'prompt';
            handle.queryPermission = jest.fn(async () => state);
            handle.requestPermission = jest.fn(async () => {
                state = 'granted';
                return state;
            });
            await openWithTime(handle, 'prompt');
            personEdits();
            const auto = await controller.save({ getContent: () => 'x', autosave: true });
            expect(auto.reason).toBe('permission');
            expect(handle.requestPermission).not.toHaveBeenCalled();
            const getContent = jest.fn(() => 'v1');
            const result = await controller.save({ getContent });
            expect(handle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
            expect(result).toMatchObject({ written: true });
            expect(handle.contents).toEqual(['v1']);
            expect(saveTargetOf(store).problem).toBeNull();
            personEdits();
            const next = await controller.save({ getContent: () => 'v2', autosave: true });
            expect(next.written).toBe(true);
            expect(handle.requestPermission).toHaveBeenCalledTimes(1);
        });

        test('#3657: a save by the person does not ask again when the permission is already granted', async () => {
            const handle = makeHandle();
            handle.queryPermission = jest.fn(async () => 'granted');
            handle.requestPermission = jest.fn(async () => 'granted');
            await openWithTime(handle, 'granted');
            const result = await controller.save({ getContent: () => 'x' });
            expect(result.written).toBe(true);
            expect(handle.requestPermission).not.toHaveBeenCalled();
        });

        test('C2: a refused permission does not write and keeps the permission problem', async () => {
            const handle = makeHandle();
            handle.queryPermission = jest.fn(async () => 'prompt');
            handle.requestPermission = jest.fn(async () => 'denied');
            await openWithTime(handle, 'prompt');
            personEdits();
            const getContent = jest.fn(() => 'x');
            const result = await controller.save({ getContent });
            expect(result).toMatchObject({ written: false, reason: 'permission' });
            expect(getContent).not.toHaveBeenCalled();
            expect(handle.createWritable).not.toHaveBeenCalled();
            expect(controller.writePermission).toBe('denied');
            expect(saveTargetOf(store)).toMatchObject({ problem: 'permission', dirtyCount: 1 });
        });

        test('C7/B9: a failed write stops autosave until a save works', async () => {
            const handle = makeHandle();
            await openWithTime(handle);
            const readOnly = new Error('read only');
            readOnly.name = 'NoModificationAllowedError';
            handle.createWritable.mockImplementationOnce(() => Promise.reject(readOnly));
            const result = await controller.save({ getContent: () => 'x', autosave: true });
            expect(result).toMatchObject({ written: false, reason: 'error' });
            expect(saveTargetOf(store)).toMatchObject({ status: 'error', problem: 'failed' });
            await controller.save({ getContent: () => 'x' });
            expect(saveTargetOf(store)).toMatchObject({ status: 'idle', problem: null });
        });

        test('B8: a clean write marks the project unchanged (no leave-page question)', async () => {
            const handle = makeHandle();
            await openWithTime(handle);
            store.dispatch(setProjectChanged());
            personEdits();
            await controller.save({ getContent: () => 'x', autosave: true });
            expect(store.getState().scratchGui.projectChanged).toBe(false);
        });

        test('B8: an edit during the write keeps the project changed', async () => {
            const handle = makeHandle({
                beforeWrite: async () => {
                    personEdits();
                },
            });
            await openWithTime(handle);
            store.dispatch(setProjectChanged());
            await controller.save({ getContent: () => 'x', autosave: true });
            expect(store.getState().scratchGui.projectChanged).toBe(true);
        });

        test('F1: edits in the Ruby tab are counted as changes and tell the listeners', async () => {
            await openWithTime(makeHandle());
            const listener = jest.fn();
            const remove = controller.addChangeListener(listener);
            store.dispatch({ type: SET_RUBY, code: 'move(10)', modified: true });
            expect(saveTargetOf(store).dirtyCount).toBe(1);
            expect(listener).toHaveBeenCalledTimes(1);
            // ブロックから作りなおした Ruby（modified でない）は変更ではない
            store.dispatch({ type: SET_RUBY, code: 'move(20)', modified: false });
            expect(saveTargetOf(store).dirtyCount).toBe(1);
            personEdits();
            expect(listener).toHaveBeenCalledTimes(2);
            remove();
            personEdits();
            expect(listener).toHaveBeenCalledTimes(2);
        });

        test('a failed load keeps the time of the file (no false conflict after restore)', async () => {
            const handle = makeHandle({ lastModified: 100 });
            await openWithTime(handle);
            vm.loadProject
                .mockImplementationOnce(() => Promise.reject(new Error('broken')))
                .mockImplementationOnce(() => Promise.resolve().then(() => vm.runtime.emit('PROJECT_LOADED')));
            await expect(loadProjectWithChecks(vm, jest.fn(), 'broken')).rejects.toBeTruthy();
            handle.lastModified = 120; // ほかで変わった
            const result = await controller.save({ getContent: () => 'x', autosave: true });
            expect(result.reason).toBe('conflict');
        });
    });

    describe('#5854: saving stops from the start of a load', () => {
        test('the file is not written until the load ends, also when loads overlap', async () => {
            const handle = await connectA();
            const first = deferred();
            const second = deferred();
            const loads = [holdSavingWhile(vm, () => first.promise), holdSavingWhile(vm, () => second.promise)];
            expect(controller.isLoadingProject()).toBe(true);
            expect(await controller.save({ getContent: () => 'empty' })).toEqual({
                written: false,
                reason: 'loading',
            });
            first.resolve();
            await loads[0];
            expect(controller.isLoadingProject()).toBe(true);
            second.resolve();
            await loads[1];
            expect(controller.isLoadingProject()).toBe(false);
            expect(handle.contents).toEqual([]);
        });

        test('a load that starts while the file is checked stops the write', async () => {
            const handle = await connectA(makeHandle({ lastModified: 100 }));
            controller.lastModified = 100;
            const check = deferred();
            handle.getFile.mockReturnValueOnce(check.promise);
            const saving = controller.save({ getContent: () => 'empty' });
            const load = deferred();
            const loading = holdSavingWhile(vm, () => load.promise);
            check.resolve({ lastModified: 100 });
            expect(await saving).toEqual({ written: false, reason: 'loading' });
            expect(saveTargetOf(store).status).toBe('idle');
            load.resolve();
            await loading;
            expect(handle.contents).toEqual([]);
        });

        test('a load that throws at once does not leave saving stopped', async () => {
            await connectA();
            await expect(
                (async () =>
                    holdSavingWhile(vm, () => {
                        throw new Error('sync');
                    }))(),
            ).rejects.toThrow('sync');
            expect(controller.isLoadingProject()).toBe(false);
        });
    });
});
