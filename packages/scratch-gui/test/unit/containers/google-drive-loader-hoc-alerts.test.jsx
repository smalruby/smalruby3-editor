/**
 * Failures while loading from Google Drive are editor alerts, not the browser's alert (#3120).
 */
import React from 'react';
import configureStore from 'redux-mock-store';
import GoogleDriveLoaderHOC from '../../../src/containers/google-drive-loader-hoc.jsx';
import { setAdminPolicyNoticeHost } from '../../../src/lib/google-admin-policy-notice';
import { LoadingState } from '../../../src/reducers/project-state';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

const mockConfig = { configured: true };
jest.mock('../../../src/lib/google-drive-api', () => ({
    __esModule: true,
    default: {
        constructor: { isConfigured: () => mockConfig.configured },
        initialize: jest.fn(() => Promise.resolve()),
        showPicker: jest.fn(() => Promise.resolve()),
    },
}));

const googleDriveAPI = require('../../../src/lib/google-drive-api').default;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const renderLoader = (vm = {}) => {
    const store = configureStore()({
        scratchGui: {
            lessonMode: { courseId: null, challengeId: null, pendingChallengeId: null },
            projectState: { loadingState: LoadingState.SHOWING_WITHOUT_ID },
            projectTitle: 'x',
            vm,
        },
        locales: { locale: 'en' },
    });
    let received;
    const Inner = (props) => {
        received = props;
        return <div />;
    };
    const Wrapped = GoogleDriveLoaderHOC(Inner);
    renderWithIntl(<Wrapped store={store} />);
    const alertActions = (type) =>
        store
            .getActions()
            .filter((a) => a.type === `scratch-gui/alerts/${type}`)
            .map((a) => a.alertId);
    return {
        props: received,
        shown: () => alertActions('SHOW_ALERT'),
        closed: () => alertActions('CLOSE_ALERTS_WITH_ID'),
    };
};

const vmLoading = ({ mesh = false, loadProject = jest.fn(() => Promise.resolve()) } = {}) => ({
    toJSON: () => '{}',
    hasMeshV1Project: () => Promise.resolve(mesh),
    loadProject,
});

const PICKED = { success: true, fileId: 'f', fileName: 'a.sb3', fileData: new ArrayBuffer(1) };

describe('GoogleDriveLoaderHOC alerts', () => {
    beforeEach(() => {
        mockConfig.configured = true;
        googleDriveAPI.showPicker.mockClear();
    });

    test('Google Drive is not configured', () => {
        mockConfig.configured = false;
        const { props, shown } = renderLoader();
        props.onStartSelectingGoogleDrive();
        expect(shown()).toEqual(['googleDriveNotConfigured']);
        expect(googleDriveAPI.showPicker).not.toHaveBeenCalled();
    });

    test('the picker could not be opened', async () => {
        googleDriveAPI.showPicker.mockRejectedValueOnce(new Error('Failed to fetch'));
        const { props, shown } = renderLoader();
        props.onStartSelectingGoogleDrive();
        await flush();
        expect(shown()).toEqual(['googleDriveOpenFailed']);
    });

    test('the Google sign-in failed', async () => {
        googleDriveAPI.showPicker.mockRejectedValueOnce(
            Object.assign(new Error('x'), { googleAuthError: 'admin_policy_enforced' }),
        );
        const { props, shown } = renderLoader();
        props.onStartSelectingGoogleDrive();
        await flush();
        expect(shown()).toEqual(['googleAuthAdminPolicy']);
    });

    test('the notice for teachers opens instead of the alert when it is on the page (#3494)', async () => {
        const open = jest.fn();
        const removeHost = setAdminPolicyNoticeHost(open);
        googleDriveAPI.showPicker.mockRejectedValueOnce(
            Object.assign(new Error('x'), { googleAuthError: 'admin_policy_enforced' }),
        );
        const { props, shown } = renderLoader();
        props.onStartSelectingGoogleDrive();
        await flush();
        removeHost();
        expect(open).toHaveBeenCalledTimes(1);
        expect(shown()).toEqual([]);
    });

    test.each([
        ['a download error', { error: 'Failed to download file: x' }, 'googleDriveDownloadFailed'],
        ['a file that is not .sb3', { error: 'Invalid file type.', invalidFile: true }, 'googleDriveInvalidFile'],
    ])('the picker reports %s', (_name, result, alertId) => {
        const { props, shown } = renderLoader();
        props.onStartSelectingGoogleDrive();
        googleDriveAPI.showPicker.mock.calls[0][0](result);
        expect(shown()).toEqual([alertId]);
    });

    test('the downloaded project could not be loaded', async () => {
        const loadProject = jest.fn().mockRejectedValueOnce(new Error('broken')).mockResolvedValue();
        const { props, shown } = renderLoader(vmLoading({ loadProject }));
        props.onStartSelectingGoogleDrive();
        googleDriveAPI.showPicker.mock.calls[0][0](PICKED);
        await flush();
        expect(shown()).toEqual(['googleDriveInvalidFile']);
    });

    test('a mesh v1 project shows the migration notice, and a loaded project closes the old alerts', async () => {
        const { props, shown, closed } = renderLoader(vmLoading({ mesh: true }));
        props.onStartSelectingGoogleDrive();
        googleDriveAPI.showPicker.mock.calls[0][0](PICKED);
        await flush();
        expect(shown()).toEqual(['meshV1AutoMigrated']);
        expect(closed()).toContain('googleDriveDownloadFailed');
    });
});
