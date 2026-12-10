/* eslint-env jest */
// 自動置換のスイッチ（Issue #2605）: アイコンだけのボタンでは ON / OFF が見分けられないので、
// 「行番号と罫線」と同じスイッチ（つまみ + ラベル「自動置換」）にする。日本語タブ・ルビータブの両方。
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
        onToggleAutoCorrect: jest.fn(),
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

const autoCorrectSwitch = (container) => container.querySelector('[data-testid="ruby-toolbar-auto-correct"]');

describe.each([
    ['the Ruby tab', false],
    ['the Japanese tab', true],
])('ruby-toolbar: the auto-correct switch in %s', (_name, dnclMode) => {
    test('is a switch named 自動置換', () => {
        const sw = autoCorrectSwitch(renderToolbar({ dnclMode, autoCorrectEnabled: false }).container);
        expect(sw).toHaveAttribute('role', 'switch');
        expect(sw).toHaveAttribute('type', 'button');
        expect(sw).not.toHaveAttribute('aria-pressed');
        expect(sw).toHaveTextContent('自動置換');
    });

    test('aria-checked follows the state', () => {
        const off = autoCorrectSwitch(renderToolbar({ dnclMode, autoCorrectEnabled: false }).container);
        expect(off).toHaveAttribute('aria-checked', 'false');
        expect(off).toHaveAttribute('title', ja['gui.rubyToolbar.autoCorrectOff']);
        const on = autoCorrectSwitch(renderToolbar({ dnclMode, autoCorrectEnabled: true }).container);
        expect(on).toHaveAttribute('aria-checked', 'true');
        expect(on).toHaveAttribute('title', ja['gui.rubyToolbar.autoCorrectOn']);
    });

    test('toggles the auto-correct when pressed', () => {
        const { container, props } = renderToolbar({ dnclMode, autoCorrectEnabled: true });
        fireEvent.click(autoCorrectSwitch(container));
        expect(props.onToggleAutoCorrect).toHaveBeenCalledTimes(1);
        expect(props.onDismissBubble).toHaveBeenCalledTimes(1);
    });
});
