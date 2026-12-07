/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React, { useEffect, useRef } from 'react';
import useEscapeToHide from '../../../src/components/classroom-teacher-modal/use-escape-to-hide.js';

// A part inside class management that still listens for Escape on document
// (as the menus and dialogs did before #3220).
const InnerListener = ({ onEscape }) => {
    useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape') onEscape();
        };
        document.addEventListener('keydown', handleKey, true);
        return () => document.removeEventListener('keydown', handleKey, true);
    }, [onEscape]);
    return null;
};

const Screen = ({ busy, onHide, onInner, onFieldKey }) => {
    const rootRef = useRef(null);
    useEscapeToHide(rootRef, onHide);
    return (
        <div data-testid="root" ref={rootRef}>
            <InnerListener onEscape={onInner} />
            <input data-testid="field" onKeyDown={onFieldKey} />
            {busy ? <div aria-busy="true" role="dialog" /> : null}
        </div>
    );
};

const setup = (busy = false) => {
    const handlers = { onHide: jest.fn(), onInner: jest.fn(), onFieldKey: jest.fn() };
    render(<Screen busy={busy} {...handlers} />);
    return handlers;
};

describe('useEscapeToHide (#3220)', () => {
    test('Escape anywhere hides class management, before any part inside sees it', () => {
        const { onHide, onInner, onFieldKey } = setup();
        fireEvent.keyDown(screen.getByTestId('field'), { key: 'Escape', keyCode: 27 });
        expect(onHide).toHaveBeenCalledTimes(1);
        expect(onInner).not.toHaveBeenCalled();
        expect(onFieldKey).not.toHaveBeenCalled();
        fireEvent.keyDown(document.body, { key: 'Escape', keyCode: 27 });
        expect(onHide).toHaveBeenCalledTimes(2);
    });

    test('Escape during an IME conversion does not hide', () => {
        const { onHide, onInner } = setup();
        fireEvent.keyDown(screen.getByTestId('field'), { key: 'Escape', keyCode: 229 });
        fireEvent.keyDown(screen.getByTestId('field'), { key: 'Escape', keyCode: 27, isComposing: true });
        expect(onHide).not.toHaveBeenCalled();
        expect(onInner).not.toHaveBeenCalled();
    });

    test('a dialog waiting for a request keeps class management shown', () => {
        const { onHide } = setup(true);
        fireEvent.keyDown(screen.getByTestId('field'), { key: 'Escape', keyCode: 27 });
        expect(onHide).not.toHaveBeenCalled();
    });

    test('other keys reach the screen as before', () => {
        const { onHide, onFieldKey } = setup();
        fireEvent.keyDown(screen.getByTestId('field'), { key: 'Enter', keyCode: 13 });
        expect(onFieldKey).toHaveBeenCalledTimes(1);
        expect(onHide).not.toHaveBeenCalled();
    });

    test('stops listening when class management is hidden (unmounted)', () => {
        const onHide = jest.fn();
        const { unmount } = render(<Screen onHide={onHide} onInner={jest.fn()} onFieldKey={jest.fn()} />);
        unmount();
        fireEvent.keyDown(document.body, { key: 'Escape', keyCode: 27 });
        expect(onHide).not.toHaveBeenCalled();
    });
});
