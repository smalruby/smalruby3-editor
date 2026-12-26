/* eslint-env jest */
// Issue #4651: with the switch of the run counts and the trace, the toolbar of the Japanese tab was wider than
// its column on an iPad even after the rules of the problem (#3556) and the switch of the line numbers and the
// rules (#4345) had left it, and ⋯ was hidden under the stage column. The switch of the run counts and the switch
// of the auto-correct go to ⋯ too, until the toolbar fits.
// Issue #5127: the switch of the run counts goes first, so that the parts that were there before it stay where
// they were in the lessons that do not use it.
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import ja from '../../../src/locales/ja';

jest.mock('../../../src/components/ruby-toolbar/target-selector.jsx', () => {
    const TargetSelector = () => <div data-testid="target-selector" />;
    return TargetSelector;
});

const baseProps = () => ({
    locale: 'ja',
    onSelectTarget: jest.fn(),
    onDismissBubble: jest.fn(),
    editorRef: null,
    dnclMode: true,
    problemSettingsPatternId: 'example',
    onOpenProblemSettings: jest.fn(),
    onToggleReadMode: jest.fn(),
    onToggleRunCounts: jest.fn(),
    onToggleAutoCorrect: jest.fn(),
});

const toolbarElement = (props) => (
    <IntlProvider locale="ja" messages={ja}>
        <RubyToolbar {...props} />
    </IntlProvider>
);

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

// The parts that can leave the toolbar, in the order they leave, and their widths
const PARTS = [
    ['ruby-toolbar-run-counts', 162],
    ['ruby-tab-problem-settings', 140],
    ['ruby-toolbar-rules', 135],
    ['ruby-toolbar-auto-correct', 106],
];
const STEP_LINE_WIDTH = 90;
const FIXED_WIDTH = 331;

const partsIn = (container) => PARTS.map(([id]) => id).filter((id) => byTestId(container, id));

describe('ruby-toolbar: the switches of the Japanese tab when the toolbar does not fit', () => {
    const OriginalResizeObserver = global.ResizeObserver;
    const originalMatchMedia = window.matchMedia;
    let clientWidth;
    let observers;

    const contentWidth = (toolbar) =>
        PARTS.reduce((sum, [id, width]) => sum + (byTestId(toolbar, id) ? width : 0), FIXED_WIDTH) +
        (byTestId(toolbar, 'ruby-toolbar-step-line') ? STEP_LINE_WIDTH : 0);

    const resize = (width) => {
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
        window.matchMedia = originalMatchMedia;
        jest.restoreAllMocks();
    });

    // Issue #5127: the columns around the widths where a part leaves. Without the switch of the run counts, the
    // whole toolbar is 712px, and 572px without the rules of the problem
    test.each([
        [508, ['ruby-toolbar-auto-correct']],
        [570, ['ruby-toolbar-auto-correct']],
        [572, ['ruby-toolbar-rules', 'ruby-toolbar-auto-correct']],
        [710, ['ruby-toolbar-rules', 'ruby-toolbar-auto-correct']],
        [712, ['ruby-tab-problem-settings', 'ruby-toolbar-rules', 'ruby-toolbar-auto-correct']],
        [872, ['ruby-tab-problem-settings', 'ruby-toolbar-rules', 'ruby-toolbar-auto-correct']],
        [874, PARTS.map(([id]) => id)],
    ])('in a column of %ipx, the parts that were there before the switch of the run counts stay', (width, parts) => {
        clientWidth = width;
        const { container } = render(toolbarElement({ ...baseProps(), runCountsShown: false }));
        expect(partsIn(container)).toEqual(parts);
    });

    test('only the switch of the run counts is in the menu, over the separator, when the rest fits', () => {
        clientWidth = 800;
        const props = { ...baseProps(), runCountsShown: false };
        const { container } = render(toolbarElement(props));
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-problem-settings')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
        const item = byTestId(container, 'ruby-toolbar-menu-run-counts');
        expect(item.previousElementSibling).toBeNull();
        expect(item.nextElementSibling).toHaveAttribute('role', 'separator');
        fireEvent.click(item);
        expect(props.onToggleRunCounts).toHaveBeenCalledTimes(1);
    });

    test('the switch of the run counts goes to the menu, and toggles there', () => {
        const props = { ...baseProps(), runCountsShown: false };
        const { container } = render(toolbarElement(props));
        expect(partsIn(container)).toEqual(['ruby-toolbar-auto-correct']);

        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
        const item = byTestId(container, 'ruby-toolbar-menu-run-counts');
        expect(item).toHaveTextContent('実行回数とトレース');
        expect(item).toHaveAttribute('role', 'switch');
        expect(item).toHaveAttribute('aria-checked', 'false');
        // The focus stays in the editor
        expect(fireEvent.mouseDown(item)).toBe(false);
        fireEvent.click(item);
        expect(props.onToggleRunCounts).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-run-counts')).toBeNull();
    });

    test('the switch of the auto-correct goes too while 「1 行進める」 is shown, and toggles there', () => {
        const props = { ...baseProps(), runCountsShown: true, autoCorrectEnabled: true, onStepLine: jest.fn() };
        const { container } = render(toolbarElement(props));
        expect(partsIn(container)).toEqual([]);
        // The buttons to run stay
        expect(byTestId(container, 'ruby-toolbar-execute')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-step-line')).toBeInTheDocument();

        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        const items = [...container.querySelectorAll('[role="menu"] [role="switch"]')];
        expect(items.map((e) => e.dataset.testid)).toEqual([
            'ruby-toolbar-menu-rules',
            'ruby-toolbar-menu-run-counts',
            'ruby-toolbar-menu-auto-correct',
        ]);
        expect(items[1]).toHaveAttribute('aria-checked', 'true');
        expect(items[2]).toHaveAttribute('aria-checked', 'true');
        expect(items[2]).toHaveTextContent('自動置換');
        fireEvent.click(items[2]);
        expect(props.onToggleAutoCorrect).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-auto-correct')).toBeNull();
    });

    test.each([
        ['ruby-toolbar-menu-run-counts', 'onToggleRunCounts'],
        ['ruby-toolbar-menu-auto-correct', 'onToggleAutoCorrect'],
    ])('the item %p can be reached and toggled with the keys, and the focus goes back to ⋯', (testId, handler) => {
        const props = { ...baseProps(), onStepLine: jest.fn() };
        const { container } = render(toolbarElement(props));
        const more = byTestId(container, 'ruby-toolbar-more-menu');
        fireEvent.click(more);
        const item = byTestId(container, testId);
        expect(item).toHaveAttribute('tabindex', '0');
        item.focus();
        fireEvent.keyDown(item, { key: 'Enter' });
        expect(props[handler]).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(more);
    });

    test('the parts come back one by one, the last one out first', () => {
        const { container } = render(toolbarElement({ ...baseProps(), onStepLine: jest.fn() }));
        const ids = PARTS.map(([id]) => id);
        expect(partsIn(container)).toEqual([]);
        resize(530);
        expect(partsIn(container)).toEqual(ids.slice(3));
        resize(665);
        expect(partsIn(container)).toEqual(ids.slice(2));
        resize(805);
        expect(partsIn(container)).toEqual(ids.slice(1));
        resize(970);
        expect(partsIn(container)).toEqual(ids);
    });

    // The rules of the problem were already out when 「1 行進める」 came (1180px): the toolbar was measured before
    // they were back in it, and the next part did not leave
    test('the next part leaves too when 「1 行進める」 comes while a part is out', () => {
        clientWidth = 800;
        const props = baseProps();
        const { container, rerender } = render(toolbarElement(props));
        const ids = PARTS.map(([id]) => id);
        expect(partsIn(container)).toEqual(ids.slice(1));
        rerender(toolbarElement({ ...props, onStepLine: jest.fn() }));
        expect(partsIn(container)).toEqual(ids.slice(2));
        rerender(toolbarElement(props));
        expect(partsIn(container)).toEqual(ids.slice(1));
    });

    // Turning the run counts on brings 「1 行進める」, and the switch that was pressed leaves the toolbar
    test('the focus goes to ⋯ when the switch that has it leaves the toolbar', () => {
        clientWidth = 900;
        const props = baseProps();
        const { container, rerender } = render(toolbarElement(props));
        const runCounts = byTestId(container, 'ruby-toolbar-run-counts');
        runCounts.focus();
        rerender(toolbarElement({ ...props, runCountsShown: true, onStepLine: jest.fn() }));
        expect(byTestId(container, 'ruby-toolbar-run-counts')).toBeNull();
        expect(document.activeElement).toBe(byTestId(container, 'ruby-toolbar-more-menu'));
    });

    test('the focus outside the toolbar stays there when a switch leaves the toolbar', () => {
        clientWidth = 900;
        const props = baseProps();
        const { container, rerender } = render(toolbarElement(props));
        rerender(toolbarElement({ ...props, onStepLine: jest.fn() }));
        expect(byTestId(container, 'ruby-toolbar-run-counts')).toBeNull();
        expect(document.activeElement).toBe(document.body);
    });

    // Issue #4671: a small phone held sideways (667x375) has a column of 609px
    describe('on a phone', () => {
        beforeEach(() => {
            window.matchMedia = () => ({
                matches: true,
                addEventListener: () => {},
                removeEventListener: () => {},
            });
        });

        test('the switch of the run counts goes to the menu too when the toolbar does not fit', () => {
            clientWidth = 609;
            const { container } = render(toolbarElement({ ...baseProps(), onStepLine: jest.fn() }));
            expect(partsIn(container)).toEqual(['ruby-toolbar-auto-correct']);
            fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
            expect(byTestId(container, 'ruby-toolbar-menu-run-counts')).toBeInTheDocument();
        });

        test('the switches stay in the toolbar when it fits', () => {
            clientWidth = 786;
            const { container } = render(toolbarElement({ ...baseProps(), onStepLine: jest.fn() }));
            expect(partsIn(container)).toEqual(['ruby-toolbar-rules', 'ruby-toolbar-auto-correct']);
        });
    });

    test('in the Ruby tab, the switch of the auto-correct stays in the toolbar', () => {
        clientWidth = 300;
        const { container } = render(toolbarElement({ ...baseProps(), dnclMode: false }));
        expect(byTestId(container, 'target-selector')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-auto-correct')).toBeInTheDocument();
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(container.querySelector('[role="menu"] [role="switch"]')).toBeNull();
    });
});
