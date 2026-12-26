/* eslint-env jest */
// Issue #4888: on an iPad mini held upright (744px) in ja-Hira, the toolbar of the Japanese tab was still 500px in a
// column of 484px after the last step (the narrow spaces): the right half of ⋯ was cut and its center could not be
// pressed. Then 「自動置換」 goes to the ⋯ menu too, as in the Ruby tab (#4881).
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import jaHira from '../../../src/locales/ja-Hira';

// The mock of the CSS modules has no class names
jest.mock('../../../src/components/ruby-toolbar/ruby-toolbar.css', () => ({ modNarrowSpaces: 'modNarrowSpaces' }));

const baseProps = () => ({
    locale: 'ja-Hira',
    onSelectTarget: jest.fn(),
    onDismissBubble: jest.fn(),
    onToggleFurigana: jest.fn(),
    editorRef: null,
    dnclMode: true,
    problemSettingsPatternId: 'example',
    onOpenProblemSettings: jest.fn(),
    onProblemSettingsPlaceChange: jest.fn(),
    onToggleReadMode: jest.fn(),
    readMode: false,
    autoCorrectEnabled: true,
    onToggleAutoCorrect: jest.fn(),
    commandListOpen: true,
    onToggleCommandList: jest.fn(),
});

const toolbarOf = (props) => (
    <IntlProvider locale="ja" messages={jaHira}>
        <RubyToolbar {...props} />
    </IntlProvider>
);

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

describe('ruby-toolbar: 「自動置換」 when the toolbar of the Japanese tab does not fit', () => {
    const OriginalResizeObserver = global.ResizeObserver;
    let clientWidth;
    let observers;

    // 540px without the rules of the problem and the switch of the line numbers, 500px with the narrow spaces
    const contentWidth = (toolbar) =>
        410 +
        (byTestId(toolbar, 'ruby-toolbar-auto-correct') ? 130 : 0) +
        (byTestId(toolbar, 'ruby-toolbar-sprite-search') ? 51 : 0) +
        (byTestId(toolbar, 'ruby-tab-problem-settings') ? 140 : 0) +
        (byTestId(toolbar, 'ruby-toolbar-rules') ? 110 : 0) -
        (toolbar.classList.contains('modNarrowSpaces') ? 40 : 0);

    const resizeTo = (width) => {
        clientWidth = width;
        act(() => observers.forEach((o) => o.callback([])));
    };

    beforeEach(() => {
        clientWidth = 484;
        observers = [];
        global.ResizeObserver = class {
            constructor(callback) {
                this.callback = callback;
            }
            observe() {
                observers.push(this);
            }
            disconnect() {
                observers = observers.filter((o) => o !== this);
            }
        };
        jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? Math.max(contentWidth(this), clientWidth) : 0;
        });
        jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? clientWidth : 0;
        });
    });

    afterEach(() => {
        global.ResizeObserver = OriginalResizeObserver;
        jest.restoreAllMocks();
    });

    test('the switch goes to the menu, under the other parts out of the toolbar, and the toolbar fits', () => {
        const props = baseProps();
        const { container } = render(toolbarOf(props));
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-command-list')).toBeInTheDocument();
        expect(contentWidth(byTestId(container, 'ruby-toolbar'))).toBeLessThanOrEqual(484);

        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        const items = [...container.querySelectorAll('[role="menu"] > *')];
        expect(items.slice(0, 5).map((item) => item.dataset.testid || item.getAttribute('role'))).toEqual([
            'ruby-toolbar-menu-problem-settings',
            'ruby-toolbar-menu-rules',
            'ruby-toolbar-menu-run-counts',
            'ruby-toolbar-menu-auto-correct',
            'separator',
        ]);
        const item = byTestId(container, 'ruby-toolbar-menu-auto-correct');
        expect(item).toHaveAttribute('role', 'switch');
        expect(item).toHaveAttribute('aria-checked', 'true');

        fireEvent.click(item);
        expect(props.onToggleAutoCorrect).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
    });

    test.each([['Enter'], [' ']])('the item of the menu can be reached and toggled with the key %p', (key) => {
        const props = baseProps();
        const { container } = render(toolbarOf(props));
        const more = byTestId(container, 'ruby-toolbar-more-menu');
        fireEvent.click(more);
        const item = byTestId(container, 'ruby-toolbar-menu-auto-correct');
        expect(item).toHaveAttribute('tabindex', '0');

        item.focus();
        fireEvent.keyDown(item, { key });
        if (key === ' ') fireEvent.keyUp(item, { key });
        expect(props.onToggleAutoCorrect).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
        expect(document.activeElement).toBe(more);
    });

    test('the switch comes back first, with its ON / OFF, when the toolbar is wider again', () => {
        const { container } = render(toolbarOf({ ...baseProps(), autoCorrectEnabled: false }));
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeNull();

        resizeTo(500);
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toHaveAttribute('aria-checked', 'false');
        expect(byTestId(container, 'ruby-toolbar')).toHaveClass('modNarrowSpaces');
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeInTheDocument();
    });

    test('the switch stays when the narrow spaces are enough', () => {
        clientWidth = 508;
        const { container } = render(toolbarOf(baseProps()));
        expect(byTestId(container, 'ruby-toolbar')).toHaveClass('modNarrowSpaces');
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
    });

    test('the toolbar is measured with the steps of the tab after moving to the Ruby tab and back', () => {
        const { container, rerender } = render(toolbarOf(baseProps()));
        rerender(toolbarOf({ ...baseProps(), dnclMode: false }));
        // The Ruby tab: the sprite selector, then 「自動置換」. No narrow spaces are needed
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar')).not.toHaveClass('modNarrowSpaces');

        rerender(toolbarOf(baseProps()));
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeNull();
        expect(contentWidth(byTestId(container, 'ruby-toolbar'))).toBeLessThanOrEqual(484);
    });
});
