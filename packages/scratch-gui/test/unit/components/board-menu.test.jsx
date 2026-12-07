/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import BoardMenu, { BoardMenuItem } from '../../../src/components/classroom-modal/board-menu.jsx';
import ClassroomConfirmDialog from '../../../src/components/classroom-modal/classroom-confirm-dialog.jsx';

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

// The class management modal (react-modal) closes on an Escape that reaches
// its content's React onKeyDown; the wrapper stands in for it.
const renderInModal = () => {
    const onModalKeyDown = jest.fn();
    const onSelect = jest.fn();
    render(
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions
        <div onKeyDown={onModalKeyDown}>
            <BoardMenu label="⋮" testId="menu">
                {(close) => (
                    <BoardMenuItem close={close} testId="menu-item" onSelect={onSelect}>
                        Item
                    </BoardMenuItem>
                )}
            </BoardMenu>
        </div>,
    );
    return { onModalKeyDown, onSelect };
};

describe('BoardMenu — Escape (#3001)', () => {
    test('Escape with the menu open closes only the menu and focuses the ⋮ button', () => {
        const { onModalKeyDown } = renderInModal();
        fireEvent.click(byTestId('menu'));
        expect(byTestId('menu-list')).toBeInTheDocument();
        const item = byTestId('menu-item');
        item.focus();

        fireEvent.keyDown(item, { key: 'Escape', code: 'Escape', keyCode: 27 });

        expect(byTestId('menu-list')).toBeNull();
        expect(onModalKeyDown).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(byTestId('menu'));
    });

    test('Escape with the menu closed still reaches the modal', () => {
        const { onModalKeyDown } = renderInModal();
        fireEvent.click(byTestId('menu'));
        fireEvent.keyDown(byTestId('menu-item'), { key: 'Escape', code: 'Escape', keyCode: 27 });
        expect(onModalKeyDown).not.toHaveBeenCalled();

        fireEvent.keyDown(byTestId('menu'), { key: 'Escape', code: 'Escape', keyCode: 27 });

        expect(onModalKeyDown).toHaveBeenCalledTimes(1);
    });

    test('other keys with the menu open are not stopped', () => {
        const { onModalKeyDown } = renderInModal();
        fireEvent.click(byTestId('menu'));
        fireEvent.keyDown(byTestId('menu-item'), { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 });
        expect(byTestId('menu-list')).toBeInTheDocument();
        expect(onModalKeyDown).toHaveBeenCalledTimes(1);
    });
});

// A dialog opened from an item remembers the focused element as its opener and gives the
// focus back to it on close. The item disappears with the list, so the ⋮ button must have
// the focus when the item runs (WAI-ARIA menu button, #3018).
const DialogFromMenu = () => {
    const [open, setOpen] = React.useState(false);
    const handleOpen = React.useCallback(() => setOpen(true), []);
    const handleCancel = React.useCallback(() => setOpen(false), []);
    return (
        <React.Fragment>
            <BoardMenu label="⋮" testId="menu">
                {(close) => (
                    <BoardMenuItem close={close} testId="menu-item" onSelect={handleOpen}>
                        Report
                    </BoardMenuItem>
                )}
            </BoardMenu>
            {open ? (
                <ClassroomConfirmDialog
                    cancelLabel="Cancel"
                    cancelTestId="dialog-cancel"
                    confirmLabel="OK"
                    confirmTestId="dialog-ok"
                    testId="dialog"
                    title="Sure?"
                    onCancel={handleCancel}
                    onConfirm={handleCancel}
                />
            ) : null}
        </React.Fragment>
    );
};

describe('BoardMenu — focus after an item runs (#3018)', () => {
    test('running an item closes the list and focuses the ⋮ button', () => {
        const { onSelect } = renderInModal();
        fireEvent.click(byTestId('menu'));
        const item = byTestId('menu-item');
        item.focus();

        fireEvent.click(item);

        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(byTestId('menu-list')).toBeNull();
        expect(document.activeElement).toBe(byTestId('menu'));
    });

    test('an item that moves the focus itself keeps it there', () => {
        const other = document.createElement('button');
        document.body.appendChild(other);
        render(
            <BoardMenu label="⋮" testId="menu">
                {(close) => (
                    <BoardMenuItem close={close} testId="menu-item" onSelect={() => other.focus()}>
                        Item
                    </BoardMenuItem>
                )}
            </BoardMenu>,
        );
        try {
            fireEvent.click(byTestId('menu'));
            fireEvent.click(byTestId('menu-item'));
            expect(document.activeElement).toBe(other);
        } finally {
            other.remove();
        }
    });

    test('a confirm dialog opened from an item gives the focus back to ⋮ on Cancel', () => {
        render(<DialogFromMenu />);
        fireEvent.click(byTestId('menu'));
        byTestId('menu-item').focus();
        fireEvent.click(byTestId('menu-item'));
        expect(byTestId('dialog')).toBeInTheDocument();
        expect(document.activeElement).toBe(byTestId('dialog-ok'));

        fireEvent.click(byTestId('dialog-cancel'));

        expect(byTestId('dialog')).toBeNull();
        expect(document.activeElement).toBe(byTestId('menu'));
    });

    test('a confirm dialog opened from an item gives the focus back to ⋮ on Escape', () => {
        render(<DialogFromMenu />);
        fireEvent.click(byTestId('menu'));
        byTestId('menu-item').focus();
        fireEvent.click(byTestId('menu-item'));

        fireEvent.keyDown(document.activeElement, { key: 'Escape', code: 'Escape', keyCode: 27 });

        expect(byTestId('dialog')).toBeNull();
        expect(document.activeElement).toBe(byTestId('menu'));
    });
});
