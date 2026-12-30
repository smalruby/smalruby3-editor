/* eslint-env jest */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ComputerFileAlertText from '../../../src/components/computer-file-alert-text/computer-file-alert-text.jsx';
import ja from '../../../src/locales/ja.js';

const mockUseIsMobileGui = jest.fn();
jest.mock('../../../src/lib/use-is-mobile-gui.js', () => ({
    __esModule: true,
    default: () => mockUseIsMobileGui(),
}));

const renderText = (name) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <ComputerFileAlertText name={name} testId="auto-save-conflict" />
        </IntlProvider>,
    );

describe('ComputerFileAlertText (#4387)', () => {
    test('names the drawer items on the small screen', () => {
        mockUseIsMobileGui.mockReturnValue(true);
        const { getByTestId } = renderText('autoSaveConflict');
        const text = getByTestId('computer-file-alert-auto-save-conflict').textContent;
        expect(text).toContain('「保存」');
        expect(text).toContain('「名前をつけて保存...」');
        expect(text).not.toContain('直ちに保存');
        expect(text).not.toContain('コンピューターに保存する');
    });

    test('keeps the PC menu names on the PC screen', () => {
        mockUseIsMobileGui.mockReturnValue(false);
        const { getByTestId } = renderText('autoSaveConflict');
        expect(getByTestId('computer-file-alert-auto-save-conflict')).toHaveTextContent(
            ja['gui.computerFile.autoSaveConflict'],
        );
    });
});
