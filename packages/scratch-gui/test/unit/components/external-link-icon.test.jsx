/* eslint-env jest */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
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

    test('wraps the icon so that it stays on the same line as the last letter of the link', () => {
        const { getByTestId } = renderIcon('en', en);
        const icon = getByTestId('external-link-icon');
        // The word joiner comes from ::before of this wrapper (CSS), so a flex parent (gap)
        // still gets only one item and the text of the link does not change.
        const wrapper = icon.parentElement;
        expect(wrapper.tagName.toLowerCase()).toBe('span');
        expect(wrapper).toHaveAttribute('aria-hidden', 'true');
        expect(wrapper.childNodes).toHaveLength(1);
        expect(wrapper.parentElement.tagName.toLowerCase()).toBe('a');
    });

    test('puts a word joiner (U+2060) before the icon in the css', () => {
        const css = fs.readFileSync(
            path.join(__dirname, '../../../src/components/external-link-icon/external-link-icon.css'),
            'utf8',
        );
        expect(css).toMatch(/\.external-link-icon-wrapper::before\s*\{[^}]*content:\s*'\\2060';/);
    });

    test('uses the shared message id (not a classroom one)', () => {
        expect(en['gui.externalLink.newTab']).toBe('(opens in a new tab)');
        expect(en['gui.classroom.externalLink.newTab']).toBeUndefined();
    });
});
