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

describe('BoardMenu — Escape (#3484)', () => {
    test('outside the teacher screen the open menu does not stop Escape', () => {
        // In the teacher's class management, use-escape-to-close.js takes Escape and
        // closes the menu (use-dismiss-menu.js); the menu does not handle the key itself.
        const { onModalKeyDown } = renderInModal();
        fireEvent.click(byTestId('menu'));
        fireEvent.keyDown(byTestId('menu-item'), { key: 'Escape', code: 'Escape', keyCode: 27 });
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
});

// jsdom has no layout, so the boxes are given here. The real screen is measured by
// tools/playwright-verify/verify-classroom-class-list.mjs (#6319).
describe('BoardMenu — the list stays where it can be seen (#6319)', () => {
    const box = (left, top, right, bottom) => ({
        bottom,
        height: bottom - top,
        left,
        right,
        top,
        width: right - left,
    });
    // The frame that scrolls is 0..400 x 100..500.
    const openAt = (toggle, list) => {
        jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
            const id = this.getAttribute('data-testid');
            if (id === 'frame') return box(0, 100, 400, 500);
            if (id === 'menu-list') return list;
            return toggle;
        });
        render(
            <div data-testid="frame" style={{ overflowY: 'auto' }}>
                <BoardMenu alignRight label="⋮" testId="menu">
                    {(close) => (
                        <BoardMenuItem close={close} testId="menu-item" onSelect={jest.fn()}>
                            Item
                        </BoardMenuItem>
                    )}
                </BoardMenu>
            </div>,
        );
        fireEvent.click(byTestId('menu'));
        return byTestId('menu-list').getAttribute('data-placement');
    };
    const scrollIntoView = jest.fn();
    beforeEach(() => {
        scrollIntoView.mockClear();
        // jsdom does not have it.
        Element.prototype.scrollIntoView = scrollIntoView;
    });
    afterEach(() => {
        delete Element.prototype.scrollIntoView;
        jest.restoreAllMocks();
    });

    test('opens below, toward the left, when there is room', () => {
        expect(openAt(box(300, 200, 330, 230), box(130, 234, 330, 274))).toBe('below-left');
        expect(scrollIntoView).not.toHaveBeenCalled();
    });

    test('opens above when the frame cuts it below', () => {
        expect(openAt(box(300, 460, 330, 490), box(130, 494, 330, 534))).toBe('above-left');
        expect(scrollIntoView).not.toHaveBeenCalled();
    });

    test('stays below and scrolls the frame when there is no room above either', () => {
        expect(openAt(box(300, 120, 330, 150), box(130, 154, 330, 554))).toBe('below-left');
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    });

    test('opens toward the right when the frame cuts it on the left', () => {
        expect(openAt(box(100, 200, 130, 230), box(-70, 234, 130, 274))).toBe('below-right');
    });
});
