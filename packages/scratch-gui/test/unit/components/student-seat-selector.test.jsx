/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentSeatSelector from '../../../src/components/classroom-modal/student-seat-selector.jsx';

const renderSelector = (props = {}) => {
    const handlers = {
        onSelectSeat: jest.fn(),
        onConfirmJoin: jest.fn(),
        onStopWaiting: jest.fn(),
    };
    const utils = render(
        <IntlProvider locale="en">
            <StudentSeatSelector seatCount={10} {...handlers} {...props} />
        </IntlProvider>,
    );
    return { ...utils, ...handlers };
};

const openNumberForm = () => fireEvent.click(screen.getByTestId('classroom-seat-number-toggle'));

const typeSeat = (value) => {
    openNumberForm();
    fireEvent.change(screen.getByTestId('classroom-seat-number-input'), { target: { value } });
    fireEvent.click(screen.getByTestId('classroom-seat-number-submit'));
};

describe('StudentSeatSelector number input (#1198)', () => {
    test('a free seat number selects the seat', () => {
        const { onSelectSeat } = renderSelector();
        typeSeat('5');
        expect(onSelectSeat).toHaveBeenCalledWith(5);
    });

    test('an out-of-range number shows an error', () => {
        const { onSelectSeat } = renderSelector();
        typeSeat('11');
        expect(screen.getByTestId('classroom-seat-number-error')).toHaveTextContent('1 to 10');
        expect(onSelectSeat).not.toHaveBeenCalled();
    });

    test('an out-of-range number marks the input invalid and points it at the error (#3015)', () => {
        renderSelector();
        typeSeat('11');
        const input = screen.getByTestId('classroom-seat-number-input');
        expect(input).toHaveAttribute('aria-invalid', 'true');
        expect(document.getElementById(input.getAttribute('aria-describedby'))).toBe(
            screen.getByTestId('classroom-seat-number-error'),
        );
    });

    test('the placeholder shows the seat range through i18n', () => {
        renderSelector();
        openNumberForm();
        expect(screen.getByTestId('classroom-seat-number-input')).toHaveAttribute('placeholder', '1-10');
    });
});

describe('StudentSeatSelector one way to pick a seat (#1305 S1)', () => {
    test('the number input is closed until the student cannot find the number', () => {
        renderSelector();
        expect(screen.queryByTestId('classroom-seat-number-form')).not.toBeInTheDocument();
        expect(screen.getByTestId('classroom-seat-grid')).toBeInTheDocument();
        openNumberForm();
        expect(screen.getByTestId('classroom-seat-number-form')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-seat-number-toggle')).not.toBeInTheDocument();
    });

    test('no join button before a seat is picked', () => {
        renderSelector();
        expect(screen.queryByTestId('classroom-confirm-seat')).not.toBeInTheDocument();
    });

    test('tapping a free seat goes straight to the confirmation', () => {
        const { onSelectSeat } = renderSelector();
        fireEvent.click(screen.getByTestId('classroom-seat-5'));
        expect(onSelectSeat).toHaveBeenCalledWith(5);
    });

    test('the confirmation replaces the grid and puts Join right under the number', () => {
        renderSelector({ selectedSeat: 5 });
        expect(screen.queryByTestId('classroom-seat-grid')).not.toBeInTheDocument();
        expect(screen.queryByTestId('classroom-seat-number-toggle')).not.toBeInTheDocument();
        const confirm = screen.getByTestId('classroom-seat-confirm');
        expect(confirm).toContainElement(screen.getByTestId('classroom-seat-confirm-message'));
        expect(confirm).toContainElement(screen.getByTestId('classroom-confirm-seat'));
        expect(confirm).toContainElement(screen.getByTestId('classroom-seat-reselect'));
    });

    test('Join comes first and 「選び直す」 sits under it in the link row (#3864)', () => {
        renderSelector({ selectedSeat: 5 });
        const join = screen.getByTestId('classroom-confirm-seat');
        const reselect = screen.getByTestId('classroom-seat-reselect');
        // eslint-disable-next-line no-bitwise
        expect(join.compareDocumentPosition(reselect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(join.parentElement).not.toBe(reselect.parentElement);
    });

    test('Join confirms the picked seat', () => {
        const { onConfirmJoin } = renderSelector({ selectedSeat: 5 });
        fireEvent.click(screen.getByTestId('classroom-confirm-seat'));
        expect(onConfirmJoin).toHaveBeenCalled();
    });

    test('Choose again goes back to the seat buttons', () => {
        const { onSelectSeat } = renderSelector({ selectedSeat: 5 });
        fireEvent.click(screen.getByTestId('classroom-seat-reselect'));
        expect(onSelectSeat).toHaveBeenCalledWith(null);
    });

    test('Join and Choose again are disabled while joining', () => {
        renderSelector({ selectedSeat: 5, isLoading: true });
        expect(screen.getByTestId('classroom-confirm-seat')).toBeDisabled();
        expect(screen.getByTestId('classroom-seat-reselect')).toBeDisabled();
    });
});

describe('StudentSeatSelector guide and confirmation (#1198)', () => {
    test('a selected seat shows the large confirmation', () => {
        renderSelector({ selectedSeat: 5 });
        expect(screen.getByTestId('classroom-seat-confirm-message')).toHaveTextContent('Is 05 your');
    });

    test('no confirmation without a selected seat', () => {
        renderSelector();
        expect(screen.queryByTestId('classroom-seat-confirm-message')).not.toBeInTheDocument();
    });
});

describe('StudentSeatSelector two-column layout (#1221)', () => {
    const within = (columnId, testId) => screen.getByTestId(columnId).contains(screen.getByTestId(testId));

    test('the number input and grid sit in the main column', () => {
        renderSelector();
        openNumberForm();
        expect(within('classroom-seat-main', 'classroom-seat-number-form')).toBe(true);
        expect(within('classroom-seat-main', 'classroom-seat-grid')).toBe(true);
    });

    test('the kicked banner sits in the notices column', () => {
        renderSelector({ kickedNotice: { className: '1年1組' } });
        expect(within('classroom-seat-notices', 'classroom-kicked-banner')).toBe(true);
    });

    test('the rejected banner sits in the notices column', () => {
        renderSelector({ kickRequestRejectedNotice: { seatNumber: 3 } });
        expect(within('classroom-seat-notices', 'kick-request-rejected-banner')).toBe(true);
    });

    test('the confirmation and the join button sit in the main column (#1305)', () => {
        renderSelector({ selectedSeat: 5 });
        expect(within('classroom-seat-main', 'classroom-seat-confirm-message')).toBe(true);
        expect(within('classroom-seat-main', 'classroom-confirm-seat')).toBe(true);
        expect(screen.queryByTestId('classroom-seat-actions')).not.toBeInTheDocument();
    });

    test('the join error sits in the main column, below the confirmation', () => {
        renderSelector({ selectedSeat: 5, error: 'Could not connect to the server.' });
        expect(within('classroom-seat-main', 'classroom-error')).toBe(true);
        expect(within('classroom-seat-notices', 'classroom-error')).toBe(false);
    });
});

describe('StudentSeatSelector previous seat (#1796)', () => {
    test('the previous seat is highlighted next to the heading but not picked', () => {
        const { onSelectSeat } = renderSelector({ previousSeat: 5 });
        expect(screen.getByTestId('classroom-seat-previous')).toHaveTextContent('Last time you were number 05');
        expect(screen.getByTestId('classroom-seat-heading')).toContainElement(
            screen.getByTestId('classroom-seat-previous'),
        );
        expect(screen.getByTestId('classroom-seat-5')).toHaveAttribute('data-previous', '1');
        expect(screen.getByTestId('classroom-seat-4')).toHaveAttribute('data-previous', '0');
        expect(onSelectSeat).not.toHaveBeenCalled();
    });

    test('the previous seat button is described by the previous line', () => {
        renderSelector({ previousSeat: 5 });
        const note = screen.getByTestId('classroom-seat-previous');
        expect(note.id).not.toBe('');
        expect(screen.getByTestId('classroom-seat-5')).toHaveAttribute('aria-describedby', note.id);
        expect(screen.getByTestId('classroom-seat-4')).not.toHaveAttribute('aria-describedby');
    });

    test('no previous line without a previous seat', () => {
        renderSelector();
        expect(screen.queryByTestId('classroom-seat-previous')).not.toBeInTheDocument();
    });
});

describe('StudentSeatSelector every seat is the same (#5374)', () => {
    test('nothing says a seat is in use, and every seat can be pressed', () => {
        const { onSelectSeat } = renderSelector();
        expect(screen.getByTestId('classroom-phase-student-seat')).not.toHaveTextContent(/in use/i);
        for (let n = 1; n <= 10; n++) {
            expect(screen.getByTestId(`classroom-seat-${n}`)).toBeEnabled();
            fireEvent.click(screen.getByTestId(`classroom-seat-${n}`));
        }
        expect(onSelectSeat.mock.calls.map(([n]) => n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    test('the confirmation asks about the number, and the answer repeats it', () => {
        renderSelector({ selectedSeat: 8 });
        expect(screen.getByTestId('classroom-seat-confirm-message')).toHaveTextContent('Is 08 your seat number?');
        expect(screen.getByTestId('classroom-confirm-seat')).toHaveTextContent('Yes, I am number 08');
    });

    test('a request the teacher declined says to talk to the teacher, over the seats', () => {
        renderSelector({ kickRequestRejectedNotice: { seatNumber: 8 } });
        expect(screen.getByTestId('kick-request-rejected-banner')).toHaveTextContent('talk to your teacher');
        expect(screen.getByTestId('classroom-seat-8')).toBeEnabled();
    });
});

describe('StudentSeatSelector after the seat was lost (#5374)', () => {
    test('says only what to do', () => {
        renderSelector({ seatLostNotice: true });
        expect(screen.getByTestId('classroom-seat-lost-banner')).toHaveTextContent(
            /^Please choose your seat number again\.$/,
        );
    });
});

describe('StudentSeatSelector waiting for the seat (#5374)', () => {
    const NOW = new Date('2027-04-12T00:10:00.000Z');
    const waiting = (secondsAgo = 0) => ({
        requestId: 'r1',
        joinCode: 'ABC',
        seatNumber: 8,
        createdAt: new Date(NOW.getTime() - secondsAgo * 1000).toISOString(),
    });
    const message = () => screen.getByTestId('classroom-seat-waiting-message');
    beforeEach(() => jest.useFakeTimers({ now: NOW }));
    afterEach(() => jest.useRealTimers());

    test('the waiting screen replaces the seats', () => {
        renderSelector({ kickRequestPending: waiting() });
        expect(message()).toHaveTextContent('Your teacher is getting seat 08 ready');
        expect(screen.queryByTestId('classroom-seat-grid')).toBeNull();
    });

    test('after one minute it says to call the teacher', () => {
        renderSelector({ kickRequestPending: waiting() });
        act(() => jest.advanceTimersByTime(59900));
        expect(message()).toHaveAttribute('data-call', '0');
        act(() => jest.advanceTimersByTime(200));
        expect(message()).toHaveTextContent('Raise your hand and call your teacher');
    });

    test('opening the page again does not start the minute over', () => {
        renderSelector({ kickRequestPending: waiting(50) });
        act(() => jest.advanceTimersByTime(10100));
        expect(message()).toHaveAttribute('data-call', '1');
    });

    test('a student who waited longer than a minute sees the call at once', () => {
        renderSelector({ kickRequestPending: waiting(300) });
        expect(message()).toHaveAttribute('data-call', '1');
    });

    test('Choose again stops waiting', () => {
        const { onStopWaiting } = renderSelector({ kickRequestPending: waiting() });
        fireEvent.click(screen.getByTestId('classroom-seat-waiting-stop'));
        expect(onStopWaiting).toHaveBeenCalledTimes(1);
    });
});
