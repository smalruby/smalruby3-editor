/* eslint-env jest */
import '@testing-library/jest-dom';
import { screen } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ExtensionLibrary from '../../../src/containers/extension-library.jsx';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/libraries/extensions/index.jsx', () => []);
jest.mock('../../../src/containers/extension-library.css', () => ({
    title: 'title',
    showAllExtensionsText: 'show-all-extensions-text',
}));

const store = configureStore()({
    locales: { isRtl: false, locale: 'ja' },
    scratchGui: { extensionFilter: { showAllExtensions: false }, dnclMode: { dnclMode: false } },
});

// On a narrow screen the title and the words of the check box wrap, so that they do not cover each
// other or the back button (extension-library.css). Japanese wraps only at the marks (U+200B).
describe('the header of the screen that chooses an extension', () => {
    test.each([
        ['en', en, ['Choose an Extension'], ['Show all extensions']],
        ['ja', ja, ['拡張機能を', '選ぶ'], ['すべての', '拡張機能を表示']],
        ['ja-Hira', jaHira, ['かくちょう', 'きのうを', 'えらぶ'], ['すべての', 'かくちょうきのうを', 'ひょうじ']],
    ])('can wrap between the phrases in %s, and is named without the marks', (locale, messages, title, label) => {
        renderWithIntl(
            <Provider store={store}>
                <ExtensionLibrary visible vm={{}} />
            </Provider>,
            { locale, messages },
        );
        expect(screen.getByRole('dialog', { name: title.join('') })).toBeInTheDocument();
        expect(screen.getByText(title.join('\u200B'))).toHaveClass('title');
        expect(screen.getByRole('checkbox', { name: label.join('') })).toBeInTheDocument();
        expect(screen.getByText(label.join('\u200B'))).toHaveClass('show-all-extensions-text');
    });
});
