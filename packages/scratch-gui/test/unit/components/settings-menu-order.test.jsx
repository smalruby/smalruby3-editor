import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import SettingsMenu from '../../../src/components/menu-bar/settings-menu.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

// The order of the settings menu (docs/design-system/textbook-layout.md の「設定のメニューの並び」):
// what students use, then the handy features, then what nobody uses now, and the class management last
// (teachers use it the most, so it stays in the same place at the bottom).

const mockClassroom = { configured: true };
jest.mock('../../../src/lib/classroom-api', () => ({
    __esModule: true,
    default: {},
    isClassroomConfigured: () => mockClassroom.configured,
}));

// Every CSS module maps to one mock in jest; give the divider class a name to look for.
jest.mock('../../../src/components/menu/menu.css', () => ({ menuSection: 'menu-section' }));

// The menu itself opens in a popover; show its children as they are.
jest.mock('../../../src/components/menu-bar/menu-bar-menu.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <ul data-testid="settings-menu-list">{children}</ul>,
}));

jest.mock('../../../src/components/menu-bar/language-menu.jsx', () => ({
    __esModule: true,
    default: ({ className }) => <li className={className} data-testid="language" />,
}));

// The submenus (color mode, display mode, Ruby) are the real PreferenceMenu, so the divider class
// must reach its <li> (a mock that takes className would hide a missing divider).

const buildStore = (textbookLayout) =>
    configureStore()({
        locales: { isRtl: false, locale: 'en', messagesByLocale: { en: {}, ja: {} } },
        scratchGui: {
            vm: { runtime: { targets: [] } },
            settings: { colorMode: 'default', theme: 'standard', rubyVersion: '2' },
            menus: {},
            textbookLayout,
        },
    });

const NAMES = {
    language: 'language',
    'Color Mode': 'color',
    'Display mode': 'display',
    Ruby: 'ruby',
    'settings-join-classroom': 'join',
    'settings-handy-features': 'handy',
    'settings-reset-display': 'reset',
    'settings-classroom-management': 'teacher',
    'settings-block-display': 'blocks',
};

// Each item of the menu, by name, with "---" before an item that starts a section.
const readMenu = (textbookLayout = { handyFeatures: false, classroomUsed: false }) => {
    const { getByTestId } = renderWithIntl(
        <Provider store={buildStore(textbookLayout)}>
            <SettingsMenu
                canChangeColorMode
                canChangeLanguage
                settingsMenuOpen
                onOpenBlockDisplayModal={jest.fn()}
                onRequestClose={jest.fn()}
                onRequestOpen={jest.fn()}
            />
        </Provider>,
    );
    const items = Array.from(getByTestId('settings-menu-list').children);
    return items.flatMap((li, index) => {
        // A submenu is named by its label (the first child of the <li>), not by its items.
        const id =
            li.dataset.testid ||
            li.querySelector('[data-testid]')?.dataset.testid ||
            li.firstElementChild?.textContent;
        const name = NAMES[id] || id || li.textContent;
        const starts = index > 0 && li.className.split(' ').includes('menu-section');
        return starts ? ['---', name] : [name];
    });
};

describe('SettingsMenu order', () => {
    afterEach(() => {
        mockClassroom.configured = true;
    });

    test('puts what students use first and the class management at the bottom', () => {
        expect(readMenu()).toEqual([
            'language',
            'color',
            'display',
            'join',
            '---',
            'handy',
            'reset',
            '---',
            'ruby',
            'blocks',
            '---',
            'teacher',
        ]);
    });

    test('keeps the order with the handy features on and a class used before', () => {
        expect(readMenu({ handyFeatures: true, classroomUsed: true })).toEqual([
            'language',
            'color',
            'display',
            '---',
            'handy',
            'reset',
            '---',
            'ruby',
            'blocks',
            '---',
            'teacher',
        ]);
    });

    test('leaves out the class items when the class is not set up', () => {
        mockClassroom.configured = false;
        expect(readMenu()).toEqual([
            'language',
            'color',
            'display',
            '---',
            'handy',
            'reset',
            '---',
            'ruby',
            'blocks',
        ]);
    });
});
