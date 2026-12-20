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

const buildStore = ({ menus = {}, teacherLoggedIn = false, classroomUsed = false } = {}) =>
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
            classroom: { className: null, seatNumber: null, teacherLoggedIn },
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
    testedActions.add(action);
    expect(sentActions()).toContainEqual({ category: 'menu_item', action, label: MENU_ITEMS[action] });
};

// Every item of MENU_ITEMS has to be clicked by one of the tests below.
const testedActions = new Set();

// window.confirm of "Put the look back to the start"
beforeEach(() => {
    analytics.event.mockClear();
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    jest.spyOn(window, 'alert').mockImplementation(() => {});
});

afterEach(() => {
    window.confirm.mockRestore();
    window.alert.mockRestore();
});

describe('MenuBar menu item analytics (menu_item)', () => {
    test.each([
        ['help_tutorials', 'Tutorials'],
        ['help_debug', 'Debug'],
        ['help_bug_report', 'Report a bug'],
        ['help_feedback', 'Feedback'],
        ['help_welcome', 'Show welcome again'],
        ['help_about', 'About Smalruby'],
        ['help_privacy', 'Privacy Policy'],
        ['help_version', /^Version/],
    ])('sends %s when the "?" item is clicked', (action, text) => {
        const { getByText } = renderMenuBar({ menus: { aboutMenu: true } });
        fireEvent.click(getByText(text));
        expectSent(action);
    });

    test.each([
        ['file_new', 'New'],
        ['file_save_now', 'Save now'],
        ['file_save_as_copy', 'Save as a copy'],
        ['file_remix', 'Remix'],
        ['file_load_from_computer', 'Load from your computer'],
        ['file_save_to_computer', 'Save to your computer'],
        ['file_load_from_scratch', 'Load from Scratch'],
        ['file_load_from_google_drive', 'Load from Google Drive'],
        ['file_save_directly_to_google_drive', 'Save directly to Google Drive'],
        ['file_save_copy_to_google_drive', 'Save a copy to Google Drive...'],
    ])('sends %s when the file item is clicked', (action, text) => {
        const { getAllByText } = renderMenuBar({ menus: { fileMenu: true } });
        // "Remix" is also the label of the remix button outside the menu; the menu item is an <li>
        const items = getAllByText(text).filter((el) => el.closest('li'));
        fireEvent.click(items[0]);
        expectSent(action);
    });

    test.each([
        ['edit_restore', 'Restore'],
        ['edit_turbo_mode', 'Turn on Turbo Mode'],
        ['edit_generate_ruby_from_code', 'Generate Ruby from Code'],
    ])('sends %s when the edit item is clicked', (action, text) => {
        const { getByText } = renderMenuBar({ menus: { editMenu: true } });
        fireEvent.click(getByText(text));
        expectSent(action);
    });

    test.each([
        ['settings_block_display', 'Block Display...'],
        ['settings_classroom_management', 'Class Management...'],
        ['settings_handy_features', 'Try the handy features'],
        ['settings_join_classroom', 'Join a class...'],
        ['settings_reset_display', 'Put the look back to the start'],
    ])('sends %s when the settings item is clicked', (action, text) => {
        const { getByText } = renderMenuBar({ menus: { settingsMenu: true } });
        fireEvent.click(getByText(text));
        expectSent(action);
    });

    test('sends settings_language when a language is chosen', () => {
        const { getByText } = renderMenuBar({ menus: { settingsMenu: true, languageMenu: true } });
        fireEvent.click(getByText('日本語'));
        expectSent('settings_language');
        // the chosen value is not sent
        expect(sentActions()).toHaveLength(1);
    });

    test.each([
        ['settings_color_mode', 'High Contrast'],
        ['settings_ruby_version', 'v1'],
        ['settings_display_mode', 'PC mode'],
    ])('sends %s when a value of the submenu is chosen', (action, text) => {
        const { getAllByText } = renderMenuBar({ menus: { settingsMenu: true } }, { canChangeColorMode: true });
        fireEvent.click(getAllByText(text).filter((el) => el.closest('li'))[0]);
        expectSent(action);
    });

    test('does not send when a submenu is only opened', () => {
        const { getByText } = renderMenuBar({ menus: { settingsMenu: true } }, { canChangeColorMode: true });
        fireEvent.click(getByText('Color Mode'));
        fireEvent.click(getByText('Language'));
        expect(sentActions()).toEqual([]);
    });

    test('sends lessons_open when the lessons button is clicked', () => {
        const { container } = renderMenuBar();
        fireEvent.click(container.querySelector('[data-testid="menu-bar-lessons"]'));
        expectSent('lessons_open');
    });

    test('sends classroom_open when the class button is clicked', () => {
        const { container } = renderMenuBar({ classroomUsed: true });
        fireEvent.click(container.querySelector('[data-testid="classroom-menu-button"]'));
        expectSent('classroom_open');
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

    // The theme submenu only shows when there are two or more themes; check the submenu itself.
    test('sends settings_theme when a theme is chosen', () => {
        const itemsMap = {
            light: { label: { id: 'test.light', defaultMessage: 'Light theme' } },
            dark: { label: { id: 'test.dark', defaultMessage: 'Dark theme' } },
        };
        const { getByText } = renderWithIntl(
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
        fireEvent.click(getByText('Dark theme'));
        expectSent('settings_theme');
    });

    test('clicks every listed item in the tests above', () => {
        expect([...testedActions].sort()).toEqual(Object.keys(MENU_ITEMS).sort());
    });
});
