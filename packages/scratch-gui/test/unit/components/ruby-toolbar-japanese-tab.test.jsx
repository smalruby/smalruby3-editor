/* eslint-env jest */
// 日本語はルビータブのモードではなく日本語タブ（docs/dncl/design.md 1 章）。ツールバーには
// 「日本語」ボタンが無く、ふりがな・Ruby の 2 つはルビータブだけに出る。
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import ja from '../../../src/locales/ja';

const renderToolbar = (overrides = {}) => {
    const props = {
        locale: 'ja',
        onSelectTarget: jest.fn(),
        onDismissBubble: jest.fn(),
        onToggleFurigana: jest.fn(),
        editorRef: null,
        ...overrides,
    };
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar {...props} />
        </IntlProvider>,
    );
    return { ...utils, props };
};

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

describe('ruby-toolbar: Japanese is the Japanese tab', () => {
    test('the Ruby tab has the furigana and Ruby buttons and no Japanese button', () => {
        const { container } = renderToolbar();
        expect(byTestId(container, 'ruby-toolbar-mode-furigana')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-mode-ruby')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-mode-dncl')).toBeNull();
    });

    test('the Japanese tab shows neither furigana nor Ruby', () => {
        const { container } = renderToolbar({ dnclMode: true });
        expect(byTestId(container, 'ruby-toolbar-mode-furigana')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-mode-ruby')).toBeNull();
    });

    test('the furigana button only turns furigana on', () => {
        const { container, props } = renderToolbar({ furiganaEnabled: false });
        fireEvent.click(byTestId(container, 'ruby-toolbar-mode-furigana'));
        expect(props.onToggleFurigana).toHaveBeenCalledTimes(1);
    });

    test('the buttons wait while the program is being checked for the Japanese tab', () => {
        const { container } = renderToolbar({ dnclValidating: true });
        expect(byTestId(container, 'ruby-toolbar-mode-furigana')).toBeDisabled();
        expect(byTestId(container, 'ruby-toolbar-mode-ruby')).toBeDisabled();
    });

    // #1731 D104: the rules of the problem sit in the toolbar between 自動置換 and 行番号と罫線,
    // so that 「変える」 gets the whole height of the toolbar.
    test('the Japanese tab shows the rules of the problem in the toolbar', () => {
        const onOpenProblemSettings = jest.fn();
        const { container } = renderToolbar({
            dnclMode: true,
            problemSettingsPatternId: 'example',
            onOpenProblemSettings,
        });
        expect(byTestId(container, 'ruby-tab-problem-settings')).toHaveTextContent('問題の約束: 添字は 0 から');
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeNull();
        fireEvent.click(byTestId(container, 'ruby-tab-problem-settings-change'));
        expect(onOpenProblemSettings).toHaveBeenCalledTimes(1);
    });

    test('the Ruby tab has no rules of the problem', () => {
        const { container } = renderToolbar({ onOpenProblemSettings: jest.fn() });
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
    });
});

// Issue #3556: beside a middle or large stage on a 1024px screen the toolbar does not fit. Then the rules
// leave the toolbar (the green band shows them as letters) and are changed from the first item of ⋯.
describe('ruby-toolbar: the rules of the problem when the toolbar does not fit', () => {
    const OriginalResizeObserver = global.ResizeObserver;
    let widths;

    beforeEach(() => {
        widths = { scrollWidth: 787, clientWidth: 644 };
        global.ResizeObserver = class {
            observe() {}
            disconnect() {}
        };
        jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? widths.scrollWidth : 0;
        });
        jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? widths.clientWidth : 0;
        });
    });

    afterEach(() => {
        global.ResizeObserver = OriginalResizeObserver;
        jest.restoreAllMocks();
    });

    test('the rules leave the toolbar and are changed from the first item of the menu', () => {
        const onOpenProblemSettings = jest.fn();
        const onProblemSettingsPlaceChange = jest.fn();
        const { container } = renderToolbar({
            dnclMode: true,
            problemSettingsPatternId: 'example',
            onOpenProblemSettings,
            onProblemSettingsPlaceChange,
        });
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
        expect(onProblemSettingsPlaceChange).toHaveBeenLastCalledWith(true);

        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        const item = byTestId(container, 'ruby-toolbar-menu-problem-settings');
        expect(item).toHaveTextContent('問題の約束を変える…');
        expect(item.parentElement.firstElementChild).toBe(item);
        fireEvent.click(item);
        expect(onOpenProblemSettings).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-problem-settings')).toBeNull();
    });

    test('the rules stay in the toolbar and out of the menu when the toolbar fits', () => {
        widths = { scrollWidth: 960, clientWidth: 960 };
        const onProblemSettingsPlaceChange = jest.fn();
        const { container } = renderToolbar({
            dnclMode: true,
            problemSettingsPatternId: 'example',
            onOpenProblemSettings: jest.fn(),
            onProblemSettingsPlaceChange,
        });
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();
        expect(onProblemSettingsPlaceChange).not.toHaveBeenCalledWith(true);
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-problem-settings')).toBeNull();
    });

    // The pattern is read from the editor text, so it changes while the student writes. A longer pattern
    // can make the toolbar too wide without resizing it (it is contained), so it is measured again.
    test('the rules leave the toolbar when a longer pattern no longer fits', () => {
        widths = { scrollWidth: 760, clientWidth: 760 };
        const props = {
            locale: 'ja',
            onSelectTarget: jest.fn(),
            onDismissBubble: jest.fn(),
            onToggleFurigana: jest.fn(),
            editorRef: null,
            dnclMode: true,
            problemSettingsPatternId: 'other',
            onOpenProblemSettings: jest.fn(),
            onProblemSettingsPlaceChange: jest.fn(),
        };
        const { container, rerender } = render(
            <IntlProvider locale="ja" messages={ja}>
                <RubyToolbar {...props} />
            </IntlProvider>,
        );
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();

        widths = { scrollWidth: 800, clientWidth: 760 };
        rerender(
            <IntlProvider locale="ja" messages={ja}>
                <RubyToolbar {...props} problemSettingsPatternId="indexFromOne" />
            </IntlProvider>,
        );
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
        expect(props.onProblemSettingsPlaceChange).toHaveBeenLastCalledWith(true);
    });

    test('the Ruby tab never moves the rules of the problem', () => {
        const onProblemSettingsPlaceChange = jest.fn();
        const { container } = renderToolbar({ onProblemSettingsPlaceChange });
        expect(onProblemSettingsPlaceChange).not.toHaveBeenCalledWith(true);
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-problem-settings')).toBeNull();
    });
});
