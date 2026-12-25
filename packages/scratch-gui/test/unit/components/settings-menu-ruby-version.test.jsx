import { fireEvent } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import SettingsMenu from '../../../src/components/menu-bar/settings-menu.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

// Switching to Ruby v1 while module/class is used is refused with an editor alert (#3120).

jest.mock('../../../src/lib/classroom-api', () => ({
    __esModule: true,
    default: {},
    isClassroomConfigured: () => false,
}));

// The menu itself opens in a popover; show its children as they are.
jest.mock('../../../src/components/menu-bar/menu-bar-menu.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <ul>{children}</ul>,
}));

const chooseV1 = (comments) => {
    const vm = { runtime: { targets: [{ comments }] } };
    const store = configureStore()({
        locales: { isRtl: false, locale: 'en', messagesByLocale: { en: {} } },
        scratchGui: {
            vm,
            settings: { colorMode: 'default', theme: 'standard', rubyVersion: '2' },
            menus: { rubyVersionMenu: true },
            textbookLayout: { handyFeatures: false, classroomUsed: false },
        },
    });
    const onRequestClose = jest.fn();
    const { getByText } = renderWithIntl(
        <Provider store={store}>
            <SettingsMenu
                settingsMenuOpen
                vm={vm}
                onOpenBlockDisplayModal={jest.fn()}
                onRequestClose={onRequestClose}
                onRequestOpen={jest.fn()}
            />
        </Provider>,
    );
    fireEvent.click(getByText(/^v1/));
    return { actions: store.getActions(), onRequestClose };
};

describe('SettingsMenu: switching to Ruby v1', () => {
    test('shows the alert, closes the menu and keeps the version when a class is used', () => {
        const { actions, onRequestClose } = chooseV1({ c1: { text: '@ruby:class:Foo' } });
        expect(actions).toEqual([{ type: 'scratch-gui/alerts/SHOW_ALERT', alertId: 'cannotSwitchToV1' }]);
        expect(onRequestClose).toHaveBeenCalled();
    });

    test('switches without an alert when no v2 feature is used', () => {
        const { actions } = chooseV1({});
        expect(actions.some((a) => a.type === 'scratch-gui/alerts/SHOW_ALERT')).toBe(false);
        expect(actions).toHaveLength(1);
    });
});
