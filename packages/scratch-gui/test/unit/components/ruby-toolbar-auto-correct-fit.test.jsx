/* eslint-env jest */
// Issue #4881: on an iPad held upright (768px), the toolbar of the Ruby tab during a lesson has the switch of the
// list of the commands too, and was still wider than its column without the sprite selector (#4326): ⋯ was cut and
// could not be pressed. When the toolbar still does not fit, 「自動置換」 goes to the ⋯ menu.
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import ja from '../../../src/locales/ja';

const baseProps = () => ({
    locale: 'ja',
    onSelectTarget: jest.fn(),
    onDismissBubble: jest.fn(),
    onToggleFurigana: jest.fn(),
    editorRef: null,
    autoCorrectEnabled: true,
    onToggleAutoCorrect: jest.fn(),
    commandListOpen: true,
    onToggleCommandList: jest.fn(),
});

const toolbarOf = (props) => (
    <IntlProvider locale="ja" messages={ja}>
        <RubyToolbar {...props} />
    </IntlProvider>
);

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

describe('ruby-toolbar: 「自動置換」 when the toolbar of the Ruby tab does not fit', () => {
    const OriginalResizeObserver = global.ResizeObserver;
    let clientWidth;
    let observers;

    // The parts that always stay take 360px, the list of the commands 115px, 「自動置換」 108px and the sprite
    // selector 51px: 583px without the selector during a lesson, in a column of 508px (measured with touch)
    const contentWidth = (toolbar) =>
        360 +
        (byTestId(toolbar, 'ruby-toolbar-command-list') ? 115 : 0) +
        (byTestId(toolbar, 'ruby-toolbar-auto-correct') ? 108 : 0) +
        (byTestId(toolbar, 'ruby-toolbar-sprite-search') ? 51 : 0);

    const resizeTo = (width) => {
        clientWidth = width;
        act(() => observers.forEach((o) => o.callback([])));
    };

    beforeEach(() => {
        clientWidth = 508;
        observers = [];
        global.ResizeObserver = class {
            constructor(callback) {
                this.callback = callback;
                observers.push(this);
            }
            observe() {}
            disconnect() {}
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

    test('the switch goes to the menu when the toolbar still does not fit without the sprite selector', () => {
        const props = baseProps();
        const { container } = render(toolbarOf(props));
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeNull();
        // The hint of a lesson points at the switch of the list of the commands: it stays
        expect(byTestId(container, 'ruby-toolbar-command-list')).toBeInTheDocument();

        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        const item = byTestId(container, 'ruby-toolbar-menu-auto-correct');
        expect(item).toHaveTextContent('自動置換');
        expect(item).toHaveAttribute('role', 'switch');
        expect(item).toHaveAttribute('aria-checked', 'true');

        fireEvent.click(item);
        expect(props.onToggleAutoCorrect).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
    });

    test('the item of the menu shows OFF', () => {
        const { container } = render(toolbarOf({ ...baseProps(), autoCorrectEnabled: false }));
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toHaveAttribute('aria-checked', 'false');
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

    test('the switch stays without a lesson, where the toolbar fits without the sprite selector', () => {
        const { container } = render(toolbarOf({ ...baseProps(), onToggleCommandList: null }));
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
    });

    test('the switch goes to the menu when a lesson starts and comes back when it ends', () => {
        const props = { ...baseProps(), onToggleCommandList: null };
        const { container, rerender } = render(toolbarOf(props));
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
        rerender(toolbarOf(baseProps()));
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeNull();
        rerender(toolbarOf(props));
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
    });

    test('the switch comes back first, then the sprite selector, when the toolbar is wider again', () => {
        const { container } = render(toolbarOf(baseProps()));
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeNull();

        resizeTo(600);
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeNull();

        resizeTo(700);
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeInTheDocument();
    });

    test('「自動置換」 of the Japanese tab stays in the toolbar', () => {
        const { container } = render(
            toolbarOf({ ...baseProps(), dnclMode: true, onToggleReadMode: jest.fn(), readMode: false }),
        );
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
    });
});
