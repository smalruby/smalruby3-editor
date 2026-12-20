/* eslint-env jest */
// 日本語タブのスイッチ「実行回数とトレース」（docs/dncl/design.md の「8. トレースと実行回数」の「出し入れ」）。
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import ja from '../../../src/locales/ja';

jest.mock('../../../src/components/ruby-toolbar/target-selector.jsx', () => {
    const TargetSelector = () => <div data-testid="target-selector" />;
    return TargetSelector;
});

const renderToolbar = (overrides = {}) => {
    const props = {
        locale: 'ja',
        onSelectTarget: jest.fn(),
        onDismissBubble: jest.fn(),
        onToggleReadMode: jest.fn(),
        onToggleRunCounts: jest.fn(),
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

const runCountsSwitch = (container) => container.querySelector('[data-testid="ruby-toolbar-run-counts"]');

describe('ruby-toolbar: the switch of the run counts and the trace', () => {
    test('is shown only in the Japanese tab', () => {
        expect(runCountsSwitch(renderToolbar().container)).toBeNull();
        expect(runCountsSwitch(renderToolbar({ dnclMode: true }).container)).not.toBeNull();
    });

    test('is a switch named by what it shows, right of the switch of the line numbers', () => {
        const { container } = renderToolbar({ dnclMode: true, runCountsShown: false });
        const sw = runCountsSwitch(container);
        expect(sw).toHaveAttribute('role', 'switch');
        expect(sw).toHaveAttribute('aria-checked', 'false');
        expect(sw).toHaveTextContent('実行回数とトレース');
        expect(sw).toHaveAttribute('title', ja['gui.rubyToolbar.runCountsSwitchTitle']);
        const rules = container.querySelector('[data-testid="ruby-toolbar-rules"]');
        // eslint-disable-next-line no-bitwise
        expect(rules.compareDocumentPosition(sw) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test('is on while the counts are shown, and toggles them without taking the focus from the editor', () => {
        const { container, props } = renderToolbar({ dnclMode: true, runCountsShown: true });
        const sw = runCountsSwitch(container);
        expect(sw).toHaveAttribute('aria-checked', 'true');
        expect(fireEvent.mouseDown(sw)).toBe(false);
        fireEvent.click(sw);
        expect(props.onToggleRunCounts).toHaveBeenCalledTimes(1);
    });
});
