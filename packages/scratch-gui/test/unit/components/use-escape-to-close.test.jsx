/* eslint-env jest */
/**
 * パネル・確認を Esc で閉じる hook（#3010）。あとから開いた ⋮・ダイアログが先に閉じ、
 * 1 回の Esc で閉じるのは 1 つだけ。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import PropTypes from 'prop-types';
import React, { useRef, useState } from 'react';
import useDismissMenu from '../../../src/components/classroom-modal/use-dismiss-menu.js';
import useEscapeToClose from '../../../src/components/classroom-modal/use-escape-to-close.js';

const Layer = ({ onClose }) => {
    useEscapeToClose(true, onClose);
    return <div data-testid="layer" />;
};
Layer.propTypes = { onClose: PropTypes.func.isRequired };

const Menu = () => {
    const [open, setOpen] = useState(true);
    const wrapperRef = useRef(null);
    const buttonRef = useRef(null);
    useDismissMenu(open, setOpen, wrapperRef, buttonRef);
    return (
        <div ref={wrapperRef}>
            <button ref={buttonRef} type="button">
                {'⋮'}
            </button>
            {open && <div data-testid="menu" />}
        </div>
    );
};

const Dialog = ({ onCancel }) => {
    // The same listener as classroom-confirm-dialog.jsx.
    React.useEffect(() => {
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopImmediatePropagation();
            e.stopPropagation();
            onCancel();
        };
        document.addEventListener('keydown', handleKey, true);
        return () => document.removeEventListener('keydown', handleKey, true);
    }, [onCancel]);
    return <div data-testid="dialog" />;
};
Dialog.propTypes = { onCancel: PropTypes.func.isRequired };

const esc = () => fireEvent.keyDown(document.body, { key: 'Escape', keyCode: 27 });

describe('useEscapeToClose (#3010)', () => {
    test('あとから開いた ⋮ のメニューが先に閉じ、層は次の Esc で閉じる', () => {
        const onClose = jest.fn();
        const { rerender } = render(<Layer onClose={onClose} />);
        rerender(
            <React.Fragment>
                <Layer onClose={onClose} />
                <Menu />
            </React.Fragment>,
        );
        esc();
        expect(screen.queryByTestId('menu')).toBeNull();
        expect(onClose).not.toHaveBeenCalled();
        esc();
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('あとから開いた確認のダイアログが先に閉じる', () => {
        const onClose = jest.fn();
        const onCancel = jest.fn();
        const { rerender } = render(<Layer onClose={onClose} />);
        rerender(
            <React.Fragment>
                <Layer onClose={onClose} />
                <Dialog onCancel={onCancel} />
            </React.Fragment>,
        );
        esc();
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onClose).not.toHaveBeenCalled();
    });

    test('2 つの層が開いていても、1 回の Esc で閉じるのは 1 つだけ', () => {
        const first = jest.fn();
        const second = jest.fn();
        render(
            <React.Fragment>
                <Layer onClose={first} />
                <Layer onClose={second} />
            </React.Fragment>,
        );
        esc();
        expect(first.mock.calls.length + second.mock.calls.length).toBe(1);
    });

    test('IME の変換中の Esc は閉じない', () => {
        const onClose = jest.fn();
        render(<Layer onClose={onClose} />);
        fireEvent.keyDown(document.body, { key: 'Escape', keyCode: 229 });
        expect(onClose).not.toHaveBeenCalled();
    });
});
