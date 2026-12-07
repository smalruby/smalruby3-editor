/* eslint-env jest */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ExternalLinkIcon from '../../../src/components/external-link-icon/external-link-icon.jsx';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';

const renderIcon = (locale, messages) =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <a href="https://example.com/" rel="noopener noreferrer" target="_blank">
                {'Link'}
                <ExternalLinkIcon />
            </a>
        </IntlProvider>,
    );

describe('ExternalLinkIcon', () => {
    test('draws an svg that inherits the text color and is hidden from screen readers', () => {
        const { getByTestId } = renderIcon('en', en);
        const icon = getByTestId('external-link-icon');
        expect(icon.tagName.toLowerCase()).toBe('svg');
        expect(icon).toHaveAttribute('aria-hidden', 'true');
        expect(icon).toHaveAttribute('stroke', 'currentColor');
    });

    test('adds screen reader text that says the link opens in a new tab', () => {
        const { getByRole } = renderIcon('ja', ja);
        expect(getByRole('link')).toHaveTextContent('Link（新しいタブで開きます）');
    });

    test('uses the shared message id (not a classroom one)', () => {
        expect(en['gui.externalLink.newTab']).toBe('(opens in a new tab)');
        expect(en['gui.classroom.externalLink.newTab']).toBeUndefined();
    });
});
