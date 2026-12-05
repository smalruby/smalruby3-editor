/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import BoardMenu, { BoardMenuItem } from '../../../src/components/classroom-modal/board-menu.jsx';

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
