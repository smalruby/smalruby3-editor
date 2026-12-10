/* eslint-env jest */
// The copy step of the AI concierge: the links and buttons that open the AI in a new tab carry the external link icon.
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import GenaiCopyStep from '../../../src/components/genai-concierge/genai-copy-step.jsx';
import en from '../../../src/locales/en';

const renderStep = (overrides = {}) => {
    const props = {
        serviceName: 'Gemini',
        canChangeService: false,
        prompt: 'question',
        parts: 1,
        copied: {},
        notice: null,
        aiOpened: false,
        promptOpen: false,
        onChooseService: jest.fn(),
        onChangeService: jest.fn(),
        onPromptChange: jest.fn(),
        onTogglePrompt: jest.fn(),
        onCopy: jest.fn(),
        onReopen: jest.fn(),
        onSplit: jest.fn(),
        onBack: jest.fn(),
        onNext: jest.fn(),
        ...overrides,
    };
    return render(
        <IntlProvider locale="en" messages={en}>
            <GenaiCopyStep {...props} />
        </IntlProvider>,
    );
};

const icon = (element) => element.querySelector('[data-testid="external-link-icon"]');

describe('GenaiCopyStep — external link icon', () => {
    test('the button that copies and opens the AI carries the icon', () => {
        const { getByTestId } = renderStep();
        const button = getByTestId('genai-copy-open');
        expect(button).toHaveTextContent('Copy and open Gemini');
        expect(icon(button)).toBeInTheDocument();
    });

    test('after the AI was opened the button only copies, so it has no icon', () => {
        const { getByTestId } = renderStep({ aiOpened: true });
        expect(icon(getByTestId('genai-copy-open'))).toBeNull();
    });

    test('the link that opens the AI again carries the icon', () => {
        const { getByTestId } = renderStep({ aiOpened: true });
        const link = getByTestId('genai-reopen');
        expect(link).toHaveTextContent('Open Gemini again');
        expect(icon(link)).toBeInTheDocument();
    });
});
