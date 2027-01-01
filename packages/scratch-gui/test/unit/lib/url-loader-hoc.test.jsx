// === Smalruby: This file is Smalruby-specific (URL loader failure recovery, #972) ===
import { act } from '@testing-library/react';
import JSZip from 'jszip';
import React from 'react';
import { IntlProvider } from 'react-intl';
import configureStore from 'redux-mock-store';
import { fetchProjectInfo } from '../../../src/lib/url-loader';
import URLLoaderHOC from '../../../src/lib/url-loader-hoc.jsx';
import { LoadingState } from '../../../src/reducers/project-state';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

// Force the fetch step to fail so we exercise the failure path without any
// network access (the real projects are unreachable from CI/containers, #972).
jest.mock('../../../src/lib/url-loader', () => {
    const actual = jest.requireActual('../../../src/lib/url-loader');
    return {
        __esModule: true,
        ...actual,
        fetchProjectInfo: jest.fn(),
    };
});

jest.mock('../../../src/lib/project-loader-utils', () => ({
    loadProjectWithChecks: jest.fn(() => Promise.resolve()),
}));

const { loadProjectWithChecks } = require('../../../src/lib/project-loader-utils');

const SCRATCH_URL = 'https://scratch.mit.edu/projects/123456789/';

// The wrapped component records the props it last received so tests can observe
// what the HOC injects (e.g. urlLoaderLoading) and drive it via the injected
// onUrlLoaderSubmit handler.
let capturedProps;
const RecordingChild = (props) => {
    capturedProps = props;
    return <div />;
};
const WrappedComponent = URLLoaderHOC(RecordingChild);

// url-loader-hoc's mergeProps puts ownProps last, so props passed in the test
// override the connected state/dispatch — letting us drive the HOC directly and
// observe which recovery action it dispatches.
describe('URLLoaderHOC (#972)', () => {
    const mockStore = configureStore();
    let store;

    const makeProps = (overrides = {}) => ({
        store,
        vm: {},
        storage: {},
        reduxProjectId: null,
        loadingState: LoadingState.SHOWING_WITHOUT_ID,
        isShowingWithoutId: true,
        projectChanged: false,
        userOwnsProject: false,
        onLoadingStarted: jest.fn(),
        onLoadingFinished: jest.fn(),
        onSetProjectTitle: jest.fn(),
        onProjectUnchanged: jest.fn(),
        closeUrlLoaderModal: jest.fn(),
        closeFileMenu: jest.fn(),
        openUrlLoaderModal: jest.fn(),
        cancelFileUpload: jest.fn(),
        restorePreviousProjectState: jest.fn(),
        onLoadedUrlProject: jest.fn(),
        ...overrides,
    });

    beforeEach(() => {
        fetchProjectInfo.mockReset();
        capturedProps = null;
        store = mockStore({
            scratchGui: {
                projectState: { loadingState: LoadingState.SHOWING_WITHOUT_ID, projectId: null },
                projectChanged: false,
                settings: { rubyVersion: '1' },
                config: { storage: {} },
                vm: {},
            },
            session: {},
        });
    });

    test('a failed URL load restores the previous project instead of erroring the editor', async () => {
        fetchProjectInfo.mockRejectedValue(new Error('boom'));

        const props = makeProps();
        const errorCallback = jest.fn();
        renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);

        // Submit starts the load right away (it does not wait for the upload
        // state, which SBFileUploaderHOC cancels first in gui.jsx · #3667).
        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, errorCallback);
        });

        // Flush the async fetch/catch chain.
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        // Recovery must restore the previous project (null → default) ...
        expect(props.restorePreviousProjectState).toHaveBeenCalledWith(null);
        // ... and must not show the failed target project.
        expect(props.onLoadedUrlProject).not.toHaveBeenCalled();
        // ... nor take its title (#5952).
        expect(props.onSetProjectTitle).not.toHaveBeenCalled();
        // The user still gets a message in the (still-open) modal.
        expect(errorCallback).toHaveBeenCalled();
        // The loading UX must clear once the (failed) load settles (#972).
        expect(capturedProps.urlLoaderLoading).toBe(false);
    });

    test('a project that fails to load into the VM does not change the title (#5952)', async () => {
        fetchProjectInfo.mockResolvedValue({ project_token: 't' });
        loadProjectWithChecks.mockImplementationOnce(() => Promise.reject(new Error('bad project')));
        const props = makeProps({
            storage: {
                scratchStorage: {
                    load: () => Promise.resolve({ data: '{}' }),
                    AssetType: { Project: 'Project' },
                    DataFormat: { JSON: 'json' },
                },
            },
        });
        renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);

        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
        expect(props.restorePreviousProjectState).toHaveBeenCalledWith(null);
        expect(props.onSetProjectTitle).not.toHaveBeenCalled();
    });

    test('exposes urlLoaderLoading=true to the modal while a load is in flight (#972)', () => {
        fetchProjectInfo.mockReturnValue(new Promise(() => {}));
        const props = makeProps();
        renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);

        expect(capturedProps.urlLoaderLoading).toBe(false);

        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });

        // Marked in flight synchronously so the modal disables its controls and
        // shows the spinner before the fetch even begins.
        expect(capturedProps.urlLoaderLoading).toBe(true);
    });

    test('rapid repeat submits only kick off a single load (#972)', () => {
        fetchProjectInfo.mockReturnValue(new Promise(() => {}));
        const props = makeProps();
        renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);

        act(() => {
            // Two submits in the same tick, before any re-render — mimics a user
            // hammering "Open"/Enter. The synchronous re-entry guard must drop
            // the second one so vm.loadProject() cannot run twice.
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });

        expect(fetchProjectInfo).toHaveBeenCalledTimes(1);
        expect(props.onLoadingStarted).toHaveBeenCalledTimes(1);
    });

    test('ほかの入口の読みこみ（ファイル）は、URL の HOC が取り消さず、URL の作品も読まない（#3670）', () => {
        const props = makeProps();
        const { rerender } = renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);
        rerender(
            <IntlProvider locale="en" messages={{}}>
                <WrappedComponent {...props} isLoadingUpload />
            </IntlProvider>,
        );

        expect(props.cancelFileUpload).not.toHaveBeenCalled();
        expect(fetchProjectInfo).not.toHaveBeenCalled();
    });

    test('URL の読みこみ中は、ほかの入口の読みこみを取り消さない（#3667）', () => {
        fetchProjectInfo.mockReturnValue(new Promise(() => {}));
        const props = makeProps();
        const { rerender } = renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);
        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });
        rerender(
            <IntlProvider locale="en" messages={{}}>
                <WrappedComponent {...props} isLoadingUpload />
            </IntlProvider>,
        );

        expect(props.cancelFileUpload).not.toHaveBeenCalled();
        expect(fetchProjectInfo).toHaveBeenCalledTimes(1);
    });
});

// 計測と制御のコース（通常モード専用）の途中に、URL から Studuino モードの作品を開く入口（#3123）
describe('URLLoaderHOC — コースの途中の Studuino モードの作品（#3123）', () => {
    const CONTROL_COURSE = 'jidou-sensor-motor';
    const mockStore = configureStore();

    const sb3 = async (mode) => {
        const zip = new JSZip();
        zip.file(
            'project.json',
            JSON.stringify({ targets: [], extensionStorage: { smalrubotS1: { version: 1, mode, ports: {} } } }),
        );
        return new Uint8Array(await zip.generateAsync({ type: 'arraybuffer' }));
    };

    const flush = () =>
        act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 50));
        });

    const run = async ({ mode, courseId, answer }) => {
        fetchProjectInfo.mockReset();
        fetchProjectInfo.mockResolvedValue({ project_token: 't' });
        loadProjectWithChecks.mockClear();
        const data = await sb3(mode);
        const store = mockStore({
            scratchGui: {
                projectState: { loadingState: LoadingState.SHOWING_WITHOUT_ID, projectId: null },
                projectChanged: false,
                config: { storage: {} },
                vm: {},
            },
            session: {},
        });
        const props = {
            store,
            vm: {},
            storage: {
                saveProject: jest.fn(),
                setProjectToken: jest.fn(),
                scratchStorage: {
                    load: jest.fn(() => Promise.resolve({ data })),
                    AssetType: { Project: 'Project' },
                    DataFormat: { JSON: 'json' },
                },
            },
            reduxProjectId: '0',
            loadingState: LoadingState.SHOWING_WITHOUT_ID,
            isShowingWithoutId: true,
            projectChanged: false,
            userOwnsProject: false,
            studuinoLessonCourseId: courseId,
            onAskStuduinoLoad: jest.fn(() => Promise.resolve(answer)),
            onLoadingStarted: jest.fn(),
            onLoadingFinished: jest.fn(),
            onSetProjectTitle: jest.fn(),
            onProjectUnchanged: jest.fn(),
            closeUrlLoaderModal: jest.fn(),
            closeFileMenu: jest.fn(),
            openUrlLoaderModal: jest.fn(),
            cancelFileUpload: jest.fn(),
            restorePreviousProjectState: jest.fn(),
            onLoadedUrlProject: jest.fn(),
        };
        const errorCallback = jest.fn();
        renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);
        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, errorCallback);
        });
        await flush();
        return { props, errorCallback };
    };

    test('コースの途中に Studuino モードの作品なら、読みこむ前に聞く。［やめる］なら読みこまず、いまの作品にもどす', async () => {
        const { props, errorCallback } = await run({ mode: 'studuino', courseId: CONTROL_COURSE, answer: false });
        expect(props.onAskStuduinoLoad).toHaveBeenCalledWith({ kind: 'load', courseId: CONTROL_COURSE });
        expect(loadProjectWithChecks).not.toHaveBeenCalled();
        expect(props.restorePreviousProjectState).toHaveBeenCalledWith('0');
        expect(props.onLoadedUrlProject).not.toHaveBeenCalled();
        expect(props.onSetProjectTitle).not.toHaveBeenCalled();
        // 失敗ではないので、知らせは出さずに URL の画面を閉じる
        expect(errorCallback).not.toHaveBeenCalled();
        expect(props.closeUrlLoaderModal).toHaveBeenCalled();
        expect(capturedProps.urlLoaderLoading).toBe(false);
    });

    test('［レッスンをおえて開く］なら、ふだんどおり読みこむ', async () => {
        const { props } = await run({ mode: 'studuino', courseId: CONTROL_COURSE, answer: true });
        expect(props.onAskStuduinoLoad).toHaveBeenCalled();
        expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
        expect(props.onLoadedUrlProject).toHaveBeenCalledWith('123456789');
        expect(props.restorePreviousProjectState).not.toHaveBeenCalled();
    });

    test('聞くあいだは読みこみ中の画面を閉じ、開くと決めたらまた出す', async () => {
        const { props } = await run({ mode: 'studuino', courseId: CONTROL_COURSE, answer: true });
        // 読みこみ中の画面（開く → 聞くので閉じる → また開く → 終わって閉じる）
        expect(props.onLoadingStarted).toHaveBeenCalledTimes(2);
        expect(props.onLoadingFinished).toHaveBeenCalledTimes(2);
    });

    test('通常モードの作品・コースの外では聞かずに読みこむ', async () => {
        const normal = await run({ mode: 'normal', courseId: CONTROL_COURSE, answer: false });
        expect(normal.props.onAskStuduinoLoad).not.toHaveBeenCalled();
        expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);

        const outside = await run({ mode: 'studuino', courseId: null, answer: false });
        expect(outside.props.onAskStuduinoLoad).not.toHaveBeenCalled();
        expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
        expect(outside.props.onLoadedUrlProject).toHaveBeenCalled();
    });
});

// gui.jsx と同じ重ね方（ProjectFetcherHOC の内側に SBFileUploaderHOC、その内側に URLLoaderHOC）で、
// 本物の store を通して読みこむ（#3667）。
// - 外側の SBFileUploaderHOC は「読むファイルが無い」と見て、LOADING_VM_FILE_UPLOAD を同じ更新の中で取り消す。
//   URL の読みこみがこの移り変わりを待っていると、内側に届く前に消されて「読み込み中…」のまま止まる。
// - いちばん外の ProjectFetcherHOC は、FETCHING_WITH_ID に移ると、その ID の作品をトークン無しで取りに行く。
//   Scratch の作品はトークンが無いと 403 になり、projectError で画面全体がエラーになる。
describe('URLLoaderHOC — gui.jsx と同じく ProjectFetcherHOC・SBFileUploaderHOC の内側に重ねたとき（#3667）', () => {
    const { Provider } = require('react-redux');
    const { combineReducers, createStore } = require('redux');
    const ProjectFetcherHOC = require('../../../src/lib/project-fetcher-hoc.jsx').default;
    const SBFileUploaderHOC = require('../../../src/lib/sb-file-uploader-hoc.jsx').default;
    const projectStateReducer = require('../../../src/reducers/project-state').default;
    const projectChangedReducer = require('../../../src/reducers/project-changed').default;
    const classroomReducer = require('../../../src/reducers/classroom').default;
    const { classroomInitialState } = require('../../../src/reducers/classroom');

    const Composed = ProjectFetcherHOC(SBFileUploaderHOC(URLLoaderHOC(RecordingChild)));

    const makeStore = (
        storage,
        { projectChanged = false, projectId = '0', loadingState = LoadingState.SHOWING_WITHOUT_ID } = {},
    ) => {
        const vm = {};
        return createStore(
            combineReducers({
                scratchGui: combineReducers({
                    projectState: projectStateReducer,
                    projectChanged: projectChangedReducer,
                    classroom: classroomReducer,
                    test: () => ({ isTest: true }),
                    lessonMode: () => null,
                    config: () => ({ storage }),
                    projectTitle: () => '',
                    vm: () => vm,
                }),
                locales: () => ({ locale: 'ja' }),
                session: () => ({}),
            }),
            {
                scratchGui: {
                    projectState: {
                        error: null,
                        projectData: null,
                        projectId,
                        loadingState,
                    },
                    projectChanged,
                    classroom: { ...classroomInitialState, projectFromOutside: false },
                },
            },
        );
    };

    // projects.scratch.mit.edu と同じく、トークンを付けない作品の取得は 403 で断るストレージ
    const makeStorage = () => {
        let token = null;
        return {
            setProjectHost: jest.fn(),
            setAssetHost: jest.fn(),
            setTranslatorFunction: jest.fn(),
            setProjectMetadata: jest.fn(),
            setProjectToken: jest.fn((t) => {
                token = t;
            }),
            scratchStorage: {
                load: jest.fn(() => (token ? Promise.resolve({ data: '{}' }) : Promise.reject([[403]]))),
                AssetType: { Project: 'Project' },
                DataFormat: { JSON: 'json' },
            },
        };
    };

    const flush = () =>
        act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 50));
        });

    const render = (store) =>
        renderWithIntl(
            <Provider store={store}>
                <Composed />
            </Provider>,
        );

    // 読みこみのあいだに通った loadingState をすべて記録する
    const recordLoadingStates = (store) => {
        const seen = [];
        store.subscribe(() => {
            const { loadingState } = store.getState().scratchGui.projectState;
            if (seen[seen.length - 1] !== loadingState) seen.push(loadingState);
        });
        return seen;
    };

    beforeEach(() => {
        fetchProjectInfo.mockReset();
        // 前のテストで使われなかった mockImplementationOnce を残さない
        loadProjectWithChecks.mockReset();
        loadProjectWithChecks.mockImplementation(() => Promise.resolve());
        capturedProps = null;
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('［開く］で作品をトークン付きで 1 回だけ取りに行き、読みこんで、その ID の作品として表示する', async () => {
        fetchProjectInfo.mockResolvedValue({ project_token: 't' });
        const storage = makeStorage();
        const store = makeStore(storage);
        render(store);
        const seen = recordLoadingStates(store);

        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });
        await flush();

        expect(fetchProjectInfo).toHaveBeenCalledWith(expect.any(String), '123456789');
        // ProjectFetcherHOC がトークン無しで取りに行かない（行くと 403 で画面全体がエラーになる）
        expect(storage.scratchStorage.load).toHaveBeenCalledTimes(1);
        expect(seen).not.toContain(LoadingState.FETCHING_WITH_ID);
        expect(seen).not.toContain(LoadingState.ERROR);
        expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
        expect(capturedProps.urlLoaderLoading).toBe(false);
        const { projectState, projectChanged, classroom } = store.getState().scratchGui;
        expect(projectState.loadingState).toBe(LoadingState.SHOWING_WITH_ID);
        expect(projectState.projectId).toBe('123456789');
        expect(projectState.error).toBeNull();
        // 読みこんだばかりの作品は「変更なし」。クラスでは「外から開いた作品」
        expect(projectChanged).toBe(false);
        expect(classroom.projectFromOutside).toBe(true);
    });

    test('読みこみ中に VM が作品の変化を知らせても、読みこみ終わったら「変更なし」にもどす', async () => {
        fetchProjectInfo.mockResolvedValue({ project_token: 't' });
        const storage = makeStorage();
        const store = makeStore(storage);
        loadProjectWithChecks.mockImplementationOnce(() => {
            store.dispatch({ type: 'scratch-gui/project-changed/SET_PROJECT_CHANGED', changed: true });
            return Promise.resolve();
        });
        render(store);

        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });
        await flush();

        expect(store.getState().scratchGui.projectChanged).toBe(false);
    });

    test('読めない作品なら、同じモーダルに失敗の文を出し、いまの作品のまま入力欄を押せるようにもどす', async () => {
        fetchProjectInfo.mockRejectedValue(new Error('boom'));
        const storage = makeStorage();
        const store = makeStore(storage);
        render(store);
        const seen = recordLoadingStates(store);

        const errorCallback = jest.fn();
        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, errorCallback);
        });
        await flush();

        expect(fetchProjectInfo).toHaveBeenCalledTimes(1);
        expect(storage.scratchStorage.load).not.toHaveBeenCalled();
        expect(errorCallback).toHaveBeenCalledTimes(1);
        expect(capturedProps.urlLoaderLoading).toBe(false);
        expect(seen).not.toContain(LoadingState.ERROR);
        const { projectState, classroom } = store.getState().scratchGui;
        expect(projectState.loadingState).toBe(LoadingState.SHOWING_WITHOUT_ID);
        expect(projectState.projectId).toBe('0');
        expect(classroom.projectFromOutside).toBe(false);
    });

    test('読めなかったら、読みこむ前の「変更あり」をそのまま残す', async () => {
        fetchProjectInfo.mockResolvedValue({ project_token: 't' });
        loadProjectWithChecks.mockImplementationOnce(() => Promise.reject(new Error('bad project')));
        // 「変更あり」なので、置きかえてよいかを聞かれる。読みこむほうを選ぶ
        jest.spyOn(window, 'confirm').mockReturnValue(true);
        const storage = makeStorage();
        const store = makeStore(storage, { projectChanged: true });
        render(store);

        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });
        await flush();

        expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
        expect(store.getState().scratchGui.projectChanged).toBe(true);
        expect(store.getState().scratchGui.projectState.loadingState).toBe(LoadingState.SHOWING_WITHOUT_ID);
    });

    // 「コンピューターから読み込む」: SBFileUploaderHOC が作る <input type="file"> にファイルを選んだことにする
    const chooseFile = (startUpload) => {
        act(() => {
            startUpload();
        });
        const input = document.body.querySelector('input[type="file"]');
        const file = new File(['sb3'], 'my-game.sb3');
        act(() => {
            input.onchange({ target: { files: [file] } });
        });
    };

    describe('「コンピューターから読み込む」（#3670）', () => {
        test('URL の HOC が読み込みを取り消さず、読み終わったら ID の無い作品として表示する', async () => {
            const storage = makeStorage();
            const store = makeStore(storage, { projectId: '555', loadingState: LoadingState.SHOWING_WITH_ID });
            render(store);
            const seen = recordLoadingStates(store);

            chooseFile(capturedProps.onStartSelectingFileUpload);
            await flush();

            expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
            // 読む前に「表示中」へもどされない
            expect(seen.slice(seen.indexOf(LoadingState.LOADING_VM_FILE_UPLOAD))).toEqual([
                LoadingState.LOADING_VM_FILE_UPLOAD,
                LoadingState.SHOWING_WITHOUT_ID,
            ]);
            const { projectState, projectChanged } = store.getState().scratchGui;
            expect(projectState.loadingState).toBe(LoadingState.SHOWING_WITHOUT_ID);
            expect(projectState.projectId).toBe('0');
            expect(projectChanged).toBe(false);
            expect(fetchProjectInfo).not.toHaveBeenCalled();
        });

        test('読み込み中に VM が作品の変化を知らせても、読み終わったら「変更なし」にする', async () => {
            const storage = makeStorage();
            const store = makeStore(storage, { projectId: '555', loadingState: LoadingState.SHOWING_WITH_ID });
            loadProjectWithChecks.mockImplementationOnce(() => {
                store.dispatch({ type: 'scratch-gui/project-changed/SET_PROJECT_CHANGED', changed: true });
                return Promise.resolve();
            });
            render(store);

            chooseFile(capturedProps.onStartSelectingFileUpload);
            await flush();

            expect(store.getState().scratchGui.projectChanged).toBe(false);
        });
        // スマホの画面（mobile-gui.jsx）は、gui.jsx の <GUI> の横に引き出し（mobile-drawer.jsx）を置き、
        // 引き出しは自分の SBFileUploaderHOC で読み込む。<GUI> の側の SBFileUploaderHOC には読むファイルが無い
        test('スマホの引き出しから読み込んでも、<GUI> の側が取り消さず、読み終わったら ID の無い作品として表示する', async () => {
            let drawerProps;
            const DrawerChild = (props) => {
                drawerProps = props;
                return <div />;
            };
            const Drawer = SBFileUploaderHOC(DrawerChild);
            const storage = makeStorage();
            const store = makeStore(storage, { projectId: '555', loadingState: LoadingState.SHOWING_WITH_ID });
            renderWithIntl(
                <Provider store={store}>
                    <Composed />
                    <Drawer />
                </Provider>,
            );
            const seen = recordLoadingStates(store);

            chooseFile(drawerProps.onStartSelectingFileUpload);
            await flush();

            expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
            expect(seen.slice(seen.indexOf(LoadingState.LOADING_VM_FILE_UPLOAD))).toEqual([
                LoadingState.LOADING_VM_FILE_UPLOAD,
                LoadingState.SHOWING_WITHOUT_ID,
            ]);
            const { projectState } = store.getState().scratchGui;
            expect(projectState.loadingState).toBe(LoadingState.SHOWING_WITHOUT_ID);
            expect(projectState.projectId).toBe('0');
        });

        // メニューバー（gui.jsx の <GUI> の中）と引き出しは GoogleDriveLoaderHOC を持つ。
        // Google ドライブの読み込みは LOADING_VM_FILE_UPLOAD を使わないので、ほかの入口の読み込みを
        // 「読み終わった」扱いにしてはいけない
        describe('メニューバーの GoogleDriveLoaderHOC と重ねたとき', () => {
            const GoogleDriveLoaderHOC = require('../../../src/containers/google-drive-loader-hoc.jsx').default;
            const MenuBar = GoogleDriveLoaderHOC(() => <div />);
            const GuiWithMenuBar = (props) => (
                <React.Fragment>
                    <RecordingChild {...props} />
                    <MenuBar />
                </React.Fragment>
            );
            const ComposedWithMenuBar = ProjectFetcherHOC(SBFileUploaderHOC(URLLoaderHOC(GuiWithMenuBar)));
            const renderWithMenuBar = (store) =>
                renderWithIntl(
                    <Provider store={store}>
                        <ComposedWithMenuBar />
                    </Provider>,
                );

            test('読み込み中に VM が作品の変化を知らせても、読み終わったら「変更なし」にする', async () => {
                const storage = makeStorage();
                const store = makeStore(storage, { projectId: '555', loadingState: LoadingState.SHOWING_WITH_ID });
                loadProjectWithChecks.mockImplementationOnce(() => {
                    store.dispatch({ type: 'scratch-gui/project-changed/SET_PROJECT_CHANGED', changed: true });
                    return Promise.resolve();
                });
                renderWithMenuBar(store);
                const seen = recordLoadingStates(store);

                chooseFile(capturedProps.onStartSelectingFileUpload);
                await flush();

                expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
                // 読む前に「表示中」へ進められない
                expect(seen.slice(seen.indexOf(LoadingState.LOADING_VM_FILE_UPLOAD))).toEqual([
                    LoadingState.LOADING_VM_FILE_UPLOAD,
                    LoadingState.SHOWING_WITHOUT_ID,
                ]);
                const { projectState, projectChanged } = store.getState().scratchGui;
                expect(projectState.projectId).toBe('0');
                expect(projectChanged).toBe(false);
            });

            test('読めなかったら、前の作品の ID のまま表示にもどる', async () => {
                jest.spyOn(window, 'alert').mockImplementation(() => {});
                const storage = makeStorage();
                const store = makeStore(storage, { projectId: '555', loadingState: LoadingState.SHOWING_WITH_ID });
                loadProjectWithChecks.mockImplementationOnce(() => Promise.reject(new Error('bad project')));
                renderWithMenuBar(store);

                chooseFile(capturedProps.onStartSelectingFileUpload);
                await flush();

                expect(loadProjectWithChecks).toHaveBeenCalledTimes(1);
                const { projectState } = store.getState().scratchGui;
                expect(projectState.loadingState).toBe(LoadingState.SHOWING_WITH_ID);
                expect(projectState.projectId).toBe('555');
            });
        });
    });
});
