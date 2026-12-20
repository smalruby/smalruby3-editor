import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import SettingsMenu from '../../../src/components/menu-bar/settings-menu.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

// The order of the settings menu (docs/design-system/textbook-layout.md の「設定のメニューの並び」):
// what students use, then the handy features, then what teachers use, then what nobody uses now.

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

jest.mock('../../../src/components/menu-bar/preference-menu.jsx', () => ({
    __esModule: true,
    default: ({ analyticsId, className }) => <li className={className} data-testid={analyticsId} />,
}));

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
    settings_color_mode: 'color',
    settings_display_mode: 'display',
    'settings-join-classroom': 'join',
    'settings-handy-features': 'handy',
    'settings-reset-display': 'reset',
    'settings-classroom-management': 'teacher',
    settings_ruby_version: 'ruby',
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
        const id = li.dataset.testid || li.querySelector('[data-testid]')?.dataset.testid;
        const name = NAMES[id] || id || li.textContent;
        const starts = index > 0 && li.className.split(' ').includes('menu-section');
        return starts ? ['---', name] : [name];
    });
};

describe('SettingsMenu order', () => {
    afterEach(() => {
        mockClassroom.configured = true;
    });

    test('puts what students use first and what nobody uses now last', () => {
        expect(readMenu()).toEqual([
            'language',
            'color',
            'display',
            'join',
            '---',
            'handy',
            'reset',
            '---',
            'teacher',
            '---',
            'ruby',
            'blocks',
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
            'teacher',
            '---',
            'ruby',
            'blocks',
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
