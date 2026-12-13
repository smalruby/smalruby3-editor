/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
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

// The Japanese mode writes the console and koshien, so the extension button opens the library as it
// does out of the Japanese mode: the library shows only those two (containers/extension-library.jsx).
describe('ExtensionButton in DNCL mode', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('opens the extension library without a confirm dialog', () => {
        const onExtensionButtonClick = jest.fn();
        jest.spyOn(window, 'confirm').mockReturnValue(false);
        const { getByTestId } = renderButton({ onExtensionButtonClick });
        const button = getByTestId('extension-button');
        fireEvent.click(button);
        expect(window.confirm).not.toHaveBeenCalled();
        expect(onExtensionButtonClick).toHaveBeenCalledTimes(1);
        expect(button.className).not.toMatch(/disabled/i);
    });
});
