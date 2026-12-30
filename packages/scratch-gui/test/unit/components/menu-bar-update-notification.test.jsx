import VM from '@smalruby/scratch-vm';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MenuBar from '../../../src/components/menu-bar/menu-bar';
import { UpdateNotificationSlot } from '../../../src/components/update-notification/update-notification.jsx';
import { askConfirm } from '../../../src/lib/confirm-dialog';
import { PLATFORM } from '../../../src/lib/platform';
import { DEFAULT_MODE } from '../../../src/lib/settings/color-mode';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import { menuInitialState } from '../../../src/reducers/menus';
import { LoadingState } from '../../../src/reducers/project-state';
import { tutorialOnboardingInitialState } from '../../../src/reducers/tutorial-onboarding';

jest.mock('../../../src/lib/confirm-dialog', () => ({ askConfirm: jest.fn() }));

// The class names of CSS modules are empty in jest
jest.mock('../../../src/components/update-notification/update-notification.css', () => ({
    label: 'label',
    menuOpen: 'menuOpen',
    slot: 'slot',
}));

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
const mockCheck = jest.fn();
jest.mock('../../../src/lib/version-checker', () => ({
    createVersionChecker: (options) => {
        onUpdateAvailable = options.onUpdateAvailable;
        return { start: () => {}, stop: () => {}, check: () => mockCheck() };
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

const buildStore = ({ classroom = {}, menus = {}, projectChanged = false } = {}) =>
    configureStore()({
        locales: { isRtl: false, locale: 'en-US' },
        scratchGui: {
            menus: { ...menuInitialState, ...menus },
            projectState: { loadingState: LoadingState.NOT_LOADED },
            settings: { colorMode: DEFAULT_MODE },
            timeTravel: { year: 'NOW' },
            vm: new VM(),
            platform: { platform: PLATFORM.WEB },
            targets: { editingTarget: 'target-id' },
            rubyCode: { target: null, code: '', modified: false, errors: [], markers: [], fontSize: 16 },
            restoreDeletion: { deletedItem: '', restoreFun: null },
            vmStatus: { turbo: false },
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

    test.each(['editMenu', 'fileMenu', 'settingsMenu'])(
        'marks the notification while the %s is open, so that it does not cover the menu (#5521)',
        (menu) => {
            const { getByTestId } = render(ui(buildStore({ menus: { [menu]: true } })));
            findUpdate();
            expect(getByTestId('update-notification').className).toMatch(/menuOpen/);
        },
    );

    test('does not mark the notification while no menu is open (#5521)', () => {
        const { getByTestId } = render(ui(buildStore()));
        findUpdate();
        expect(getByTestId('update-notification').className).not.toMatch(/menuOpen/);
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

describe('MenuBar version update notification: the question before the reload (#3118)', () => {
    beforeEach(() => {
        onUpdateAvailable = null;
        mockIsClassHours.mockReturnValue(false);
        mockCheck.mockClear();
        askConfirm.mockReset();
        window.confirm = jest.fn(() => true);
        window.onbeforeunload = () => 'leaving';
    });

    afterEach(() => {
        jest.useRealTimers();
        window.onbeforeunload = null;
    });

    test('"Later" hides the notification, reloads nothing and checks again after 1 hour', async () => {
        jest.useFakeTimers();
        askConfirm.mockResolvedValue(false);
        const { getByText, queryByText } = render(ui(buildStore()));
        findUpdate();
        await act(async () => fireEvent.click(getByText(UPDATE_TEXT)));
        expect(askConfirm.mock.calls[0][0]).toMatchObject({
            confirm: { id: 'gui.menuBar.updateConfirm.confirm' },
            cancel: { id: 'gui.menuBar.updateConfirm.later' },
        });
        expect(window.confirm).not.toHaveBeenCalled();
        expect(queryByText(UPDATE_TEXT)).toBeFalsy();
        expect(window.onbeforeunload).not.toBeNull();
        expect(mockCheck).not.toHaveBeenCalled();
        jest.advanceTimersByTime(60 * 60 * 1000);
        expect(mockCheck).toHaveBeenCalledTimes(1);
    });

    test('keeps the notification until the answer, and "Reload" leaves without the question of the browser', async () => {
        // jsdom の location.reload は差しかえられず「未実装」の誤りを出すだけなので、呼んだことはその誤りで見る
        const notImplemented = jest.spyOn(console, 'error').mockImplementation(() => {});
        let answer;
        askConfirm.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
        const { getByText } = render(ui(buildStore()));
        findUpdate();
        fireEvent.click(getByText(UPDATE_TEXT));
        expect(getByText(UPDATE_TEXT)).toBeTruthy();
        expect(window.onbeforeunload).not.toBeNull();
        notImplemented.mockClear();
        await act(async () => answer(true));
        expect(window.onbeforeunload).toBeNull();
        expect(notImplemented.mock.calls.map(([e]) => String((e && e.message) || e)).join()).toMatch(/navigation/);
        notImplemented.mockRestore();
    });
});

describe('the place of the version update notification', () => {
    beforeEach(() => {
        onUpdateAvailable = null;
        mockIsClassHours.mockReturnValue(false);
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
});
