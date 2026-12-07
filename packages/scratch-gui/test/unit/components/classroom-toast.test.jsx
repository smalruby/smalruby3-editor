/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import PropTypes from 'prop-types';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ReactModal from 'react-modal';
import ClassroomToast, {
    CLASSROOM_TOAST_REGION_ID,
} from '../../../src/components/classroom-toast/classroom-toast.jsx';
import {
    CLASSROOM_TOAST_ACTION_DURATION_MS,
    CLASSROOM_TOAST_DURATION_MS,
    classroomToastDurationMs,
} from '../../../src/lib/classroom-toast.js';

const renderToast = (props) =>
    render(
        <IntlProvider locale="en">
            <ClassroomToast message="取り込みました" testId="t" onClose={jest.fn()} {...props} />
        </IntlProvider>,
    );

describe('classroomToastDurationMs', () => {
    test('5 seconds, or 10 seconds with a button', () => {
        expect(CLASSROOM_TOAST_DURATION_MS).toBe(5000);
        expect(CLASSROOM_TOAST_ACTION_DURATION_MS).toBe(10000);
        expect(classroomToastDurationMs({ hasAction: false })).toBe(5000);
        expect(classroomToastDurationMs({ hasAction: true })).toBe(10000);
    });
});

describe('ClassroomToast', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('is a status in the bottom-left region outside the modal', () => {
        renderToast();
        const toast = screen.getByTestId('t');
        expect(toast).toHaveAttribute('role', 'status');
        expect(toast.textContent).toContain('取り込みました');
        expect(toast.parentElement.id).toBe(CLASSROOM_TOAST_REGION_ID);
        expect(toast.parentElement.parentElement).toBe(document.body);
    });

    describe('while a modal is open (#3022)', () => {
        // The real react-modal, so the class names of its portal, overlay and content are
        // the ones the region looks for. The toast is a sibling of the modal, like the
        // kick-request toast that the GUI renders outside the class management modal.
        const ModalAndToast = ({ open, toastProps, focusModal = true }) => (
            <IntlProvider locale="en">
                <ReactModal ariaHideApp={false} isOpen={open} shouldFocusAfterRender={focusModal}>
                    <button data-testid="in-modal" type="button">
                        {'in modal'}
                    </button>
                </ReactModal>
                {toastProps ? (
                    <ClassroomToast message="取り込みました" testId="t" onClose={jest.fn()} {...toastProps} />
                ) : null}
            </IntlProvider>
        );
        ModalAndToast.propTypes = { focusModal: PropTypes.bool, open: PropTypes.bool, toastProps: PropTypes.object };
        const modalContent = () => document.querySelector('.ReactModal__Content');
        const region = () => document.getElementById(CLASSROOM_TOAST_REGION_ID);
        // The region follows the modal in a MutationObserver callback (a microtask).
        const flush = () => act(() => Promise.resolve());

        test('the region is inside the modal content, so Tab reaches the toast', async () => {
            render(
                <ModalAndToast
                    open
                    toastProps={{ action: { label: '課題を開く', onClick: jest.fn(), testId: 't-open' } }}
                />,
            );
            await flush();
            expect(region().parentElement).toBe(modalContent());
            expect(modalContent().contains(screen.getByTestId('t-open'))).toBe(true);
            expect(modalContent().contains(screen.getByTestId('t-close'))).toBe(true);
        });

        test('a toast already shown moves into a modal opened later', async () => {
            const { rerender } = render(<ModalAndToast open={false} toastProps={{}} />);
            await flush();
            expect(region().parentElement).toBe(document.body);
            rerender(<ModalAndToast open toastProps={{}} />);
            await flush();
            expect(region().parentElement).toBe(modalContent());
            expect(modalContent().contains(screen.getByTestId('t'))).toBe(true);
        });

        test('the region goes back to <body> when the modal closes, and the toast stays', async () => {
            const { rerender } = render(<ModalAndToast open toastProps={{}} />);
            await flush();
            rerender(<ModalAndToast open={false} toastProps={{}} />);
            await flush();
            expect(modalContent()).toBeNull();
            expect(region().parentElement).toBe(document.body);
            expect(region().contains(screen.getByTestId('t'))).toBe(true);
        });

        test('keeps the focus inside the toast when the region moves', async () => {
            // A modal that does not take the focus when it opens (react-modal's default does).
            const { rerender } = render(<ModalAndToast focusModal={false} open={false} toastProps={{}} />);
            await flush();
            const close = screen.getByTestId('t-close');
            act(() => close.focus());
            rerender(<ModalAndToast focusModal={false} open toastProps={{}} />);
            await flush();
            expect(region().parentElement).toBe(modalContent());
            expect(document.activeElement).toBe(close);
        });

        test('a toast rendered while the region is out of the document uses the same region', async () => {
            const { rerender } = render(<ModalAndToast open toastProps={{}} />);
            await flush();
            const first = region();
            // The modal closes and the region goes out with it. The toast renders again
            // before the observer (a microtask) puts the region back.
            act(() => rerender(<ModalAndToast open={false} toastProps={{}} />));
            expect(first.isConnected).toBe(false);
            act(() => rerender(<ModalAndToast open={false} toastProps={{ message: '公開しました' }} />));
            await flush();
            expect(document.querySelectorAll(`#${CLASSROOM_TOAST_REGION_ID}`)).toHaveLength(1);
            expect(region()).toBe(first);
            expect(first.parentElement).toBe(document.body);
            expect(first.contains(screen.getByTestId('t'))).toBe(true);
        });

        test('react-modal keeps Tab inside the modal from a toast rendered outside it', async () => {
            render(<ModalAndToast open toastProps={{}} />);
            await flush();
            // React passes the key to the modal content (the DOM parent of the region), so
            // react-modal's scopeTab handles it and the focus does not leave the modal.
            const notPrevented = fireEvent.keyDown(screen.getByTestId('t-close'), { key: 'Tab', keyCode: 9 });
            expect(notPrevented).toBe(false);
        });
    });

    test('goes away after 5 seconds', () => {
        const onClose = jest.fn();
        renderToast({ onClose });
        act(() => jest.advanceTimersByTime(4999));
        expect(onClose).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(1));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('stays 10 seconds with a button, and the button runs and closes', () => {
        const onClose = jest.fn();
        const onClick = jest.fn();
        renderToast({ onClose, action: { label: '課題を開く', onClick, testId: 't-open' } });
        act(() => jest.advanceTimersByTime(9999));
        expect(onClose).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(1));
        expect(onClose).toHaveBeenCalledTimes(1);

        onClose.mockClear();
        fireEvent.click(screen.getByTestId('t-open'));
        expect(onClick).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('does not go away while the mouse is over it', () => {
        const onClose = jest.fn();
        renderToast({ onClose });
        fireEvent.mouseEnter(screen.getByTestId('t'));
        act(() => jest.advanceTimersByTime(20000));
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.mouseLeave(screen.getByTestId('t'));
        act(() => jest.advanceTimersByTime(4999));
        expect(onClose).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(1));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('does not go away while the focus is inside it', () => {
        const onClose = jest.fn();
        renderToast({ onClose });
        const close = screen.getByTestId('t-close');
        act(() => close.focus());
        act(() => jest.advanceTimersByTime(20000));
        expect(onClose).not.toHaveBeenCalled();
        act(() => close.blur());
        act(() => jest.advanceTimersByTime(5000));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('✕ closes it', () => {
        const onClose = jest.fn();
        renderToast({ onClose });
        expect(screen.getByTestId('t-close')).toHaveAttribute('aria-label', 'Close');
        fireEvent.click(screen.getByTestId('t-close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('a new toast (another key) starts its own time', () => {
        const onClose = jest.fn();
        const { rerender } = renderToast({ onClose });
        act(() => jest.advanceTimersByTime(4000));
        rerender(
            <IntlProvider locale="en">
                <ClassroomToast key="next" message="次" testId="t" onClose={onClose} />
            </IntlProvider>,
        );
        act(() => jest.advanceTimersByTime(4000));
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getAllByTestId('t')).toHaveLength(1);
        act(() => jest.advanceTimersByTime(1000));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
