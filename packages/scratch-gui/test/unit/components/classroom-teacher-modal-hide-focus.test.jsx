/* eslint-env jest */
/**
 * Hiding class management with「← エディタに戻る」remembers where the focus was
 * before the button (#3281): showing it again puts the focus back on the row's ▼.
 * Escape does not hide it (#3484): it closes only what is open over the screen.
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomTeacherModal from '../../../src/components/classroom-teacher-modal/classroom-teacher-modal.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div data-testid="mock-modal">{children}</div>,
}));

// The ⋮ menu of the board is open while this is true.
let mockMenuOpen = true;

jest.mock('../../../src/components/classroom-modal/teacher-assignment-board.jsx', () => ({
    __esModule: true,
    default: () => (
        <div data-testid="mock-board">
            <button data-testid="row-toggle">a</button>
            <button data-testid="row-toggle">b</button>
            {mockMenuOpen && (
                <span data-testid="mock-menu">
                    <button data-testid="mock-menu-item">m</button>
                </span>
            )}
        </div>
    ),
}));

const group = { groupId: 'g1', name: '技術', year: 2026, topics: [] };

const renderModal = (focusMemoryRef, onClose = jest.fn(), more = {}) => {
    const props = {
        phase: 'teacher-dashboard',
        classrooms: [],
        groups: [group],
        members: [],
        selectedGroup: group,
        onSelectGroup: jest.fn(),
        onShowClassList: jest.fn(),
        onBackToDashboard: jest.fn(),
        onTeacherLogout: jest.fn(),
        ...more,
    };
    return render(
        <IntlProvider locale="en">
            <ClassroomTeacherModal containerProps={props} focusMemoryRef={focusMemoryRef} onClose={onClose} />
        </IntlProvider>,
    );
};

const rowToggles = () => document.querySelectorAll('[data-testid="row-toggle"]');
const backButton = () => document.querySelector('[data-testid="classroom-teacher-back-to-editor"]');

describe('ClassroomTeacherModal — the focus after「← エディタに戻る」(#3281)', () => {
    afterEach(() => {
        mockMenuOpen = true;
        document.body.innerHTML = '';
    });

    test('remembers the row ▼ focused before the button, and puts the focus back there', () => {
        const focusMemoryRef = { current: null };
        const onClose = jest.fn();
        const first = renderModal(focusMemoryRef, onClose);
        act(() => rowToggles()[1].focus());
        // Tab to the button (or click it): the focus moves to the button first.
        act(() => backButton().focus());
        fireEvent.click(backButton());
        expect(onClose).toHaveBeenCalled();
        expect(focusMemoryRef.current).toEqual({ testId: 'row-toggle', index: 1 });

        first.unmount();
        renderModal(focusMemoryRef);
        expect(document.activeElement).toBe(rowToggles()[1]);
    });

    test('a focused element removed before the button (a closed menu) puts the focus on the screen', () => {
        const focusMemoryRef = { current: null };
        const first = renderModal(focusMemoryRef);
        const item = document.querySelector('[data-testid="mock-menu-item"]');
        act(() => item.focus());
        // A ⋮ menu closes on the mousedown before the click on the button.
        act(() => item.remove());
        act(() => backButton().focus());
        fireEvent.click(backButton());
        expect(focusMemoryRef.current).toEqual({ testId: 'mock-menu-item', index: 0 });

        first.unmount();
        mockMenuOpen = false;
        renderModal(focusMemoryRef);
        expect(document.activeElement.tagName).toBe('MAIN');
    });

    test('Escape with nothing open does not hide class management (#3484)', () => {
        const focusMemoryRef = { current: null };
        const onClose = jest.fn();
        renderModal(focusMemoryRef, onClose);
        act(() => rowToggles()[0].focus());
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
        expect(focusMemoryRef.current).toBeNull();
        expect(document.activeElement).toBe(rowToggles()[0]);
    });

    test('Escape closes the open avatar menu only, and the focus goes back to the avatar (#3484)', () => {
        const onClose = jest.fn();
        renderModal({ current: null }, onClose);
        const avatar = () => document.querySelector('[data-testid="classroom-avatar-button"]');
        const popup = () => document.querySelector('[data-testid="classroom-avatar-popup"]');
        fireEvent.click(avatar());
        act(() => document.querySelector('[data-testid="classroom-teacher-logout"]').focus());
        fireEvent.keyDown(document.activeElement, { key: 'Escape', keyCode: 27 });
        expect(popup()).toBeNull();
        expect(document.activeElement).toBe(avatar());
        expect(onClose).not.toHaveBeenCalled();
        // Nothing is open any more: the next Escape does nothing.
        fireEvent.keyDown(document.activeElement, { key: 'Escape', keyCode: 27 });
        expect(onClose).not.toHaveBeenCalled();
    });

    test('pressing the avatar with the notification panel open closes the panel and shows the menu (#5458)', () => {
        const handleCloseNotifications = jest.fn();
        const notificationsCenter = {
            isOpen: true,
            notifications: [],
            unreadCount: 0,
            handleCloseNotifications,
            handleMarkAllRead: jest.fn(),
            handleOpenLink: jest.fn(),
            handleShowAll: jest.fn(),
            handleToggleNotifications: jest.fn(),
        };
        renderModal({ current: null }, jest.fn(), { notificationsCenter });
        const avatar = document.querySelector('[data-testid="classroom-avatar-button"]');
        fireEvent.mouseDown(avatar);
        fireEvent.click(avatar, { detail: 1 });
        expect(handleCloseNotifications).toHaveBeenCalledTimes(1);
        expect(document.querySelector('[data-testid="classroom-teacher-logout"]')).not.toBeNull();
    });

    test('nothing is remembered when nothing was focused before the button', () => {
        const focusMemoryRef = { current: null };
        renderModal(focusMemoryRef);
        act(() => backButton().focus());
        fireEvent.click(backButton());
        expect(focusMemoryRef.current).toBeNull();
    });
});
