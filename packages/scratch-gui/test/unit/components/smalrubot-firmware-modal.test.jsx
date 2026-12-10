/* eslint-env jest */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import SmalrubotFirmwareModal from '../../../src/components/smalrubot-firmware-modal/smalrubot-firmware-modal.jsx';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div data-testid="fake-modal">{children}</div>;
    return FakeModal;
});

describe('SmalrubotFirmwareModal', () => {
    test('the Mac App Store link opens in a new tab with the external link icon', () => {
        const { getByRole } = render(
            <IntlProvider locale="en">
                <SmalrubotFirmwareModal
                    errorMessage=""
                    phase="macSetup"
                    progressPercent={0}
                    statusMessage=""
                    onClose={jest.fn()}
                    onFlash={jest.fn()}
                    onProceedToReady={jest.fn()}
                />
            </IntlProvider>,
        );
        const link = getByRole('link', { name: /Open in Mac App Store/ });
        expect(link).toHaveAttribute('target', '_blank');
        expect(link.querySelector('[data-testid="external-link-icon"]')).toBeInTheDocument();
    });
});
