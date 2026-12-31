import VM from '@smalruby/scratch-vm';
import { fireEvent } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MenuBar from '../../../src/components/menu-bar/menu-bar';
import PreferenceMenu from '../../../src/components/menu-bar/preference-menu.jsx';
import analytics from '../../../src/lib/analytics';
import { MENU_ITEMS } from '../../../src/lib/menu-item-analytics';
import { PLATFORM } from '../../../src/lib/platform';
import { DEFAULT_MODE } from '../../../src/lib/settings/color-mode';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import { menuInitialState } from '../../../src/reducers/menus';
import { LoadingState } from '../../../src/reducers/project-state';
import { tutorialOnboardingInitialState } from '../../../src/reducers/tutorial-onboarding';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/analytics', () => ({
    __esModule: true,
    default: { event: jest.fn() },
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

// "Save to your computer" downloads after the project is made: the last test clicks it and ends
// before that, and the download would then log after the tests are done.
jest.mock('../../../src/lib/download-blob', () => ({
    __esModule: true,
    default: jest.fn(),
}));

const buildStore = ({ menus = {}, teacherLoggedIn = false, classroomUsed = false, classroom = {} } = {}) =>
    configureStore()({
        locales: { isRtl: false, locale: 'en', messagesByLocale: {} },
        scratchGui: {
            menus: { ...menuInitialState, ...menus },
            projectState: { loadingState: LoadingState.SHOWING_WITH_ID },
            settings: { colorMode: DEFAULT_MODE, theme: 'default', rubyVersion: '2' },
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
            classroom: { className: null, seatNumber: null, teacherLoggedIn, ...classroom },
            alerts: { alertsList: [] },
            restoreDeletion: { deletedItem: '', restoreFun: null },
            vmStatus: { turbo: false },
            textbookLayout: { handyFeatures: false, classroomUsed, backpackHasContents: false },
            projectChanged: false,
            projectTitle: 'Untitled',
        },
        session: {
            session: { user: { username: 'test-user', membership_avatar_badge: null, thumbnailUrl: '' } },
            permissions: { educator: false, student: false },
        },
    });

const aboutItems = [
    { id: 'about', title: 'About Smalruby', onClick: () => {} },
    { id: 'welcome', title: 'Show welcome again', onClick: () => {} },
    { id: 'bugReport', title: 'Report a bug', onClick: () => {} },
    { id: 'feedback', title: 'Feedback', onClick: () => {} },
    { id: 'privacy', title: 'Privacy Policy', onClick: () => {} },
];

const renderMenuBar = (storeOptions, props = {}) =>
    renderWithIntl(
        <Provider store={buildStore(storeOptions)}>
            <MenuBar
                canChangeLanguage
                canCreateCopy
                canManageFiles
                canRemix
                canSave
                onClickAbout={aboutItems}
                onOpenLessonsLibrary={() => {}}
                onOpenClassroomModal={() => {}}
                {...props}
            />
        </Provider>,
    );

// The welcome balloon also sends its own events; only the menu_item ones matter here.
const sentActions = () =>
    analytics.event.mock.calls.map(([event]) => event).filter((event) => event.category === 'menu_item');

const expectSent = (action) => {
    expect(sentActions()).toContainEqual({ category: 'menu_item', action, label: MENU_ITEMS[action] });
};

// The theme submenu only shows when there are two or more themes; check the submenu itself.
const renderThemeMenu = () => {
    const itemsMap = {
        light: { label: { id: 'test.light', defaultMessage: 'Light theme' } },
        dark: { label: { id: 'test.dark', defaultMessage: 'Dark theme' } },
    };
    return renderWithIntl(
        <Provider store={buildStore()}>
            <PreferenceMenu
                analyticsId="settings_theme"
                itemsMap={itemsMap}
                selectedItemKey="light"
                submenuLabel={{ id: 'test.theme', defaultMessage: 'Theme' }}
                onChange={() => {}}
                onRequestOpen={() => {}}
            />
        </Provider>,
    );
};

// The item of a menu: "Remix" is also the label of the remix button outside the menu.
const menuItem = (text) => (view) => view.getAllByText(text).filter((el) => el.closest('li'))[0];
const byText = (text) => (view) => view.getByText(text);
const byTestId = (testId) => (view) => view.container.querySelector(`[data-testid="${testId}"]`);

const helpCase = (action, text) => ({
    action,
    render: () => renderMenuBar({ menus: { aboutMenu: true } }),
    find: byText(text),
});
const fileCase = (action, text) => ({
    action,
    render: () => renderMenuBar({ menus: { fileMenu: true } }),
    find: menuItem(text),
});
const editCase = (action, text) => ({
    action,
    render: () => renderMenuBar({ menus: { editMenu: true } }),
    find: byText(text),
});
const settingsCase = (action, text) => ({
    action,
    render: () => renderMenuBar({ menus: { settingsMenu: true } }),
    find: byText(text),
});
const submenuCase = (action, text) => ({
    action,
    render: () => renderMenuBar({ menus: { settingsMenu: true } }, { canChangeColorMode: true }),
    find: menuItem(text),
});

// How each item of MENU_ITEMS is clicked. Every item has to be here (the last test).
const CLICK_CASES = [
    helpCase('help_tutorials', 'Tutorials'),
    helpCase('help_debug', 'Debug'),
    helpCase('help_bug_report', 'Report a bug'),
    helpCase('help_feedback', 'Feedback'),
    helpCase('help_welcome', 'Show welcome again'),
    helpCase('help_about', 'About Smalruby'),
    helpCase('help_privacy', 'Privacy Policy'),
    helpCase('help_version', /^Version/),
    fileCase('file_new', 'New'),
    fileCase('file_save_now', 'Save now'),
    fileCase('file_save_as_copy', 'Save as a copy'),
    fileCase('file_remix', 'Remix'),
    fileCase('file_load_from_computer', 'Load from your computer'),
    fileCase('file_save_to_computer', 'Save to your computer'),
    fileCase('file_load_from_scratch', 'Load from Scratch'),
    fileCase('file_load_from_google_drive', 'Load from Google Drive'),
    fileCase('file_save_directly_to_google_drive', 'Save directly to Google Drive'),
    fileCase('file_save_copy_to_google_drive', 'Save a copy to Google Drive...'),
    {
        action: 'file_show_on_phone',
        render: () =>
            renderMenuBar({
                menus: { fileMenu: true },
                classroom: { role: 'student', sessionToken: 't', classroomId: 'c1', playShareEnabled: true },
            }),
        find: byTestId('file-menu-play-share'),
    },
    editCase('edit_restore', 'Restore'),
    editCase('edit_turbo_mode', 'Turn on Turbo Mode'),
    editCase('edit_generate_ruby_from_code', 'Generate Ruby from Code'),
    settingsCase('settings_block_display', 'Block Display...'),
    settingsCase('settings_classroom_management', 'Class Management...'),
    settingsCase('settings_handy_features', 'Try the handy features'),
    settingsCase('settings_join_classroom', 'Join a class...'),
    settingsCase('settings_reset_display', 'Reset display settings...'),
    settingsCase('settings_reset_all', 'Reset all settings and records...'),
    {
        action: 'settings_language',
        render: () => renderMenuBar({ menus: { settingsMenu: true, languageMenu: true } }),
        find: byText('日本語'),
    },
    submenuCase('settings_color_mode', 'High Contrast'),
    submenuCase('settings_ruby_version', 'v1'),
    submenuCase('settings_display_mode', 'PC mode'),
    { action: 'settings_theme', render: renderThemeMenu, find: byText('Dark theme') },
    { action: 'lessons_open', render: () => renderMenuBar(), find: byTestId('menu-bar-lessons') },
    {
        action: 'classroom_open',
        render: () => renderMenuBar({ classroomUsed: true }),
        find: byTestId('classroom-menu-button'),
    },
];

const clickCase = ({ render, find }) => {
    const view = render();
    fireEvent.click(find(view));
    return view;
};

beforeEach(() => {
    analytics.event.mockClear();
    jest.spyOn(window, 'alert').mockImplementation(() => {});
});

afterEach(() => {
    window.alert.mockRestore();
});

describe('MenuBar menu item analytics (menu_item)', () => {
    test.each(CLICK_CASES.map((clickCaseOf) => [clickCaseOf.action, clickCaseOf]))(
        'sends %s when the item is clicked',
        (action, clickCaseOf) => {
            clickCase(clickCaseOf);
            expectSent(action);
        },
    );

    test('sends only the action when a language is chosen', () => {
        clickCase(CLICK_CASES.find(({ action }) => action === 'settings_language'));
        // the chosen value is not sent
        expect(sentActions()).toHaveLength(1);
    });

    test('does not send when a submenu is only opened', () => {
        const { getByText } = renderMenuBar({ menus: { settingsMenu: true } }, { canChangeColorMode: true });
        fireEvent.click(getByText('Color Mode'));
        fireEvent.click(getByText('Language'));
        expect(sentActions()).toEqual([]);
    });

    test('does not send while a teacher is logged in', () => {
        const { getByText, container } = renderMenuBar({
            menus: { fileMenu: true },
            teacherLoggedIn: true,
            classroomUsed: true,
        });
        fireEvent.click(getByText('New'));
        fireEvent.click(container.querySelector('[data-testid="menu-bar-lessons"]'));
        fireEvent.click(container.querySelector('[data-testid="classroom-menu-button"]'));
        expect(sentActions()).toEqual([]);
    });

    test('does not send when a menu is only opened', () => {
        const { getByText } = renderMenuBar();
        fireEvent.click(getByText('File'));
        fireEvent.click(getByText('Edit'));
        expect(sentActions()).toEqual([]);
    });

    // Not relying on the tests above: run alone (-t) it clicks every item itself.
    test('clicks every listed item', () => {
        expect(CLICK_CASES.map(({ action }) => action).sort()).toEqual(Object.keys(MENU_ITEMS).sort());
        CLICK_CASES.forEach((clickCaseOf) => {
            analytics.event.mockClear();
            clickCase(clickCaseOf).unmount();
            expectSent(clickCaseOf.action);
        });
    });
});
