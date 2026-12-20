/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import WelcomeTooltip, {
    FIVE_DAYS_MS,
    SAVE_STATUS_HOLD_MS,
    STORAGE_KEY_DISMISSED,
    STORAGE_KEY_FIRST_SHOWN_AT,
    computeInitialVisibility,
    isComputerFileSaveStatusShown,
    isSaveStatusShown,
} from '../../../src/components/welcome-tooltip/welcome-tooltip.jsx';

const renderTooltip = (props) => {
    const rendered = render(
        <IntlProvider locale="en">
            <WelcomeTooltip {...props} />
        </IntlProvider>,
    );
    const rerenderTooltip = (nextProps) =>
        rendered.rerender(
            <IntlProvider locale="en">
                <WelcomeTooltip {...nextProps} />
            </IntlProvider>,
        );
    return { ...rendered, rerenderTooltip };
};

describe('WelcomeTooltip', () => {
    beforeEach(() => {
        localStorage.clear();
        window.dataLayer = [];
    });

    const lastEvent = () => window.dataLayer[window.dataLayer.length - 1];

    test('renders on first visit and records firstShownAt', () => {
        const { queryByTestId } = renderTooltip({ onClick: jest.fn() });
        expect(queryByTestId('welcome-tooltip')).toBeInTheDocument();
        expect(localStorage.getItem(STORAGE_KEY_FIRST_SHOWN_AT)).toBeTruthy();
    });

    test('does not render after dismissed', () => {
        localStorage.setItem(STORAGE_KEY_DISMISSED, 'true');
        const { queryByTestId } = renderTooltip({ onClick: jest.fn() });
        expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
    });

    test('does not render after 5 days from first show', () => {
        const sixDaysAgo = Date.now() - 6 * 24 * 60 * 60 * 1000;
        localStorage.setItem(STORAGE_KEY_FIRST_SHOWN_AT, String(sixDaysAgo));
        const { queryByTestId } = renderTooltip({ onClick: jest.fn() });
        expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
        expect(localStorage.getItem(STORAGE_KEY_DISMISSED)).toBe('true');
    });

    test('still renders within 5 days from first show', () => {
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
        localStorage.setItem(STORAGE_KEY_FIRST_SHOWN_AT, String(oneDayAgo));
        const { queryByTestId } = renderTooltip({ onClick: jest.fn() });
        expect(queryByTestId('welcome-tooltip')).toBeInTheDocument();
    });

    test('clicking the balloon dispatches onClick and dismisses', () => {
        const onClick = jest.fn();
        const { getByTestId, queryByTestId } = renderTooltip({ onClick });
        fireEvent.click(getByTestId('welcome-tooltip').querySelector('[role="button"]'));
        expect(onClick).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem(STORAGE_KEY_DISMISSED)).toBe('true');
        expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
    });

    test('clicking close button dismisses without firing onClick', () => {
        const onClick = jest.fn();
        const { getByTestId, queryByTestId } = renderTooltip({ onClick });
        fireEvent.click(getByTestId('welcome-tooltip-close'));
        expect(onClick).not.toHaveBeenCalled();
        expect(localStorage.getItem(STORAGE_KEY_DISMISSED)).toBe('true');
        expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
    });

    describe('computeInitialVisibility', () => {
        test('returns true and records timestamp on first call', () => {
            const now = 1700000000000;
            expect(computeInitialVisibility(now)).toBe(true);
            expect(localStorage.getItem(STORAGE_KEY_FIRST_SHOWN_AT)).toBe(String(now));
        });

        test('returns false if dismissed flag is set', () => {
            localStorage.setItem(STORAGE_KEY_DISMISSED, 'true');
            expect(computeInitialVisibility()).toBe(false);
        });

        test('returns false and sets dismissed when over 5 days', () => {
            const now = Date.now();
            localStorage.setItem(STORAGE_KEY_FIRST_SHOWN_AT, String(now - FIVE_DAYS_MS - 1));
            expect(computeInitialVisibility(now)).toBe(false);
            expect(localStorage.getItem(STORAGE_KEY_DISMISSED)).toBe('true');
        });
    });

    describe('analytics', () => {
        test('fires balloon_shown on first visit', () => {
            renderTooltip({ onClick: jest.fn() });
            expect(lastEvent()).toMatchObject({
                event: 'welcome',
                action: 'balloon_shown',
                label: 'balloon',
            });
        });

        test('fires balloon_expired when over 5 days', () => {
            localStorage.setItem(STORAGE_KEY_FIRST_SHOWN_AT, String(Date.now() - FIVE_DAYS_MS - 1));
            renderTooltip({ onClick: jest.fn() });
            expect(lastEvent()).toMatchObject({ event: 'welcome', action: 'balloon_expired' });
        });

        test('fires balloon_clicked when clicked', () => {
            const { getByTestId } = renderTooltip({ onClick: jest.fn() });
            fireEvent.click(getByTestId('welcome-tooltip').querySelector('[role="button"]'));
            expect(lastEvent()).toMatchObject({ event: 'welcome', action: 'balloon_clicked' });
        });

        test('fires balloon_closed when × clicked', () => {
            const { getByTestId } = renderTooltip({ onClick: jest.fn() });
            fireEvent.click(getByTestId('welcome-tooltip-close'));
            expect(lastEvent()).toMatchObject({ event: 'welcome', action: 'balloon_closed' });
        });
    });

    // #3659: ふきだしがメニューバーの右の「直ちに保存」にかぶって押せなくなる
    describe('while a save status is shown in the menu bar', () => {
        beforeEach(() => {
            jest.useFakeTimers();
        });

        afterEach(() => {
            jest.useRealTimers();
        });

        test('hides the balloon without dismissing it', () => {
            const { queryByTestId } = renderTooltip({ onClick: jest.fn(), saveStatusShown: true });
            expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
            expect(localStorage.getItem(STORAGE_KEY_DISMISSED)).toBeNull();
        });

        test('hides the balloon when a save status appears', () => {
            const onClick = jest.fn();
            const { queryByTestId, rerenderTooltip } = renderTooltip({ onClick, saveStatusShown: false });
            expect(queryByTestId('welcome-tooltip')).toBeInTheDocument();
            rerenderTooltip({ onClick, saveStatusShown: true });
            expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
        });

        test('shows the balloon again after the save status is gone and "Project saved." has faded', () => {
            const onClick = jest.fn();
            const { queryByTestId, rerenderTooltip } = renderTooltip({ onClick, saveStatusShown: true });
            rerenderTooltip({ onClick, saveStatusShown: false });
            act(() => {
                jest.advanceTimersByTime(SAVE_STATUS_HOLD_MS - 1);
            });
            expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
            act(() => {
                jest.advanceTimersByTime(1);
            });
            expect(queryByTestId('welcome-tooltip')).toBeInTheDocument();
        });

        test('stays hidden if the save status comes back before the hold ends', () => {
            const onClick = jest.fn();
            const { queryByTestId, rerenderTooltip } = renderTooltip({ onClick, saveStatusShown: true });
            rerenderTooltip({ onClick, saveStatusShown: false });
            act(() => {
                jest.advanceTimersByTime(SAVE_STATUS_HOLD_MS - 1);
            });
            rerenderTooltip({ onClick, saveStatusShown: true });
            act(() => {
                jest.advanceTimersByTime(SAVE_STATUS_HOLD_MS);
            });
            expect(queryByTestId('welcome-tooltip')).not.toBeInTheDocument();
        });
    });

    describe('isSaveStatusShown', () => {
        const computer = (overrides) => ({
            kind: 'computer',
            status: 'idle',
            dirtyCount: 0,
            problem: null,
            ...overrides,
        });

        test('is false with nothing to save', () => {
            expect(isSaveStatusShown({})).toBe(false);
            expect(isSaveStatusShown()).toBe(false);
            expect(isSaveStatusShown({ computerFileSaveStatusShown: false, projectChanged: true })).toBe(false);
            expect(isSaveStatusShown({ googleDriveFile: { isGoogleDriveFile: true }, projectChanged: false })).toBe(
                false,
            );
        });

        test('is true while "Save directly" for a computer file is shown', () => {
            expect(isSaveStatusShown({ computerFileSaveStatusShown: true })).toBe(true);
        });

        test('tells whether "Save directly" or "Saving..." for a computer file is shown', () => {
            expect(isComputerFileSaveStatusShown()).toBe(false);
            expect(isComputerFileSaveStatusShown(computer())).toBe(false);
            expect(isComputerFileSaveStatusShown({ kind: 'none', dirtyCount: 3, problem: 'permission' })).toBe(false);
            expect(isComputerFileSaveStatusShown(computer({ dirtyCount: 1 }))).toBe(true);
            expect(isComputerFileSaveStatusShown(computer({ problem: 'permission' }))).toBe(true);
            expect(isComputerFileSaveStatusShown(computer({ status: 'saving' }))).toBe(true);
        });

        test('is true while "Save directly" for Google Drive is shown', () => {
            expect(isSaveStatusShown({ googleDriveFile: { isGoogleDriveFile: true }, projectChanged: true })).toBe(
                true,
            );
        });

        test('is true while saving or saved is shown', () => {
            expect(isSaveStatusShown({ googleDriveSaveStatus: 'saving' })).toBe(true);
            expect(isSaveStatusShown({ googleDriveSaveStatus: 'saved' })).toBe(true);
            expect(isSaveStatusShown({ googleDriveSaveDirectStatus: 'saving' })).toBe(true);
            expect(isSaveStatusShown({ googleDriveSaveDirectStatus: 'saved' })).toBe(true);
            expect(isSaveStatusShown({ aiSaveStatus: 'saving' })).toBe(true);
            expect(isSaveStatusShown({ googleDriveSaveDirectStatus: 'auth_error' })).toBe(false);
        });
    });
});
