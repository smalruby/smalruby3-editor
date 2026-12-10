/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import BugReportConsent from '../../../src/components/bug-report-consent/bug-report-consent.jsx';

const renderConsent = (props) =>
    render(
        <IntlProvider locale="en">
            <BugReportConsent {...props} />
        </IntlProvider>,
    );

describe('BugReportConsent', () => {
    test('renders the consent dialog', () => {
        const { queryByTestId } = renderConsent({ onAccept: jest.fn(), onCancel: jest.fn() });
        expect(queryByTestId('bug-report-consent')).toBeInTheDocument();
    });

    test('OK is enabled immediately (no consent checkbox) and calls onAccept', () => {
        const onAccept = jest.fn();
        const { getByTestId, queryByTestId } = renderConsent({ onAccept, onCancel: jest.fn() });

        // The lighter notice has no 18+/guardian-consent checkbox.
        expect(queryByTestId('bug-report-consent-checkbox')).not.toBeInTheDocument();

        const acceptButton = getByTestId('bug-report-consent-accept');
        expect(acceptButton).not.toBeDisabled();
        fireEvent.click(acceptButton);
        expect(onAccept).toHaveBeenCalledTimes(1);
    });

    test('tells that a summary of the description may be published (without personal info)', () => {
        const { getByTestId } = renderConsent({ onAccept: jest.fn(), onCancel: jest.fn() });
        const point = getByTestId('bug-report-consent-point-published');
        expect(point).toHaveTextContent(/summary of your description/i);
        expect(point).toHaveTextContent(/without personal information/i);
        expect(point).toHaveTextContent(/made public/i);
    });

    test('cancel calls onCancel', () => {
        const onCancel = jest.fn();
        const { getByTestId } = renderConsent({ onAccept: jest.fn(), onCancel });
        fireEvent.click(getByTestId('bug-report-consent-cancel'));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    test('the privacy policy link opens in a new tab with the external link icon', () => {
        const { getByRole } = renderConsent({ onAccept: jest.fn(), onCancel: jest.fn() });
        const link = getByRole('link', { name: /privacy/i });
        expect(link).toHaveAttribute('target', '_blank');
        expect(link.querySelector('[data-testid="external-link-icon"]')).toBeInTheDocument();
    });
});
