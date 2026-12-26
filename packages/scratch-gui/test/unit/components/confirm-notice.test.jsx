// モーダルの中の「確かめる知らせ」（#3119・docs/design-system/components/confirm.md）
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import PropTypes from 'prop-types';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ConfirmNotice from '../../../src/components/confirm-notice/confirm-notice.jsx';
import ja from '../../../src/locales/ja.js';

const handlers = () => ({ onCancel: jest.fn(), onConfirm: jest.fn() });

const notice = (props) => (
    <ConfirmNotice confirmLabel="つなぐ" testId="notice" {...props}>
        {'確かめてください。'}
    </ConfirmNotice>
);

const renderJa = (ui) =>
    render(ui, {
        wrapper: ({ children }) => (
            <IntlProvider locale="ja" messages={ja}>
                {children}
            </IntlProvider>
        ),
    });

describe('ConfirmNotice', () => {
    test('tells the text and puts the first focus on 「やめる」', () => {
        renderJa(notice(handlers()));
        expect(screen.getByRole('alertdialog', { name: '確かめてください。' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'やめる' })).toHaveFocus();
    });

    test('each button calls only its own handler', () => {
        const h = handlers();
        renderJa(notice(h));
        fireEvent.click(screen.getByRole('button', { name: 'つなぐ' }));
        expect(h.onConfirm).toHaveBeenCalledTimes(1);
        expect(h.onCancel).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
        expect(h.onConfirm).toHaveBeenCalledTimes(1);
        expect(h.onCancel).toHaveBeenCalledTimes(1);
    });

    test('Esc is 「やめる」 and does not reach the modal around it', () => {
        const h = handlers();
        const onModalKeyDown = jest.fn();
        renderJa(<div onKeyDown={onModalKeyDown}>{notice(h)}</div>);
        fireEvent.keyDown(screen.getByRole('button', { name: 'やめる' }), { key: 'Escape' });
        expect(h.onCancel).toHaveBeenCalledTimes(1);
        expect(onModalKeyDown).not.toHaveBeenCalled();
    });

    describe('when it goes away', () => {
        const Screen = ({ asking, hasOpener }) => (
            <div data-testid="modal" role="dialog" tabIndex={-1}>
                {hasOpener && <button>{'開く'}</button>}
                {asking && notice(handlers())}
            </div>
        );
        Screen.propTypes = { asking: PropTypes.bool, hasOpener: PropTypes.bool };

        test('gives the focus back to what opened it', () => {
            const { rerender } = renderJa(<Screen hasOpener />);
            screen.getByRole('button', { name: '開く' }).focus();
            rerender(<Screen asking hasOpener />);
            expect(screen.getByRole('button', { name: 'やめる' })).toHaveFocus();
            rerender(<Screen hasOpener />);
            expect(screen.getByRole('button', { name: '開く' })).toHaveFocus();
        });

        // Otherwise Esc would no longer close the modal: react-modal listens inside its content.
        test('keeps the focus in the modal when what opened it is gone', () => {
            const { rerender } = renderJa(<Screen hasOpener />);
            screen.getByRole('button', { name: '開く' }).focus();
            rerender(<Screen asking hasOpener />);
            rerender(<Screen />);
            expect(screen.getByTestId('modal')).toHaveFocus();
        });
    });
});
