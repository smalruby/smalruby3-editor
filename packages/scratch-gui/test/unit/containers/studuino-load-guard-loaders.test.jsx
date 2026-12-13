/* eslint-env jest */
// コースの途中に Studuino モードの作品をファイルから読みこむ入口（#3111）。コンピューターと Google ドライブの両方
import JSZip from 'jszip';
import React from 'react';
import configureStore from 'redux-mock-store';
import GoogleDriveLoaderHOC from '../../../src/containers/google-drive-loader-hoc.jsx';
import SBFileUploaderHOC from '../../../src/lib/sb-file-uploader-hoc.jsx';
import { answerStuduinoLoad } from '../../../src/lib/studuino-load-guard';
import { LoadingState } from '../../../src/reducers/project-state';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/google-drive-api', () => ({
    __esModule: true,
    default: {
        constructor: { isConfigured: () => true },
        initialize: jest.fn(() => Promise.resolve()),
        showPicker: jest.fn(() => Promise.resolve()),
    },
}));

jest.mock('../../../src/lib/project-loader-utils', () => ({
    loadProjectWithChecks: jest.fn(() => Promise.resolve()),
}));

const googleDriveAPI = require('../../../src/lib/google-drive-api').default;
const { loadProjectWithChecks } = require('../../../src/lib/project-loader-utils');

const CONTROL_COURSE = 'jidou-sensor-motor';

const sb3 = (mode) => {
    const zip = new JSZip();
    zip.file(
        'project.json',
        JSON.stringify({ targets: [], extensionStorage: { smalrubotS1: { version: 1, mode, ports: {} } } }),
    );
    return zip.generateAsync({ type: 'arraybuffer' });
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 50));
const waitUntil = async (check) => {
    for (let i = 0; i < 100 && !check(); i++) {
        await flush();
    }
};

const types = (store) => store.getActions().map((a) => a.type.split('/').pop());

const stateFor = (lessonMode) => ({
    scratchGui: {
        lessonMode,
        projectState: { loadingState: LoadingState.SHOWING_WITHOUT_ID },
        projectChanged: false,
        projectTitle: 'いまの作品',
        test: { isTest: true },
        vm: {},
    },
    locales: { locale: 'ja' },
});

const IN_COURSE = { courseId: CONTROL_COURSE, challengeId: 'ctrl-l1-blink', pendingChallengeId: null };

afterEach(() => {
    answerStuduinoLoad(false);
    jest.clearAllMocks();
});

describe('コンピューターから読みこむ（sb-file-uploader-hoc）', () => {
    const renderUploader = (lessonMode, { projectChanged = false } = {}) => {
        const store = configureStore()({
            ...stateFor(lessonMode),
            scratchGui: { ...stateFor(lessonMode).scratchGui, projectChanged },
        });
        const requestProjectUpload = jest.fn();
        const clearGoogleDriveFile = jest.fn();
        const closeFileMenu = jest.fn();
        const Inner = ({ onStartSelectingFileUpload }) => {
            React.useEffect(() => {
                onStartSelectingFileUpload();
            }, []); // eslint-disable-line react-hooks/exhaustive-deps
            return <div />;
        };
        const Wrapped = SBFileUploaderHOC(Inner);
        renderWithIntl(
            <Wrapped
                cancelFileUpload={jest.fn()}
                clearGoogleDriveFile={clearGoogleDriveFile}
                closeFileMenu={closeFileMenu}
                requestProjectUpload={requestProjectUpload}
                store={store}
                userOwnsProject={false}
            />,
        );
        return { store, requestProjectUpload, clearGoogleDriveFile, closeFileMenu };
    };

    const chooseFile = async (mode) => {
        const input = document.querySelector('input[type="file"]');
        const file = new File([await sb3(mode)], 'robot.sb3');
        Object.defineProperty(input, 'files', { value: [file] });
        input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    test('コースの途中に Studuino モードの作品なら聞き、やめると読みこまない', async () => {
        const { store, requestProjectUpload, clearGoogleDriveFile, closeFileMenu } = renderUploader(IN_COURSE);
        await chooseFile('studuino');
        await waitUntil(() => types(store).includes('OPEN_LESSON_GUARD'));
        expect(store.getActions()[0].guard).toEqual({ kind: 'load', courseId: CONTROL_COURSE });
        expect(closeFileMenu).toHaveBeenCalled();
        expect(requestProjectUpload).not.toHaveBeenCalled();

        answerStuduinoLoad(false);
        await waitUntil(() => !document.querySelector('input[type="file"]'));
        expect(document.querySelector('input[type="file"]')).toBeNull();
        expect(requestProjectUpload).not.toHaveBeenCalled();
        // Google ドライブとの結び付きも消さない
        expect(clearGoogleDriveFile).not.toHaveBeenCalled();
    });

    test('「作品を置きかえますか」を先に聞き、やめたらレッスンの確かめは出さない', async () => {
        const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
        try {
            const { store, requestProjectUpload } = renderUploader(IN_COURSE, { projectChanged: true });
            await chooseFile('studuino');
            await flush();
            await flush();
            expect(confirmSpy).toHaveBeenCalled();
            expect(types(store)).not.toContain('OPEN_LESSON_GUARD');
            expect(requestProjectUpload).not.toHaveBeenCalled();
        } finally {
            confirmSpy.mockRestore();
        }
    });

    test('レッスンをおえて開くと、ふだんどおり読みこむ', async () => {
        const { store, requestProjectUpload } = renderUploader(IN_COURSE);
        await chooseFile('studuino');
        await waitUntil(() => types(store).includes('OPEN_LESSON_GUARD'));
        answerStuduinoLoad(true);
        await waitUntil(() => requestProjectUpload.mock.calls.length > 0);
        expect(requestProjectUpload).toHaveBeenCalled();
    });

    test('コースの途中でも、通常モードの作品は聞かずに読みこむ', async () => {
        const { store, requestProjectUpload } = renderUploader(IN_COURSE);
        await chooseFile('normal');
        await waitUntil(() => requestProjectUpload.mock.calls.length > 0);
        expect(requestProjectUpload).toHaveBeenCalled();
        expect(types(store)).not.toContain('OPEN_LESSON_GUARD');
    });
});

describe('Google ドライブから読みこむ（google-drive-loader-hoc）', () => {
    const renderLoader = (lessonMode) => {
        const store = configureStore()(stateFor(lessonMode));
        let open;
        const Inner = ({ onStartSelectingGoogleDrive }) => {
            open = onStartSelectingGoogleDrive;
            return <div />;
        };
        const Wrapped = GoogleDriveLoaderHOC(Inner);
        renderWithIntl(<Wrapped store={store} />);
        open();
        const pick = googleDriveAPI.showPicker.mock.calls[0][0];
        return { store, pick };
    };

    const pickFile = async (pick, mode) => {
        pick({ selected: true, fileName: 'robot.sb3' });
        pick({ success: true, fileId: 'f1', fileName: 'robot.sb3', fileData: await sb3(mode) });
    };

    test('コースの途中に Studuino モードの作品なら聞き、やめると読みこまずに題名をもどす', async () => {
        const { store, pick } = renderLoader(IN_COURSE);
        await pickFile(pick, 'studuino');
        await waitUntil(() => types(store).includes('OPEN_LESSON_GUARD'));
        expect(loadProjectWithChecks).not.toHaveBeenCalled();

        answerStuduinoLoad(false);
        await waitUntil(() => store.getActions().some((a) => a.title === 'いまの作品'));
        expect(loadProjectWithChecks).not.toHaveBeenCalled();
    });

    test('レッスンをおえて開くと読みこむ', async () => {
        const { store, pick } = renderLoader(IN_COURSE);
        await pickFile(pick, 'studuino');
        await waitUntil(() => types(store).includes('OPEN_LESSON_GUARD'));
        answerStuduinoLoad(true);
        await waitUntil(() => loadProjectWithChecks.mock.calls.length > 0);
        expect(loadProjectWithChecks).toHaveBeenCalled();
    });

    test('コースの外なら聞かずに読みこむ', async () => {
        const { store, pick } = renderLoader({ courseId: null, challengeId: null, pendingChallengeId: null });
        await pickFile(pick, 'studuino');
        await waitUntil(() => loadProjectWithChecks.mock.calls.length > 0);
        expect(loadProjectWithChecks).toHaveBeenCalled();
        expect(types(store)).not.toContain('OPEN_LESSON_GUARD');
    });
});
