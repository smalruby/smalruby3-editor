/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import useEscapeLayer, { EscapeLayersContext } from '../../../src/components/classroom-modal/use-escape-layer.js';
import useEscapeToClose from '../../../src/components/classroom-teacher-modal/use-escape-to-close.js';
import { createEscapeLayers } from '../../../src/lib/classroom-escape-layers.js';

// A part inside class management that still listens for Escape on document.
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

// A small part opened by its button; it may open an inner part the same way.
const Part = ({ name, children }) => {
    const [open, setOpen] = useState(false);
    const handleOpen = useCallback(() => setOpen(true), []);
    const handleClose = useCallback(() => setOpen(false), []);
    useEscapeLayer(open, handleClose);
    return (
        <div>
            <button data-testid={`${name}-open`} type="button" onClick={handleOpen}>
                {name}
            </button>
            {open ? <div data-testid={`${name}-panel`}>{children}</div> : null}
        </div>
    );
};

const Screen = ({ busy, onInner, onFieldKey }) => {
    const rootRef = useRef(null);
    const [layers] = useState(createEscapeLayers);
    useEscapeToClose(rootRef, layers);
    return (
        <EscapeLayersContext.Provider value={layers}>
            <div data-testid="root" ref={rootRef}>
                <InnerListener onEscape={onInner} />
                <input data-testid="field" onKeyDown={onFieldKey} />
                <Part name="outer">
                    <Part name="inner" />
                </Part>
                {busy ? <div aria-busy="true" role="dialog" /> : null}
            </div>
        </EscapeLayersContext.Provider>
    );
};

const escape = (el = document.activeElement || document.body) =>
    fireEvent.keyDown(el, { key: 'Escape', keyCode: 27 });

const openPart = (name) => {
    const button = screen.getByTestId(`${name}-open`);
    act(() => button.focus());
    fireEvent.click(button);
};

const setup = (busy = false) => {
    const handlers = { onInner: jest.fn(), onFieldKey: jest.fn() };
    render(<Screen busy={busy} {...handlers} />);
    return handlers;
};

describe('useEscapeToClose (#3484)', () => {
    test('with nothing open, Escape does nothing and is stopped before any part sees it', () => {
        const { onInner, onFieldKey } = setup();
        escape(screen.getByTestId('field'));
        expect(onInner).not.toHaveBeenCalled();
        expect(onFieldKey).not.toHaveBeenCalled();
    });

    test('closes only the innermost open part, then the next one', () => {
        setup();
        openPart('outer');
        openPart('inner');
        escape();
        expect(screen.queryByTestId('inner-panel')).toBeNull();
        expect(screen.getByTestId('outer-panel')).toBeInTheDocument();
        // The focus goes back to what opened the closed part.
        expect(document.activeElement).toBe(screen.getByTestId('inner-open'));
        escape();
        expect(screen.queryByTestId('outer-panel')).toBeNull();
        expect(document.activeElement).toBe(screen.getByTestId('outer-open'));
        // Nothing open: nothing happens.
        escape();
        expect(document.activeElement).toBe(screen.getByTestId('outer-open'));
    });

    test('Escape during an IME conversion closes nothing', () => {
        const { onInner } = setup();
        openPart('outer');
        fireEvent.keyDown(document.activeElement, { key: 'Escape', keyCode: 229 });
        fireEvent.keyDown(document.activeElement, { key: 'Escape', keyCode: 27, isComposing: true });
        expect(screen.getByTestId('outer-panel')).toBeInTheDocument();
        expect(onInner).not.toHaveBeenCalled();
    });

    test('a dialog waiting for a request keeps everything open', () => {
        setup(true);
        openPart('outer');
        escape();
        expect(screen.getByTestId('outer-panel')).toBeInTheDocument();
    });

    test('other keys reach the screen as before', () => {
        const { onFieldKey } = setup();
        fireEvent.keyDown(screen.getByTestId('field'), { key: 'Enter', keyCode: 13 });
        expect(onFieldKey).toHaveBeenCalledTimes(1);
    });

    test('stops listening when class management is hidden (unmounted)', () => {
        const onInner = jest.fn();
        const { unmount } = render(<Screen onFieldKey={jest.fn()} onInner={onInner} />);
        unmount();
        escape(document.body);
        expect(onInner).toHaveBeenCalledTimes(0);
    });

    test('a part outside the teacher screen (no list) does not take Escape', () => {
        const onOuterKeyDown = jest.fn();
        render(
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions
            <div onKeyDown={onOuterKeyDown}>
                <Part name="alone" />
            </div>,
        );
        openPart('alone');
        escape();
        expect(onOuterKeyDown).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('alone-panel')).toBeInTheDocument();
    });
});
