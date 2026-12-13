import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent } from '@testing-library/react';
import SmalrubotS1ErrorStep from '../../../src/components/connection-modal/smalrubot-s1-error-step.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

const defaultProps = (overrides = {}) => ({
    onRetry: jest.fn(),
    onBackToInitial: jest.fn(),
    ...overrides,
});

describe('SmalrubotS1ErrorStep component', () => {
    test('renders error message', () => {
        const { container } = renderWithIntl(<SmalrubotS1ErrorStep {...defaultProps()} />);
        // Should mention error/connection failure
        const text = container.textContent.toLowerCase();
        expect(text.includes('error') || text.includes('failed') || text.includes('try')).toBe(true);
    });

    test('calls onRetry when retry button is clicked', () => {
        const onRetry = jest.fn();
        const { getByTestId } = renderWithIntl(
            <SmalrubotS1ErrorStep {...defaultProps({ onRetry })} />,
        );
        fireEvent.click(getByTestId('smalrubot-s1-error-retry'));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    test('calls onBackToInitial when back button is clicked', () => {
        const onBackToInitial = jest.fn();
        const { getByTestId } = renderWithIntl(
            <SmalrubotS1ErrorStep {...defaultProps({ onBackToInitial })} />,
        );
        fireEvent.click(getByTestId('smalrubot-s1-error-back'));
        expect(onBackToInitial).toHaveBeenCalledTimes(1);
    });

    test('shows the hint to ask a teacher when it fails many times', () => {
        const { getByTestId } = renderWithIntl(<SmalrubotS1ErrorStep {...defaultProps()} />);
        expect(getByTestId('smalrubot-s1-error-teacher')).toHaveTextContent(/teacher/i);
        expect(getByTestId('smalrubot-s1-error-teacher')).toHaveTextContent(/firmware/i);
    });

    test('places the teacher hint below the activity area, not beside the message', () => {
        // The activity area is a fixed-height row; a second child there sits beside the message
        const { container, getByTestId } = renderWithIntl(
            <SmalrubotS1ErrorStep {...defaultProps()} />,
        );
        expect(getByTestId('smalrubot-s1-error-teacher').parentElement).toBe(container.firstChild);
    });

    test('shows the teacher link and goes on to flash firmware when clicked', () => {
        const onFlashFirmware = jest.fn();
        const { getByTestId } = renderWithIntl(
            <SmalrubotS1ErrorStep {...defaultProps({ onFlashFirmware })} />,
        );
        const link = getByTestId('smalrubot-s1-error-flash-firmware');
        expect(link).toHaveTextContent('Write firmware (for teachers)');
        fireEvent.click(link);
        expect(onFlashFirmware).toHaveBeenCalledTimes(1);
    });

    test('does not show the teacher link when firmware flash is not supported', () => {
        const { queryByTestId } = renderWithIntl(
            <SmalrubotS1ErrorStep {...defaultProps({ onFlashFirmware: null })} />,
        );
        expect(queryByTestId('smalrubot-s1-error-flash-firmware')).toBeNull();
        expect(queryByTestId('smalrubot-s1-error-teacher')).not.toBeNull();
    });
});
