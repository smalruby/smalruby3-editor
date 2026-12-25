/* eslint-env jest */
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import SmalrubotFirmwareModal from '../../../src/containers/smalrubot-firmware-modal.jsx';
import { FirmwareFlasher } from '../../../src/lib/smalrubot-firmware-flasher';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div data-testid="fake-modal">{children}</div>;
    return FakeModal;
});

jest.mock('../../../src/lib/smalrubot-firmware-flasher', () => {
    // The write never ends here: the tests look only at what happens before the port is opened.
    const flashDefaultFirmware = jest.fn(() => new Promise(() => {}));
    return {
        FirmwareFlasher: jest.fn(() => ({ flashDefaultFirmware })),
        isMacOS: () => false,
    };
});

const flashDefaultFirmware = () => new FirmwareFlasher().flashDefaultFirmware;

const renderModal = (vm) => {
    const store = createStore(() => ({ scratchGui: { vm } }));
    return render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <SmalrubotFirmwareModal />
            </IntlProvider>
        </Provider>,
    );
};

afterEach(() => {
    cleanup();
    flashDefaultFirmware().mockClear();
});

// The firmware is written to the same port as the normal mode ("connect and run") opens: the port of the normal
// mode is closed after the port is chosen and before it is opened (#4539).
describe('SmalrubotFirmwareModal (container)', () => {
    test('closes the port of the normal mode before the firmware is written (#4539)', async () => {
        const ext = { isPortOpen: jest.fn(() => true), closePort: jest.fn(() => Promise.resolve()) };
        renderModal({ runtime: { peripheralExtensions: { smalrubotS1: ext } } });
        fireEvent.click(screen.getByTestId('smalrubot-firmware-flash-button'));
        const flash = flashDefaultFirmware();
        expect(flash).toHaveBeenCalledTimes(1);
        // it is not closed before the port is chosen (requestPort needs the click)
        expect(ext.closePort).not.toHaveBeenCalled();
        const options = flash.mock.calls[0][2];
        await options.beforeOpen();
        expect(ext.closePort).toHaveBeenCalledTimes(1);
    });

    test('works without the extension (not loaded)', async () => {
        renderModal({ runtime: { peripheralExtensions: {} } });
        fireEvent.click(screen.getByTestId('smalrubot-firmware-flash-button'));
        const options = flashDefaultFirmware().mock.calls[0][2];
        await expect(options.beforeOpen()).resolves.toBeUndefined();
    });
});
