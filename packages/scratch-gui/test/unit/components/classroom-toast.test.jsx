/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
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
