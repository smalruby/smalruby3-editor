/* eslint-env jest */
// 日本語タブの「問題の約束」のポップアップと、緑の帯の「変える」（#2606、docs/dncl/README.md）
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ProblemSettingsBandItem from '../../../src/components/problem-settings-modal/problem-settings-band-item.jsx';
import ProblemSettingsModal from '../../../src/components/problem-settings-modal/problem-settings-modal.jsx';
import ja from '../../../src/locales/ja';

jest.mock('../../../src/containers/modal.jsx', () => {
    const PropTypes = require('prop-types');
    const MockModal = ({ children, contentLabel }) => (
        <div data-testid="mock-modal" aria-label={contentLabel}>
            {children}
        </div>
    );
    MockModal.propTypes = { children: PropTypes.node, contentLabel: PropTypes.string };
    return MockModal;
});

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

const renderModal = (overrides = {}) => {
    const props = { currentPatternId: 'example', onDecide: jest.fn(), onRequestClose: jest.fn(), ...overrides };
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <ProblemSettingsModal {...props} />
        </IntlProvider>,
    );
    return { ...utils, props };
};

const radio = (container, id) => byTestId(container, `problem-settings-modal-pattern-${id}`).querySelector('input');

describe('ProblemSettingsModal', () => {
    test('shows the explanation and the two patterns with an example each', () => {
        const { container } = renderModal();
        expect(container).toHaveTextContent('解く問題の約束に合わせて選んでください');
        expect(byTestId(container, 'problem-settings-modal-pattern-example')).toHaveTextContent(
            '例示の形（添字は 0 から）',
        );
        expect(byTestId(container, 'problem-settings-modal-pattern-example')).toHaveTextContent('20');
        expect(byTestId(container, 'problem-settings-modal-pattern-index-from-one')).toHaveTextContent(
            '添字が 1 から始まる問題',
        );
        expect(byTestId(container, 'problem-settings-modal-pattern-index-from-one')).toHaveTextContent('10');
    });

    test('the pattern the program is written by is chosen first', () => {
        const { container } = renderModal({ currentPatternId: 'indexFromOne' });
        expect(radio(container, 'index-from-one')).toBeChecked();
        expect(radio(container, 'example')).not.toBeChecked();
    });

    test('shows the sentences the chosen pattern writes at the top', () => {
        const { container } = renderModal();
        expect(byTestId(container, 'problem-settings-modal-sentences')).toHaveTextContent('何も入りません');
        fireEvent.click(radio(container, 'index-from-one'));
        expect(byTestId(container, 'problem-settings-modal-sentences')).toHaveTextContent(
            '# すべての配列の添字は 1 から始まる。',
        );
        expect(container).toHaveTextContent('ほかのコメントはそのまま残ります。');
    });

    test('deciding tells the chosen pattern', () => {
        const { container, props } = renderModal();
        fireEvent.click(radio(container, 'index-from-one'));
        fireEvent.click(byTestId(container, 'problem-settings-modal-ok'));
        expect(props.onDecide).toHaveBeenCalledWith('indexFromOne');
    });

    test('cancelling changes nothing', () => {
        const { container, props } = renderModal();
        fireEvent.click(radio(container, 'index-from-one'));
        fireEvent.click(byTestId(container, 'problem-settings-modal-cancel'));
        expect(props.onDecide).not.toHaveBeenCalled();
        expect(props.onRequestClose).toHaveBeenCalledTimes(1);
    });

    test('settings that are no pattern have nothing chosen and cannot be decided', () => {
        const { container } = renderModal({ currentPatternId: null });
        expect(radio(container, 'example')).not.toBeChecked();
        expect(radio(container, 'index-from-one')).not.toBeChecked();
        expect(byTestId(container, 'problem-settings-modal-ok')).toBeDisabled();
    });
});

describe('ProblemSettingsBandItem', () => {
    const renderItem = (overrides = {}) => {
        const props = { patternId: 'example', onChange: jest.fn(), ...overrides };
        const utils = render(
            <IntlProvider locale="ja" messages={ja}>
                <ProblemSettingsBandItem {...props} />
            </IntlProvider>,
        );
        return { ...utils, props };
    };

    test.each([
        ['example', '問題の約束: 添字は 0 から'],
        ['indexFromOne', '問題の約束: 添字は 1 から'],
        [null, '問題の約束: そのほか'],
    ])('shows the rules of %s', (patternId, text) => {
        const { container } = renderItem({ patternId });
        expect(byTestId(container, 'ruby-tab-problem-settings')).toHaveTextContent(text);
    });

    test('「変える」 opens the popup', () => {
        const { container, props } = renderItem();
        fireEvent.click(byTestId(container, 'ruby-tab-problem-settings-change'));
        expect(props.onChange).toHaveBeenCalledTimes(1);
    });
});
