/* eslint-env jest */
import { act, fireEvent, render } from '@testing-library/react';
import PropTypes from 'prop-types';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MobileGui from '../../../src/components/mobile-gui/mobile-gui.jsx';
import { BLOCKS_TAB_INDEX } from '../../../src/reducers/editor-tab.js';

// MobileGui lays the mobile-only parts over the upstream <GUI>: only the side rail, which has the
// button of the backpack, matters here.
jest.mock('../../../src/containers/gui.jsx', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/lib/connected-intl-provider.jsx', () => ({
    __esModule: true,
    default: ({ children }) => children, // eslint-disable-line react/prop-types
}));
jest.mock('../../../src/components/mobile-drawer/mobile-drawer.jsx', () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock('../../../src/components/mobile-mode-notice/mobile-mode-notice.jsx', () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock('../../../src/components/mobile-orientation-gate/mobile-orientation-gate.jsx', () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock('../../../src/components/mobile-paint-toolbar-toggle/mobile-paint-toolbar-toggle.jsx', () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock('../../../src/components/mobile-sprite-panel/mobile-sprite-panel.jsx', () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock('../../../src/components/mobile-gui/use-console-play-view.js', () => ({ useConsolePlayView: () => {} }));

const FakeSideRail = ({ backpackOpen, onSpriteTabActiveChange, onToggleBackpack, spriteTabActive }) => (
    <>
        <button data-testid="backpack-toggle" data-open={String(backpackOpen)} onClick={onToggleBackpack} />
        <button
            data-testid="sprite-tab"
            data-open={String(spriteTabActive)}
            onClick={() => onSpriteTabActiveChange(true)}
        />
    </>
);
FakeSideRail.propTypes = {
    backpackOpen: PropTypes.bool,
    onSpriteTabActiveChange: PropTypes.func,
    onToggleBackpack: PropTypes.func,
    spriteTabActive: PropTypes.bool,
};
jest.mock('../../../src/components/mobile-side-rail/mobile-side-rail.jsx', () => ({
    __esModule: true,
    default: (props) => FakeSideRail(props),
}));

const buildStore = (handyFeatures, lessonMode = {}) =>
    configureStore()({
        scratchGui: {
            editorTab: { activeTabIndex: BLOCKS_TAB_INDEX },
            smalrubyConsole: { visible: false },
            textbookLayout: { handyFeatures },
            mode: { isFullScreen: false },
            lessonMode,
            vm: null,
        },
    });

const ui = (handyFeatures, lessonMode) => (
    <Provider store={buildStore(handyFeatures, lessonMode)}>
        <MobileGui />
    </Provider>
);

const backpackOpen = (view) => view.getByTestId('backpack-toggle').getAttribute('data-open');

describe('MobileGui backpack', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
    });

    test('closes the open backpack when the handy features are turned off', () => {
        const view = render(ui(true));
        fireEvent.click(view.getByTestId('backpack-toggle'));
        expect(backpackOpen(view)).toBe('true');
        expect(document.body.classList.contains('smalruby-mobile-backpack-open')).toBe(true);

        act(() => {
            view.rerender(ui(false));
        });
        expect(backpackOpen(view)).toBe('false');
        expect(document.body.classList.contains('smalruby-mobile-backpack-open')).toBe(false);
        view.unmount();
    });

    test('keeps the backpack open while the handy features stay on', () => {
        const view = render(ui(true));
        fireEvent.click(view.getByTestId('backpack-toggle'));
        act(() => {
            view.rerender(ui(true));
        });
        expect(backpackOpen(view)).toBe('true');
        view.unmount();
    });
});

describe('MobileGui sprite panel', () => {
    test('closes when a lesson asks a line of the program, which the panel would cover (#4944)', () => {
        const spriteOpen = (view) => view.getByTestId('sprite-tab').getAttribute('data-open');
        const view = render(ui(false, { challengeId: 'ruby1-l1-edit-say' }));
        fireEvent.click(view.getByTestId('sprite-tab'));
        expect(spriteOpen(view)).toBe('true');
        act(() => {
            view.rerender(ui(false, { challengeId: 'ruby1-l1-read', partQuizSolved: 0 }));
        });
        expect(spriteOpen(view)).toBe('false');
        view.unmount();
    });
});
