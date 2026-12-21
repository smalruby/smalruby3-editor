/* eslint-env jest */
// #3659: ようこそのふきだしが、メニューバーの右の「直ちに保存」にかぶって押せなくなる。
// 保存の表示が出ているあいだは、ふきだしを出さない（閉じたことにはしない）。
import VM from '@smalruby/scratch-vm';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MenuBar from '../../../src/components/menu-bar/menu-bar';
import { STORAGE_KEY_DISMISSED } from '../../../src/components/welcome-tooltip/welcome-tooltip.jsx';
import { PLATFORM } from '../../../src/lib/platform';
import { DEFAULT_MODE } from '../../../src/lib/settings/color-mode';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import { menuInitialState } from '../../../src/reducers/menus';
import { LoadingState } from '../../../src/reducers/project-state';
import { saveTargetInitialState } from '../../../src/reducers/save-target';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/classroom-api', () => ({
    __esModule: true,
    default: {},
    isClassroomConfigured: () => false,
}));

// The balloon hides during class hours (textbook layout). The tests pin the
// clock outside class hours, except the one that checks the hiding.
const mockIsClassHours = jest.fn(() => false);
jest.mock('../../../src/lib/class-hours.js', () => ({
    __esModule: true,
    isClassHours: () => mockIsClassHours(),
}));

const buildStore = ({
    saveTarget = saveTargetInitialState,
    isGoogleDriveFile = false,
    projectChanged = false,
} = {}) =>
    configureStore()({
        locales: { isRtl: false, locale: 'en-US' },
        scratchGui: {
            menus: menuInitialState,
            projectState: { loadingState: LoadingState.NOT_LOADED },
            settings: { colorMode: DEFAULT_MODE },
            timeTravel: { year: 'NOW' },
            vm: new VM(),
            platform: { platform: PLATFORM.WEB },
            targets: { editingTarget: 'target-id' },
            rubyCode: { target: null, code: '', modified: false, errors: [], markers: [], fontSize: 16 },
            koshienFile: { extensionLoadCounter: 0, aiSaveStatus: null },
            googleDriveFile: { isGoogleDriveFile },
            meshV2: { domain: null },
            cards: { visible: false, activeDeckId: null, step: 0 },
            tutorialOnboarding: { tutorialSeen: false, rubyTabUsed: false, tooltipDismissed: false },
            lessonMode: lessonModeInitialState,
            classroom: { className: null, seatNumber: null, teacherLoggedIn: false },
            saveTarget,
            projectChanged,
            projectTitle: 'Untitled',
        },
        session: {
            session: { user: { username: 'test-user', membership_avatar_badge: null, thumbnailUrl: '' } },
            permissions: { educator: false, student: false },
        },
    });

const aboutItems = [{ title: 'About Smalruby', onClick: () => {} }];

const renderMenuBar = (storeOptions) =>
    renderWithIntl(
        <Provider store={buildStore(storeOptions)}>
            <MenuBar onClickAbout={aboutItems} />
        </Provider>,
    );

const balloon = (container) => container.querySelector('[data-testid="welcome-tooltip"]');

describe('MenuBar welcome balloon and "Save directly"', () => {
    beforeEach(() => {
        localStorage.clear();
        mockIsClassHours.mockReturnValue(false);
    });

    test('hides the balloon during class hours, so it does not cover what the textbook shows', () => {
        mockIsClassHours.mockReturnValue(true);
        const { container } = renderMenuBar();
        expect(balloon(container)).toBeNull();
    });

    test('shows the balloon when no save status is shown', () => {
        const { container } = renderMenuBar();
        expect(balloon(container)).toBeTruthy();
    });

    test('hides the balloon while "Save directly" for a computer file is shown', () => {
        const { container } = renderMenuBar({
            saveTarget: { ...saveTargetInitialState, kind: 'computer', name: 'a.sb3', dirtyCount: 1 },
        });
        expect(container.querySelector('[data-testid="computer-file-save-directly-button"]')).toBeTruthy();
        expect(balloon(container)).toBeFalsy();
        expect(localStorage.getItem(STORAGE_KEY_DISMISSED)).toBeNull();
    });

    test('hides the balloon while auto save is stopped for want of permission', () => {
        const { container } = renderMenuBar({
            saveTarget: { ...saveTargetInitialState, kind: 'computer', name: 'a.sb3', problem: 'permission' },
        });
        expect(balloon(container)).toBeFalsy();
    });

    test('shows the balloon for a computer file without changes', () => {
        const { container } = renderMenuBar({
            saveTarget: { ...saveTargetInitialState, kind: 'computer', name: 'a.sb3' },
        });
        expect(balloon(container)).toBeTruthy();
    });

    test('hides the balloon while "Save directly" for Google Drive is shown', () => {
        const { container } = renderMenuBar({ isGoogleDriveFile: true, projectChanged: true });
        expect(balloon(container)).toBeFalsy();
    });
});
