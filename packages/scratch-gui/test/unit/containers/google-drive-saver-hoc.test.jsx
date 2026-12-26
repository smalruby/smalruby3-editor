// === Smalruby: This file is Smalruby-specific (Google Drive saver HOC tests) ===
import VM from '@smalruby/scratch-vm';
import { act } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { combineReducers, createStore } from 'redux';
import configureStore from 'redux-mock-store';
import 'web-audio-test-api';
import GoogleDriveSaverHOC from '../../../src/containers/google-drive-saver-hoc.jsx';
import { setAdminPolicyNoticeHost } from '../../../src/lib/google-admin-policy-notice.js';
import { attachSaveTarget, detachSaveTarget } from '../../../src/lib/save-target.js';
import googleDriveFileReducer from '../../../src/reducers/google-drive-file.js';
import projectChangedReducer, { setProjectChanged } from '../../../src/reducers/project-changed.js';
import saveTargetReducer from '../../../src/reducers/save-target.js';
import textbookLayoutReducer, { setMobileGui } from '../../../src/reducers/textbook-layout.js';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

// Mock google-drive-api module
jest.mock('../../../src/lib/google-drive-api', () => ({
    __esModule: true,
    default: {
        constructor: { isConfigured: () => true },
        uploadFile: jest.fn(),
        updateFile: jest.fn(),
        requestAccessToken: jest.fn(),
    },
}));

// Mock ruby-to-blocks-converter-hoc to pass through
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (Component) => Component);

const googleDriveAPI = require('../../../src/lib/google-drive-api').default;

/**
 * The ids of the editor alerts shown so far.
 * @param {object} mockedStore The redux-mock-store store.
 * @returns {string[]} The alert ids, in order.
 */
const shownAlertIds = (mockedStore) =>
    mockedStore
        .getActions()
        .filter((a) => a.type === 'scratch-gui/alerts/SHOW_ALERT')
        .map((a) => a.alertId);

describe('GoogleDriveSaverHOC', () => {
    const mockStore = configureStore();
    let store;
    let vm;

    afterEach(() => {
        jest.useRealTimers();
        // Keep call counts from leaking into the next test.
        jest.clearAllMocks();
    });

    beforeEach(() => {
        vm = new VM();
        store = mockStore({
            scratchGui: {
                projectState: {
                    loadingState: 'SHOWING_WITHOUT_ID',
                },
                projectChanged: false,
                projectTitle: 'test-project',
                vm: vm,
                googleDriveFile: {
                    fileId: null,
                    fileName: null,
                    folderId: null,
                    isGoogleDriveFile: false,
                },
            },
            locales: {
                locale: 'en',
            },
        });
    });

    test('should update project title when saving copy to Google Drive', async () => {
        googleDriveAPI.uploadFile.mockResolvedValue({ id: 'new-file-id' });

        let capturedOnSaveToGoogleDrive;
        const Component = (props) => {
            capturedOnSaveToGoogleDrive = props.onSaveToGoogleDrive;
            return <div />;
        };
        const WrappedComponent = GoogleDriveSaverHOC(Component);

        renderWithIntl(
            <WrappedComponent
                store={store}
                saveProjectSb3={jest.fn().mockResolvedValue(new ArrayBuffer(8))}
                targetCodeToBlocks={jest.fn().mockResolvedValue({
                    result: true,
                    apply: jest.fn().mockResolvedValue(),
                })}
            />,
        );

        // Call save with a new filename
        await capturedOnSaveToGoogleDrive('new-project-name.sb3', null);

        // Check that SET_PROJECT_TITLE action was dispatched with filename without .sb3
        const actions = store.getActions();
        const setTitleAction = actions.find((a) => a.type === 'projectTitle/SET_PROJECT_TITLE');
        expect(setTitleAction).toBeDefined();
        expect(setTitleAction.title).toBe('new-project-name');
    });

    // #3744: the copy is saved, so the project is unchanged. Without this the
    // flag stays true and the next edit never schedules an auto-save.
    test('should mark the project unchanged after saving a copy to Google Drive', async () => {
        store = mockStore({
            scratchGui: {
                projectState: { loadingState: 'SHOWING_WITHOUT_ID' },
                projectChanged: true,
                projectTitle: 'test-project',
                vm: vm,
                googleDriveFile: { fileId: null, fileName: null, folderId: null, isGoogleDriveFile: false },
            },
            locales: { locale: 'en' },
        });
        googleDriveAPI.uploadFile.mockResolvedValue({ id: 'new-file-id' });

        let capturedOnSaveToGoogleDrive;
        const Component = (props) => {
            capturedOnSaveToGoogleDrive = props.onSaveToGoogleDrive;
            return <div />;
        };
        const WrappedComponent = GoogleDriveSaverHOC(Component);

        renderWithIntl(
            <WrappedComponent
                store={store}
                saveProjectSb3={jest.fn().mockResolvedValue(new ArrayBuffer(8))}
                targetCodeToBlocks={jest.fn().mockResolvedValue({
                    result: true,
                    apply: jest.fn().mockResolvedValue(),
                })}
            />,
        );

        await capturedOnSaveToGoogleDrive('copy.sb3', null);

        const unchangedAction = store
            .getActions()
            .find((a) => a.type === 'scratch-gui/project-changed/SET_PROJECT_CHANGED' && a.changed === false);
        expect(unchangedAction).toBeDefined();
    });

    test('should not mark the project unchanged when saving a copy fails', async () => {
        googleDriveAPI.uploadFile.mockRejectedValueOnce(new Error('network'));

        let capturedOnSaveToGoogleDrive;
        const Component = (props) => {
            capturedOnSaveToGoogleDrive = props.onSaveToGoogleDrive;
            return <div />;
        };
        const WrappedComponent = GoogleDriveSaverHOC(Component);

        renderWithIntl(
            <WrappedComponent
                store={store}
                saveProjectSb3={jest.fn().mockResolvedValue(new ArrayBuffer(8))}
                targetCodeToBlocks={jest.fn().mockResolvedValue({
                    result: true,
                    apply: jest.fn().mockResolvedValue(),
                })}
            />,
        );

        await capturedOnSaveToGoogleDrive('copy.sb3', null);

        expect(shownAlertIds(store)).toEqual(['googleDriveSaveFailed']);

        const unchangedAction = store
            .getActions()
            .find((a) => a.type === 'scratch-gui/project-changed/SET_PROJECT_CHANGED' && a.changed === false);
        expect(unchangedAction).toBeUndefined();
    });

    // #3744: an auto-save timer scheduled before the copy fires after the copy
    // made the project unchanged, so it saves nothing. It must still free the
    // timer slot, or the next edit never schedules an auto-save.
    test('should auto-save the first edit after a copy saved while an auto-save was pending', async () => {
        // The real VM's saveProjectSb3 waits on timers, which are fake here.
        const fakeVm = { saveProjectSb3: jest.fn().mockResolvedValue(new ArrayBuffer(8)) };
        jest.useFakeTimers();
        try {
            const realStore = createStore(
                combineReducers({
                    scratchGui: combineReducers({
                        projectState: (s = { loadingState: 'SHOWING_WITH_ID' }) => s,
                        projectChanged: projectChangedReducer,
                        projectTitle: (s = 'original') => s,
                        vm: (s = fakeVm) => s,
                        googleDriveFile: googleDriveFileReducer,
                    }),
                    locales: (s = { locale: 'en' }) => s,
                }),
                {
                    scratchGui: {
                        googleDriveFile: {
                            fileId: 'original-id',
                            fileName: 'original.sb3',
                            folderId: null,
                            isGoogleDriveFile: true,
                        },
                    },
                },
            );
            googleDriveAPI.uploadFile.mockResolvedValue({ id: 'copy-id' });
            googleDriveAPI.updateFile.mockClear();
            googleDriveAPI.updateFile.mockResolvedValue({});

            let capturedOnSaveToGoogleDrive;
            const Component = (props) => {
                capturedOnSaveToGoogleDrive = props.onSaveToGoogleDrive;
                return <div />;
            };
            const WrappedComponent = GoogleDriveSaverHOC(Component);
            renderWithIntl(
                <WrappedComponent
                    store={realStore}
                    targetCodeToBlocks={jest.fn().mockResolvedValue({
                        result: true,
                        apply: jest.fn().mockResolvedValue(),
                    })}
                />,
            );

            // Edit: an auto-save is scheduled for 30 seconds later.
            act(() => {
                realStore.dispatch(setProjectChanged());
            });
            // Save a copy before the auto-save fires.
            await act(async () => {
                await capturedOnSaveToGoogleDrive('copy.sb3', null);
            });
            expect(realStore.getState().scratchGui.projectChanged).toBe(false);

            // The pending auto-save fires but has nothing to save.
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            expect(googleDriveAPI.updateFile).not.toHaveBeenCalled();

            // The first edit after the copy is auto-saved to the copy.
            act(() => {
                realStore.dispatch(setProjectChanged());
            });
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            expect(googleDriveAPI.updateFile).toHaveBeenCalledWith('copy-id', 'copy.sb3', expect.anything());
        } finally {
            jest.useRealTimers();
        }
    });

    test('should re-authenticate and retry when user clicks save during auth_error', async () => {
        // Setup store with a Google Drive file
        store = mockStore({
            scratchGui: {
                projectState: {
                    loadingState: 'SHOWING_WITHOUT_ID',
                },
                projectChanged: true,
                projectTitle: 'test-project',
                vm: vm,
                googleDriveFile: {
                    fileId: 'existing-file-id',
                    fileName: 'test.sb3',
                    folderId: null,
                    isGoogleDriveFile: true,
                },
            },
            locales: {
                locale: 'en',
            },
        });

        // First call to updateFile throws 401, second succeeds
        const authError = new Error('Unauthorized');
        authError.status = 401;
        googleDriveAPI.updateFile.mockRejectedValueOnce(authError).mockResolvedValueOnce({});
        googleDriveAPI.requestAccessToken.mockResolvedValue();

        let capturedProps;
        const Component = (props) => {
            capturedProps = props;
            return <div />;
        };
        const WrappedComponent = GoogleDriveSaverHOC(Component);

        renderWithIntl(
            <WrappedComponent
                store={store}
                saveProjectSb3={jest.fn().mockResolvedValue(new ArrayBuffer(8))}
                targetCodeToBlocks={jest.fn().mockResolvedValue({
                    result: true,
                    apply: jest.fn().mockResolvedValue(),
                })}
            />,
        );

        // User clicks save directly (isUserInitiated=true)
        await capturedProps.onSaveDirectlyToGoogleDrive(true);

        // Should have called requestAccessToken for re-auth
        expect(googleDriveAPI.requestAccessToken).toHaveBeenCalled();
        // Should have retried updateFile after re-auth
        expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(2);
    });
    describe('Google sign-in errors (#3456)', () => {
        const renderSaver = (googleDriveFile) => {
            store = mockStore({
                scratchGui: {
                    projectState: { loadingState: 'SHOWING_WITHOUT_ID' },
                    projectChanged: false,
                    projectTitle: 'test-project',
                    vm: vm,
                    googleDriveFile,
                },
                locales: { locale: 'en' },
            });
            let capturedProps;
            const Component = (props) => {
                capturedProps = props;
                return <div />;
            };
            const WrappedComponent = GoogleDriveSaverHOC(Component);
            renderWithIntl(
                <WrappedComponent
                    store={store}
                    saveProjectSb3={jest.fn().mockResolvedValue(new ArrayBuffer(8))}
                    targetCodeToBlocks={jest.fn().mockResolvedValue({
                        result: true,
                        apply: jest.fn().mockResolvedValue(),
                    })}
                />,
            );
            return capturedProps;
        };

        const signInError = (code) => {
            const error = new Error(`Authentication failed: ${code}`);
            error.googleAuthError = code;
            return error;
        };

        beforeEach(() => {
            jest.clearAllMocks();
        });

        test('points to the Google account connections page when saving a copy fails with invalid_request', async () => {
            googleDriveAPI.uploadFile.mockRejectedValueOnce(signInError('invalid_request'));
            const props = renderSaver({ fileId: null, fileName: null, folderId: null, isGoogleDriveFile: false });

            await props.onSaveToGoogleDrive('a.sb3', null);

            expect(shownAlertIds(store)).toEqual(['googleAuthOther']);
        });

        test('stays quiet when the user did not allow access', async () => {
            googleDriveAPI.uploadFile.mockRejectedValueOnce(signInError('access_denied'));
            const props = renderSaver({ fileId: null, fileName: null, folderId: null, isGoogleDriveFile: false });

            await props.onSaveToGoogleDrive('a.sb3', null);

            expect(shownAlertIds(store)).toEqual([]);
        });

        test('does not ask for a token again when the sign-in itself failed on save', async () => {
            googleDriveAPI.updateFile.mockRejectedValueOnce(signInError('admin_policy_enforced'));
            const props = renderSaver({
                fileId: 'existing-file-id',
                fileName: 'test.sb3',
                folderId: null,
                isGoogleDriveFile: true,
            });

            await props.onSaveDirectlyToGoogleDrive(true);

            expect(googleDriveAPI.requestAccessToken).not.toHaveBeenCalled();
            expect(shownAlertIds(store)).toEqual(['googleAuthAdminPolicy']);
        });

        const existingFile = {
            fileId: 'existing-file-id',
            fileName: 'test.sb3',
            folderId: null,
            isGoogleDriveFile: true,
        };

        test('shows the save alert when saving directly fails for another reason', async () => {
            googleDriveAPI.updateFile.mockRejectedValueOnce(new Error('Failed to fetch'));

            await renderSaver(existingFile).onSaveDirectlyToGoogleDrive(true);

            expect(shownAlertIds(store)).toEqual(['googleDriveSaveFailed']);
        });

        test('shows the save alert when saving still fails after signing in again', async () => {
            const unauthorized = Object.assign(new Error('expired'), { status: 401 });
            googleDriveAPI.updateFile.mockRejectedValueOnce(unauthorized).mockRejectedValueOnce(new Error('boom'));
            googleDriveAPI.requestAccessToken.mockResolvedValueOnce('token');

            await renderSaver(existingFile).onSaveDirectlyToGoogleDrive(true);

            expect(shownAlertIds(store)).toEqual(['googleDriveSaveFailed']);
        });

        test('closes the earlier save alert when a save succeeds', async () => {
            googleDriveAPI.updateFile.mockResolvedValueOnce({});

            await renderSaver(existingFile).onSaveDirectlyToGoogleDrive(true);

            expect(shownAlertIds(store)).toEqual([]);
            expect(store.getActions()).toContainEqual({
                type: 'scratch-gui/alerts/CLOSE_ALERTS_WITH_ID',
                alertId: 'googleDriveSaveFailed',
            });
        });

        test('opens the notice for teachers when the administrator blocks saving a copy (#3494)', async () => {
            const open = jest.fn();
            const unregister = setAdminPolicyNoticeHost(open);
            googleDriveAPI.uploadFile.mockRejectedValueOnce(signInError('admin_policy_enforced'));
            const props = renderSaver({ fileId: null, fileName: null, folderId: null, isGoogleDriveFile: false });

            await props.onSaveToGoogleDrive('a.sb3', null);
            unregister();

            expect(open).toHaveBeenCalledTimes(1);
            expect(shownAlertIds(store)).toEqual([]);
        });

        test('auto-save does not open the notice for teachers (#3494)', async () => {
            const open = jest.fn();
            const unregister = setAdminPolicyNoticeHost(open);
            googleDriveAPI.updateFile.mockRejectedValueOnce(signInError('admin_policy_enforced'));
            const props = renderSaver({ fileId: 'f', fileName: 'a.sb3', folderId: null, isGoogleDriveFile: true });

            await props.onSaveDirectlyToGoogleDrive(false);
            unregister();

            expect(open).not.toHaveBeenCalled();
        });
    });
    // #3754: a change made while the upload runs is not in the saved data.
    // It must stay an unsaved change (and be auto-saved later), and a pending
    // auto-save must not overwrite the original file while a copy is saved.
    describe('changes made while saving (#3754)', () => {
        let realStore;
        let fakeVm;
        let props;

        const deferred = () => {
            let resolve;
            const promise = new Promise((r) => {
                resolve = r;
            });
            return { promise, resolve };
        };

        // A change the VM reports (blocks, costumes...) once the project shows.
        const edit = () => {
            act(() => {
                fakeVm.emit('PROJECT_CHANGED');
                realStore.dispatch(setProjectChanged());
            });
        };

        const renderWithController = (googleDriveFile) => {
            fakeVm = new EventEmitter();
            fakeVm.runtime = new EventEmitter();
            // The real VM's saveProjectSb3 waits on timers, which are fake here.
            fakeVm.saveProjectSb3 = jest.fn().mockResolvedValue(new ArrayBuffer(8));
            realStore = createStore(
                combineReducers({
                    scratchGui: combineReducers({
                        projectState: (s = { loadingState: 'SHOWING_WITH_ID' }) => s,
                        projectChanged: projectChangedReducer,
                        projectTitle: (s = 'original') => s,
                        vm: (s = fakeVm) => s,
                        googleDriveFile: googleDriveFileReducer,
                        saveTarget: saveTargetReducer,
                    }),
                    locales: (s = { locale: 'en' }) => s,
                }),
                { scratchGui: { googleDriveFile } },
            );
            attachSaveTarget(fakeVm, realStore);
            const Component = (p) => {
                props = p;
                return <div />;
            };
            const WrappedComponent = GoogleDriveSaverHOC(Component);
            renderWithIntl(
                <WrappedComponent
                    store={realStore}
                    targetCodeToBlocks={jest.fn().mockResolvedValue({
                        result: true,
                        apply: jest.fn().mockResolvedValue(),
                    })}
                />,
            );
        };

        const driveFile = {
            fileId: 'original-id',
            fileName: 'original.sb3',
            folderId: null,
            isGoogleDriveFile: true,
        };

        beforeEach(() => {
            jest.useFakeTimers();
        });

        afterEach(() => {
            if (fakeVm) detachSaveTarget(fakeVm);
            jest.useRealTimers();
        });

        test('marks the project unchanged when nothing changed while overwriting', async () => {
            renderWithController(driveFile);
            googleDriveAPI.updateFile.mockResolvedValue({});
            edit();

            await act(async () => {
                await props.onSaveDirectlyToGoogleDrive(true);
            });

            expect(realStore.getState().scratchGui.projectChanged).toBe(false);
        });

        test('keeps a change made while overwriting as unsaved and auto-saves it', async () => {
            renderWithController(driveFile);
            const upload = deferred();
            googleDriveAPI.updateFile.mockReturnValueOnce(upload.promise).mockResolvedValue({});
            edit();

            let saving;
            await act(async () => {
                saving = props.onSaveDirectlyToGoogleDrive(true);
                await Promise.resolve();
            });
            await act(async () => {
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(1);
            // The student changes the project while the upload runs.
            edit();
            await act(async () => {
                upload.resolve({});
                await saving;
            });

            expect(realStore.getState().scratchGui.projectChanged).toBe(true);

            // The change is auto-saved later, without another edit.
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            await act(async () => {
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(2);
            expect(realStore.getState().scratchGui.projectChanged).toBe(false);
        });

        test('keeps a change made while saving a copy as unsaved and auto-saves it to the copy', async () => {
            renderWithController(driveFile);
            const upload = deferred();
            googleDriveAPI.uploadFile.mockReturnValueOnce(upload.promise);
            googleDriveAPI.updateFile.mockResolvedValue({});
            edit();

            let saving;
            await act(async () => {
                saving = props.onSaveToGoogleDrive('copy.sb3', null);
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            expect(googleDriveAPI.uploadFile).toHaveBeenCalledTimes(1);
            edit();
            await act(async () => {
                upload.resolve({ id: 'copy-id' });
                await saving;
            });

            expect(realStore.getState().scratchGui.projectChanged).toBe(true);

            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            await act(async () => {
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(1);
            expect(googleDriveAPI.updateFile).toHaveBeenCalledWith('copy-id', 'copy.sb3', expect.anything());
        });

        test('does not overwrite the original file while a copy is being saved', async () => {
            renderWithController(driveFile);
            const upload = deferred();
            googleDriveAPI.uploadFile.mockReturnValueOnce(upload.promise);
            googleDriveAPI.updateFile.mockResolvedValue({});
            // An auto-save of the original is pending.
            edit();

            let saving;
            await act(async () => {
                saving = props.onSaveToGoogleDrive('copy.sb3', null);
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            // The upload is slow: the auto-save time passes while it runs.
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            await act(async () => {
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            expect(googleDriveAPI.updateFile).not.toHaveBeenCalled();

            await act(async () => {
                upload.resolve({ id: 'copy-id' });
                await saving;
            });
            expect(googleDriveAPI.updateFile).not.toHaveBeenCalledWith(
                'original-id',
                expect.anything(),
                expect.anything(),
            );
        });

        test('does not connect a project loaded while saving a copy to the copy', async () => {
            renderWithController(driveFile);
            const upload = deferred();
            googleDriveAPI.uploadFile.mockReturnValueOnce(upload.promise);
            googleDriveAPI.updateFile.mockResolvedValue({});
            edit();

            let saving;
            await act(async () => {
                saving = props.onSaveToGoogleDrive('copy.sb3', null);
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            // Another project is loaded while the copy is uploaded, and changed.
            act(() => {
                fakeVm.runtime.emit('PROJECT_LOADED');
            });
            edit();
            await act(async () => {
                upload.resolve({ id: 'copy-id' });
                await saving;
            });

            expect(realStore.getState().scratchGui.googleDriveFile.fileId).not.toBe('copy-id');
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
            });
            await act(async () => {
                for (let i = 0; i < 10; i++) await Promise.resolve();
            });
            expect(googleDriveAPI.updateFile).not.toHaveBeenCalled();
        });
    });

    // #3827: on the mobile screen the hidden MenuBar and the MobileDrawer both
    // use this HOC. Only the one for the current screen may auto-save, or the
    // same file is written twice.
    describe('auto-save on the mobile screen (#3827)', () => {
        const flush = async () => {
            for (let i = 0; i < 10; i++) await Promise.resolve();
        };

        let realStore;
        let menuBar;
        let drawer;

        const passAutoSaveTime = async () => {
            await act(async () => {
                jest.advanceTimersByTime(30 * 1000);
                await flush();
            });
        };

        const edit = () => {
            act(() => {
                realStore.dispatch(setProjectChanged());
            });
        };

        const setUp = () => {
            const fakeVm = { saveProjectSb3: jest.fn().mockResolvedValue(new ArrayBuffer(8)) };
            realStore = createStore(
                combineReducers({
                    scratchGui: combineReducers({
                        projectState: (s = { loadingState: 'SHOWING_WITH_ID' }) => s,
                        projectChanged: projectChangedReducer,
                        projectTitle: (s = 'original') => s,
                        vm: (s = fakeVm) => s,
                        googleDriveFile: googleDriveFileReducer,
                        textbookLayout: textbookLayoutReducer,
                    }),
                    locales: (s = { locale: 'en' }) => s,
                }),
                {
                    scratchGui: {
                        googleDriveFile: {
                            fileId: 'original-id',
                            fileName: 'original.sb3',
                            folderId: null,
                            isGoogleDriveFile: true,
                        },
                    },
                },
            );
            const targetCodeToBlocks = jest.fn().mockResolvedValue({
                result: true,
                apply: jest.fn().mockResolvedValue(),
            });
            const MenuBar = GoogleDriveSaverHOC((p) => {
                menuBar = p;
                return <div />;
            });
            const Drawer = GoogleDriveSaverHOC(
                (p) => {
                    drawer = p;
                    return <div />;
                },
                { forMobileGui: true },
            );
            const saverProps = { store: realStore, targetCodeToBlocks };
            return { MenuBar, Drawer, saverProps };
        };

        const renderBoth = ({ mobileGui }) => {
            const { MenuBar, Drawer, saverProps } = setUp();
            realStore.dispatch(setMobileGui(mobileGui));
            renderWithIntl(
                <>
                    <MenuBar {...saverProps} />
                    <Drawer {...saverProps} />
                </>,
            );
        };

        // Like ResponsiveGui and MobileGui: changing the screen makes the whole
        // GUI again, and the mobile screen tells the store in an effect.
        const renderScreen = ({ mobile }) => {
            const { MenuBar, Drawer, saverProps } = setUp();
            const DesktopScreen = () => <MenuBar {...saverProps} />;
            const MobileScreen = () => {
                React.useEffect(() => {
                    realStore.dispatch(setMobileGui(true));
                    return () => realStore.dispatch(setMobileGui(false));
                }, []);
                return (
                    <>
                        <MenuBar {...saverProps} />
                        <Drawer {...saverProps} />
                    </>
                );
            };
            let setMobile;
            const Screen = () => {
                const [isMobile, setIsMobile] = React.useState(mobile);
                setMobile = setIsMobile;
                return isMobile ? <MobileScreen /> : <DesktopScreen />;
            };
            renderWithIntl(<Screen />);
            return (next) => act(() => setMobile(next));
        };

        beforeEach(() => {
            jest.useFakeTimers();
            googleDriveAPI.updateFile.mockResolvedValue({});
        });

        test('writes the file once, from the drawer, when the mobile screen is shown', async () => {
            renderBoth({ mobileGui: true });
            edit();

            await passAutoSaveTime();

            expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(1);
            expect(drawer.googleDriveSaveDirectStatus).toBe('saved');
            expect(menuBar.googleDriveSaveDirectStatus).toBe('idle');
        });

        test('writes the file once, from the menu bar, when the desktop screen is shown', async () => {
            renderBoth({ mobileGui: false });
            edit();

            await passAutoSaveTime();

            expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(1);
            expect(menuBar.googleDriveSaveDirectStatus).toBe('saved');
            expect(drawer.googleDriveSaveDirectStatus).toBe('idle');
        });

        test('saves the waiting change from the drawer after changing to the mobile screen', async () => {
            const changeScreen = renderScreen({ mobile: false });
            edit();
            changeScreen(true);

            await passAutoSaveTime();

            expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(1);
            expect(drawer.googleDriveSaveDirectStatus).toBe('saved');
        });

        test('saves the waiting change from the menu bar after changing to the desktop screen', async () => {
            const changeScreen = renderScreen({ mobile: true });
            edit();
            changeScreen(false);

            await passAutoSaveTime();

            expect(googleDriveAPI.updateFile).toHaveBeenCalledTimes(1);
            expect(menuBar.googleDriveSaveDirectStatus).toBe('saved');
        });

        test('writes nothing after changing the screen without a change', async () => {
            const changeScreen = renderScreen({ mobile: false });
            changeScreen(true);
            changeScreen(false);

            await passAutoSaveTime();

            expect(googleDriveAPI.updateFile).not.toHaveBeenCalled();
        });

        test('does not overwrite the original while the drawer saves a copy', async () => {
            renderBoth({ mobileGui: true });
            let finishUpload;
            googleDriveAPI.uploadFile.mockReturnValueOnce(
                new Promise((resolve) => {
                    finishUpload = resolve;
                }),
            );
            edit();

            let saving;
            await act(async () => {
                saving = drawer.onSaveToGoogleDrive('copy.sb3', null);
                await flush();
            });
            await passAutoSaveTime();
            expect(googleDriveAPI.updateFile).not.toHaveBeenCalled();

            await act(async () => {
                finishUpload({ id: 'copy-id' });
                await saving;
            });
        });
    });
});
