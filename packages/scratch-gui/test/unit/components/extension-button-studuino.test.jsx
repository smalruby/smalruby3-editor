/* eslint-env jest */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ExtensionButton from '../../../src/components/extension-button/extension-button.jsx';
import { ModalFocusContext } from '../../../src/contexts/modal-focus-context.jsx';

const mockFocusContext = { captureFocus: jest.fn(), restoreFocus: jest.fn() };

const renderButton = (props) =>
    render(
        <IntlProvider locale="en">
            <ModalFocusContext.Provider value={mockFocusContext}>
                <ExtensionButton {...props} />
            </ModalFocusContext.Provider>
        </IntlProvider>,
    );

// D13（#2802）: Studuino モードでは使えない拡張機能を足させないよう、［拡張機能を追加］を隠す
describe('ExtensionButton in Studuino mode', () => {
    test('is hidden in Studuino mode', () => {
        const { queryByTestId } = renderButton({ studuinoMode: true });
        expect(queryByTestId('extension-button')).not.toBeInTheDocument();
    });

    test('is shown in the normal mode', () => {
        const { getByTestId } = renderButton({ studuinoMode: false });
        expect(getByTestId('extension-button')).toBeInTheDocument();
    });
});
