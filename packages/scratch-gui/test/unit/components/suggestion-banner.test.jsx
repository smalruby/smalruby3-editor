/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import SuggestionBanner from '../../../src/components/classroom-modal/suggestion-banner.jsx';

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

describe('SuggestionBanner (#3020)', () => {
    test('shows the heading, the text and the main action', () => {
        const onAction = jest.fn();
        render(
            <SuggestionBanner actionLabel="Publish" heading="Recommended" testId="banner" onAction={onAction}>
                {'Teachers can use it.'}
            </SuggestionBanner>,
        );
        const banner = byTestId('banner');
        expect(banner).toHaveAttribute('data-kind', 'suggestion');
        expect(banner.textContent).toContain('Recommended');
        expect(banner.textContent).toContain('Teachers can use it.');
        fireEvent.click(byTestId('banner-action'));
        expect(onAction).toHaveBeenCalled();
        expect(byTestId('banner-later')).not.toBeInTheDocument();
    });

    test('has［あとで］only when onLater is given', () => {
        const onLater = jest.fn();
        render(
            <SuggestionBanner
                actionLabel="Publish"
                heading="Recommended"
                laterLabel="Later"
                testId="banner"
                onAction={jest.fn()}
                onLater={onLater}
            />,
        );
        fireEvent.click(byTestId('banner-later'));
        expect(onLater).toHaveBeenCalled();
    });
});
