import VM from '@smalruby/scratch-vm';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MenuBar from '../../../src/components/menu-bar/menu-bar';
import { UpdateNotificationSlot } from '../../../src/components/update-notification/update-notification.jsx';
import { PLATFORM } from '../../../src/lib/platform';
import { DEFAULT_MODE } from '../../../src/lib/settings/color-mode';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import { menuInitialState } from '../../../src/reducers/menus';
import { LoadingState } from '../../../src/reducers/project-state';
import { tutorialOnboardingInitialState } from '../../../src/reducers/tutorial-onboarding';

jest.mock('../../../src/lib/classroom-api', () => ({
    __esModule: true,
    default: {},
    isClassroomConfigured: () => true,
}));

jest.mock('../../../src/containers/classroom-teacher-menu.jsx', () => ({
    __esModule: true,
    default: () => null,
}));

// Capture the callback the menu bar gives to the version checker, so a test can
// tell the menu bar that a newer version was found.
let onUpdateAvailable = null;
jest.mock('../../../src/lib/version-checker', () => ({
    createVersionChecker: (options) => {
        onUpdateAvailable = options.onUpdateAvailable;
        return { start: () => {}, stop: () => {}, check: () => {} };
    },
}));

const UPDATE_TEXT = 'Try the new Smalruby!';

// The notification is held during class hours (textbook layout). The tests pin the
// clock outside class hours, except the one that checks the holding.
const mockIsClassHours = jest.fn(() => false);
jest.mock('../../../src/lib/class-hours.js', () => ({
    __esModule: true,
    isClassHours: () => mockIsClassHours(),
}));

const buildStore = ({ classroom = {}, projectChanged = false } = {}) =>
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
            koshienFile: { extensionLoadCounter: 0, aiSaveStatus: {} },
            googleDriveFile: { isGoogleDriveFile: false },
            meshV2: { domain: null },
            cards: { visible: false, activeDeckId: null, step: 0 },
            tutorialOnboarding: tutorialOnboardingInitialState,
            lessonMode: lessonModeInitialState,
            classroom: { className: null, seatNumber: null, ...classroom },
            projectChanged,
            projectTitle: 'Untitled',
        },
        session: {
            session: { user: { username: 'test-user', membership_avatar_badge: null, thumbnailUrl: '' } },
            permissions: { educator: false, student: false },
        },
    });

// The label is shown in the slot after the tabs (gui.jsx), not in the menu bar.
const ui = (store) => (
    <IntlProvider locale="en" messages={{}}>
        <Provider store={store}>
            <MenuBar />
            <UpdateNotificationSlot />
        </Provider>
    </IntlProvider>
);

const joined = { className: '1年1組', seatNumber: 3 };

const findUpdate = () => {
    act(() => {
        onUpdateAvailable();
    });
};

describe('MenuBar version update notification in a class or while a teacher is logged in', () => {
    beforeEach(() => {
        onUpdateAvailable = null;
        mockIsClassHours.mockReturnValue(false);
    });

    test('does not show the notification during class hours, and shows it after them', () => {
        mockIsClassHours.mockReturnValue(true);
        const { queryByText, rerender } = render(ui(buildStore()));
        findUpdate();
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
        mockIsClassHours.mockReturnValue(false);
        rerender(ui(buildStore({ projectChanged: false })));
        expect(queryByText(UPDATE_TEXT)).toBeTruthy();
    });

    test('shows the notification for a student who is not in a class', () => {
        const { queryByText } = render(ui(buildStore()));
        findUpdate();
        expect(queryByText(UPDATE_TEXT)).toBeTruthy();
    });

    test('does not show the notification while a student is in a class', () => {
        const { queryByText } = render(ui(buildStore({ classroom: joined })));
        findUpdate();
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
    });

    test('shows the held notification after the student leaves the class', () => {
        const { queryByText, rerender } = render(ui(buildStore({ classroom: joined })));
        findUpdate();
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
        rerender(ui(buildStore()));
        expect(queryByText(UPDATE_TEXT)).toBeTruthy();
    });

    test('waits for the save when the student leaves with unsaved changes', () => {
        const { queryByText, rerender } = render(ui(buildStore({ classroom: joined, projectChanged: true })));
        findUpdate();
        rerender(ui(buildStore({ projectChanged: true })));
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
        rerender(ui(buildStore()));
        expect(queryByText(UPDATE_TEXT)).toBeTruthy();
    });

    test('does not show the notification while a teacher is logged in, even in a class', () => {
        const { queryByText } = render(ui(buildStore({ classroom: { ...joined, teacherLoggedIn: true } })));
        findUpdate();
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
    });

    test('does not show the notification while a teacher is logged in, outside a class', () => {
        const { queryByText } = render(ui(buildStore({ classroom: { teacherLoggedIn: true } })));
        findUpdate();
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
    });

    test('hides a shown notification when a teacher logs in, and shows it after the logout', () => {
        const { queryByText, rerender } = render(ui(buildStore()));
        findUpdate();
        expect(queryByText(UPDATE_TEXT)).toBeTruthy();
        rerender(ui(buildStore({ classroom: { teacherLoggedIn: true } })));
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
        rerender(ui(buildStore()));
        expect(queryByText(UPDATE_TEXT)).toBeTruthy();
    });
});

describe('the place of the version update notification', () => {
    beforeEach(() => {
        onUpdateAvailable = null;
        mockIsClassHours.mockReturnValue(false);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('is in the slot after the tabs, so it does not cover the menus', () => {
        const { getByTestId, getByRole } = render(ui(buildStore()));
        findUpdate();
        const label = getByTestId('update-notification');
        expect(getByTestId('update-notification-slot').contains(label)).toBe(true);
        expect(getByRole('banner').contains(label)).toBe(false);
    });

    test('keeps the slot empty when there is no newer version', () => {
        const { getByTestId } = render(ui(buildStore()));
        expect(getByTestId('update-notification-slot').childElementCount).toBe(0);
    });

    test('asks before the reload when the label is pressed, and goes away on cancel', () => {
        const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
        const { getByTestId, queryByTestId } = render(ui(buildStore()));
        findUpdate();
        fireEvent.click(getByTestId('update-notification'));
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(queryByTestId('update-notification')).toBeNull();
    });
});
