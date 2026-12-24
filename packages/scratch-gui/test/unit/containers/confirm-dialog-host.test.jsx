// 共通の確認のモーダル（window.confirm の代わり・#3118）。
import '@testing-library/jest-dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ConfirmDialogHost from '../../../src/containers/confirm-dialog-host.jsx';
import { askConfirm } from '../../../src/lib/confirm-dialog';

const QUESTION = {
    title: { id: 'test.title', defaultMessage: 'Start the lesson' },
    body: { id: 'test.body', defaultMessage: 'Your project will be replaced.' },
    confirm: { id: 'test.confirm', defaultMessage: 'Replace and start' },
};

const renderHost = () =>
    render(
        <Provider store={createStore(() => ({ locales: { isRtl: false } }))}>
            <IntlProvider locale="en">
                <button data-testid="opener">Open</button>
                <ConfirmDialogHost />
            </IntlProvider>
        </Provider>,
    );

const ask = (question = QUESTION) => {
    let answer;
    act(() => {
        answer = askConfirm(question);
    });
    return answer;
};

const flushFocus = () =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
    });

describe('ConfirmDialogHost (#3118)', () => {
    afterEach(cleanup);

    test('shows nothing until something is asked', () => {
        renderHost();
        expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    });

    test('shows the title, the body and the verbs, with the primary button on the right', () => {
        renderHost();
        ask();
        expect(screen.getByRole('dialog', { name: 'Start the lesson' })).toBeInTheDocument();
        expect(screen.getByTestId('confirm-dialog')).toHaveTextContent('Your project will be replaced.');
        const cancel = screen.getByTestId('confirm-dialog-cancel');
        const confirm = screen.getByTestId('confirm-dialog-confirm');
        expect(cancel).toHaveTextContent('Cancel');
        expect(confirm).toHaveTextContent('Replace and start');
        expect(cancel.compareDocumentPosition(confirm)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    test('uses the given label for the button that changes nothing', () => {
        renderHost();
        ask({ ...QUESTION, cancel: { id: 'test.later', defaultMessage: 'Later' } });
        expect(screen.getByTestId('confirm-dialog-cancel')).toHaveTextContent('Later');
    });

    test('puts the first focus on the button that changes nothing', async () => {
        renderHost();
        ask();
        await flushFocus();
        expect(screen.getByTestId('confirm-dialog-cancel')).toHaveFocus();
    });

    test('answers true only with the primary button', async () => {
        renderHost();
        const answer = ask();
        fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
        await expect(answer).resolves.toBe(true);
        expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    });

    test('answers false with the secondary button', async () => {
        renderHost();
        const answer = ask();
        fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));
        await expect(answer).resolves.toBe(false);
        expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    });

    test('answers false with Esc', async () => {
        renderHost();
        const answer = ask();
        fireEvent.keyDown(screen.getByTestId('confirm-dialog'), { key: 'Escape', code: 'Escape', keyCode: 27 });
        await expect(answer).resolves.toBe(false);
        expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    });

    test('answers false with the close button of the header', async () => {
        renderHost();
        const answer = ask();
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        await expect(answer).resolves.toBe(false);
    });

    test('gives the focus back to what had it', async () => {
        renderHost();
        screen.getByTestId('opener').focus();
        ask();
        await flushFocus();
        fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));
        await flushFocus();
        expect(screen.getByTestId('opener')).toHaveFocus();
    });

    test('a second question answers the first one with false', async () => {
        renderHost();
        const first = ask();
        const second = ask({ ...QUESTION, title: { id: 'test.second', defaultMessage: 'Second' } });
        await expect(first).resolves.toBe(false);
        expect(screen.getByRole('dialog', { name: 'Second' })).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
        await expect(second).resolves.toBe(true);
    });

    test('puts the focus on the button that changes nothing again when another question replaces the first one', async () => {
        renderHost();
        ask();
        await flushFocus();
        screen.getByTestId('confirm-dialog-confirm').focus();
        ask({ ...QUESTION, title: { id: 'test.second', defaultMessage: 'Second' } });
        await flushFocus();
        expect(screen.getByTestId('confirm-dialog-cancel')).toHaveFocus();
    });

    test('answers false when the screen goes away, and when there is no screen to ask on', async () => {
        const { unmount } = renderHost();
        const answer = ask();
        unmount();
        await expect(answer).resolves.toBe(false);
        await expect(askConfirm(QUESTION)).resolves.toBe(false);
    });
});
