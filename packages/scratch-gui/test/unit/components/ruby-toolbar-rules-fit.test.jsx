/* eslint-env jest */
// Issue #4345: on an iPad held upright (768px), the toolbar of the Japanese tab was still wider than its column
// after the rules of the problem had left it (#3556): 「行番号と罫線」 was cut and ⋯ was hidden under the stage
// column. When the toolbar still does not fit, the switch of the line numbers and the rules goes to ⋯ too.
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
    dnclMode: true,
    problemSettingsPatternId: 'example',
    onOpenProblemSettings: jest.fn(),
    onProblemSettingsPlaceChange: jest.fn(),
    onToggleReadMode: jest.fn(),
    readMode: false,
});

const renderToolbar = (props) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar {...props} />
        </IntlProvider>,
    );

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

describe('ruby-toolbar: the switch of the line numbers and the rules when the toolbar of the Japanese tab does not fit', () => {
    const OriginalResizeObserver = global.ResizeObserver;
    let clientWidth;
    let observers;

    // The widths of a 768px iPad held upright: the parts that always stay take 450px, the rules of the problem
    // 140px and the switch of the line numbers and the rules 110px, in a column of 508px
    const contentWidth = (toolbar) =>
        450 +
        (toolbar.querySelector('[data-testid="ruby-tab-problem-settings"]') ? 140 : 0) +
        (toolbar.querySelector('[data-testid="ruby-toolbar-rules"]') ? 110 : 0);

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

    test('the switch goes to the menu when the toolbar still does not fit without the rules of the problem', () => {
        const props = baseProps();
        const { container } = renderToolbar(props);
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-more-menu')).toBeInTheDocument();

        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-problem-settings')).toBeInTheDocument();
        const item = byTestId(container, 'ruby-toolbar-menu-rules');
        expect(item).toHaveTextContent('行番号と罫線');
        // ON / OFF can be seen as in the toolbar
        expect(item).toHaveAttribute('role', 'switch');
        expect(item).toHaveAttribute('aria-checked', 'false');

        fireEvent.click(item);
        expect(props.onToggleReadMode).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });

    // Issue #4445: the item of the menu can be reached with Tab and toggled with Enter / Space, as the switch
    // of the toolbar (a button) can. The focus goes back to ⋯ so that it is not lost when the menu closes
    test.each([['Enter'], [' ']])('the item of the menu can be reached and toggled with the key %p', (key) => {
        const props = baseProps();
        const { container } = renderToolbar(props);
        const more = byTestId(container, 'ruby-toolbar-more-menu');
        fireEvent.click(more);
        const item = byTestId(container, 'ruby-toolbar-menu-rules');
        expect(item).toHaveAttribute('tabindex', '0');

        item.focus();
        expect(document.activeElement).toBe(item);
        fireEvent.keyDown(item, { key });
        // Space toggles at keyup, as a button does
        if (key === ' ') {
            expect(props.onToggleReadMode).not.toHaveBeenCalled();
            fireEvent.keyUp(item, { key });
        }
        expect(props.onToggleReadMode).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
        expect(document.activeElement).toBe(more);
    });

    test('other keys on the item of the menu do nothing', () => {
        const props = baseProps();
        const { container } = renderToolbar(props);
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        const item = byTestId(container, 'ruby-toolbar-menu-rules');
        fireEvent.keyDown(item, { key: 'a' });
        fireEvent.keyUp(item, { key: 'a' });
        fireEvent.keyUp(item, { key: 'Enter' });
        expect(props.onToggleReadMode).not.toHaveBeenCalled();
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeInTheDocument();
    });

    test('the item of the menu shows ON in the read mode', () => {
        const { container } = renderToolbar({ ...baseProps(), readMode: true });
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toHaveAttribute('aria-checked', 'true');
    });

    test('only the rules of the problem leave when the toolbar fits without them', () => {
        clientWidth = 575;
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });

    test('nothing leaves and the menu has no switch when the toolbar fits', () => {
        clientWidth = 960;
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });

    test('the switch comes back first, then the rules of the problem, when the toolbar is wider again', () => {
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeNull();

        clientWidth = 600;
        act(() => observers.forEach((o) => o.callback([])));
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();

        clientWidth = 700;
        act(() => observers.forEach((o) => o.callback([])));
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();
    });

    test('the switch of the Ruby tab is never in the menu', () => {
        const { container } = renderToolbar({ ...baseProps(), dnclMode: false });
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });
});
