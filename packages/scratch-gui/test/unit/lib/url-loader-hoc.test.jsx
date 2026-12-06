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
        setProjectId: jest.fn(),
        requestProjectUpload: jest.fn(),
        closeUrlLoaderModal: jest.fn(),
        closeFileMenu: jest.fn(),
        openUrlLoaderModal: jest.fn(),
        cancelFileUpload: jest.fn(),
        restorePreviousProjectState: jest.fn(),
        onLoadedProject: jest.fn(),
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
        const { rerender } = renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);

        // Submit sets the pending project id; the load only kicks off once the
        // upload machinery flips isLoadingUpload (componentDidUpdate).
        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, errorCallback);
        });
        rerender(
            <IntlProvider locale="en" messages={{}}>
                <WrappedComponent {...props} isLoadingUpload />
            </IntlProvider>,
        );

        // Flush the async fetch/catch chain.
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        // Recovery must restore the previous project (null → default) ...
        expect(props.restorePreviousProjectState).toHaveBeenCalledWith(null);
        // ... and must NOT go through the load-project state machine, whose
        // FETCHING_WITH_ID failure branch resolves to the fatal ERROR state.
        expect(props.onLoadedProject).not.toHaveBeenCalled();
        // The user still gets a message in the (still-open) modal.
        expect(errorCallback).toHaveBeenCalled();
        // The loading UX must clear once the (failed) load settles (#972).
        expect(capturedProps.urlLoaderLoading).toBe(false);
    });

    test('exposes urlLoaderLoading=true to the modal while a load is in flight (#972)', () => {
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
        const requestProjectUpload = jest.fn();
        const props = makeProps({ requestProjectUpload });
        renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);

        act(() => {
            // Two submits in the same tick, before any re-render — mimics a user
            // hammering "Open"/Enter. The synchronous re-entry guard must drop
            // the second one so vm.loadProject() cannot run twice.
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, jest.fn());
        });

        expect(requestProjectUpload).toHaveBeenCalledTimes(1);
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
            setProjectId: jest.fn(),
            requestProjectUpload: jest.fn(),
            closeUrlLoaderModal: jest.fn(),
            closeFileMenu: jest.fn(),
            openUrlLoaderModal: jest.fn(),
            cancelFileUpload: jest.fn(),
            restorePreviousProjectState: jest.fn(),
            onLoadedProject: jest.fn(),
        };
        const errorCallback = jest.fn();
        const { rerender } = renderWithIntl(<WrappedComponent {...props} isLoadingUpload={false} />);
        act(() => {
            capturedProps.onUrlLoaderSubmit(SCRATCH_URL, errorCallback);
        });
        rerender(
            <IntlProvider locale="en" messages={{}}>
                <WrappedComponent {...props} isLoadingUpload />
            </IntlProvider>,
        );
        await flush();
        return { props, errorCallback };
    };

    test('コースの途中に Studuino モードの作品なら、読みこむ前に聞く。［やめる］なら読みこまず、いまの作品にもどす', async () => {
        const { props, errorCallback } = await run({ mode: 'studuino', courseId: CONTROL_COURSE, answer: false });
        expect(props.onAskStuduinoLoad).toHaveBeenCalledWith({ kind: 'load', courseId: CONTROL_COURSE });
        expect(loadProjectWithChecks).not.toHaveBeenCalled();
        expect(props.restorePreviousProjectState).toHaveBeenCalledWith('0');
        expect(props.onLoadedProject).not.toHaveBeenCalled();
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
        expect(props.onLoadedProject).toHaveBeenCalledWith(LoadingState.SHOWING_WITHOUT_ID, true, true);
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
        expect(outside.props.onLoadedProject).toHaveBeenCalled();
    });
});
