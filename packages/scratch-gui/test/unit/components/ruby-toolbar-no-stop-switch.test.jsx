/* eslint-env jest */
// There is no switch 「違反で停止」 (Issue #4432): a run started on the Ruby tab or the Japanese tab
// always stops at a violation, and a run started on the Code tab goes on. The toolbar and its more
// menu (⋯) have nothing to turn it off with, on the Ruby tab nor on the Japanese tab.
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

const renderToolbar = (overrides = {}) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar
                locale="ja"
                onSelectTarget={jest.fn()}
                editorRef={null}
                stopOnViolation
                onToggleStopOnViolation={jest.fn()}
                {...overrides}
            />
        </IntlProvider>,
    );

const SWITCHES =
    '[data-testid="ruby-toolbar-stop-on-violation"], [data-testid="ruby-toolbar-menu-stop-on-violation"]';

describe('ruby-toolbar: no switch of the stop mode', () => {
    test.each([
        ['the Ruby tab', {}],
        ['the Japanese tab', { dnclMode: true }],
    ])('%s has it neither in the toolbar nor in the more menu', (_name, props) => {
        const { container } = renderToolbar(props);
        expect(container.querySelector(SWITCHES)).toBeNull();
        fireEvent.click(container.querySelector('[data-testid="ruby-toolbar-more-menu"]'));
        expect(container.querySelector(SWITCHES)).toBeNull();
        expect(container).not.toHaveTextContent('違反で停止');
    });

    test('the words of the switch are gone', () => {
        expect(ja['gui.rubyToolbar.stopOnViolation']).toBeUndefined();
        expect(ja['gui.rubyToolbar.stopOnViolationTitle']).toBeUndefined();
    });
});
