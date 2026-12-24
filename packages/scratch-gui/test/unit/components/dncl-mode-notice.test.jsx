/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ReactModal from 'react-modal';
import DnclModeNotice from '../../../src/components/dncl-mode-notice/dncl-mode-notice.jsx';

// The row of the blocks that cannot be written in Japanese is a connected container (Issue #2654):
// its own test is dncl-code-tab-problem.test.jsx.
jest.mock('../../../src/containers/dncl-code-tab-problem.jsx', () => () => null);

const noticeElement = (props) => (
    <IntlProvider locale="en">
        <DnclModeNotice {...props} />
    </IntlProvider>
);

const renderNotice = (props) => render(noticeElement(props));

describe('DnclModeNotice', () => {
    let onExitDnclMode;

    beforeAll(() => {
        ReactModal.setAppElement(document.createElement('div'));
    });

    beforeEach(() => {
        onExitDnclMode = jest.fn();
        jest.spyOn(window, 'confirm').mockReturnValue(false);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('renders when dnclMode is true', () => {
        const { getByTestId } = renderNotice({ dnclMode: true, onExitDnclMode });
        expect(getByTestId('dncl-mode-notice')).toBeInTheDocument();
    });

    test('does not render when dnclMode is false', () => {
        const { queryByTestId } = renderNotice({ dnclMode: false, onExitDnclMode });
        expect(queryByTestId('dncl-mode-notice')).not.toBeInTheDocument();
    });

    test('exit button is present', () => {
        const { getByTestId } = renderNotice({ dnclMode: true, onExitDnclMode });
        expect(getByTestId('dncl-mode-notice-exit-button')).toBeInTheDocument();
    });

    describe('the question of the exit button', () => {
        const openPrompt = (props) => {
            const result = renderNotice({ dnclMode: true, onExitDnclMode, ...props });
            const exitButton = result.getByTestId('dncl-mode-notice-exit-button');
            exitButton.focus();
            fireEvent.click(exitButton);
            return { ...result, exitButton };
        };

        test('is not shown until the exit button is clicked', () => {
            const { queryByRole } = renderNotice({ dnclMode: true, onExitDnclMode });
            expect(queryByRole('dialog')).not.toBeInTheDocument();
        });

        test('is a prompt of the editor, not window.confirm', () => {
            const { getByRole } = openPrompt();
            expect(getByRole('dialog')).toBeInTheDocument();
            expect(window.confirm).not.toHaveBeenCalled();
            expect(onExitDnclMode).not.toHaveBeenCalled();
        });

        test('says what happens on its buttons', () => {
            const { getByRole } = openPrompt();
            const labels = within(getByRole('dialog'))
                .getAllByRole('button')
                .map((button) => button.textContent);
            expect(labels).toEqual(['Cancel', 'Use all blocks']);
        });

        test('has the first focus on the cancel button', async () => {
            const { getByRole } = openPrompt();
            // react-modal moves the focus one frame after the prompt is mounted
            await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
            expect(getByRole('button', { name: 'Cancel' })).toHaveFocus();
        });

        test('leaves the Japanese mode once and closes with the confirm button', () => {
            const { getByTestId, queryByRole } = openPrompt();
            fireEvent.click(getByTestId('dncl-mode-notice-exit-confirm'));
            expect(onExitDnclMode).toHaveBeenCalledTimes(1);
            expect(queryByRole('dialog')).not.toBeInTheDocument();
        });

        test.each([
            ['the cancel button', ({ getByTestId }) => fireEvent.click(getByTestId('dncl-mode-notice-exit-cancel'))],
            [
                'Esc',
                ({ getByRole }) =>
                    fireEvent.keyDown(getByRole('dialog'), { key: 'Escape', code: 'Escape', keyCode: 27 }),
            ],
            ['a click outside', ({ getByRole }) => fireEvent.click(getByRole('dialog').parentElement)],
        ])('changes nothing with %s', async (name, close) => {
            const result = openPrompt();
            await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
            close(result);
            expect(result.queryByRole('dialog')).not.toBeInTheDocument();
            expect(onExitDnclMode).not.toHaveBeenCalled();
            expect(result.exitButton).toHaveFocus();
        });

        test('does not come back when the Japanese mode ended while it was open', () => {
            const { queryByRole, rerender } = openPrompt();
            rerender(noticeElement({ dnclMode: false, onExitDnclMode }));
            expect(queryByRole('dialog')).not.toBeInTheDocument();
            rerender(noticeElement({ dnclMode: true, onExitDnclMode }));
            expect(queryByRole('dialog')).not.toBeInTheDocument();
        });
    });
});
