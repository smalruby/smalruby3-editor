/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherNotifications from '../../../src/components/classroom-teacher-modal/teacher-notifications.jsx';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

const notification = (over = {}) => ({
    notificationId: '2026-07-25T01:00:00.000Z#n1',
    type: 'admin_message',
    title: '運営からのお知らせ',
    body: 'この課題、みんなの課題に共有しませんか？',
    link: { kind: 'classroom', classroomId: 'c1' },
    readAt: null,
    createdAt: '2026-07-25T01:00:00.000Z',
    ...over,
});

const defaultProps = () => ({
    isOpen: false,
    notifications: [],
    unreadCount: 0,
    onClose: jest.fn(),
    onMarkAllRead: jest.fn(),
    onOpenLink: jest.fn(),
    onShowAll: jest.fn(),
    onToggle: jest.fn(),
});

const many = (n) =>
    Array.from({ length: n }, (_, i) => notification({ notificationId: `id-${i}`, title: `お知らせ${i}` }));

const renderNotifications = (props) =>
    render(
        <IntlProvider locale="en">
            <TeacherNotifications {...defaultProps()} {...props} />
        </IntlProvider>,
    );

describe('TeacherNotifications (EPIC #1111)', () => {
    test('renders the bell without a badge when everything is read', () => {
        renderNotifications({});
        expect(screen.getByTestId('classroom-notifications-button')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-notifications-badge')).not.toBeInTheDocument();
        expect(screen.queryByTestId('classroom-notifications-panel')).not.toBeInTheDocument();
    });

    test('shows the unread badge (9+ past nine) and toggles on click', () => {
        const onToggle = jest.fn();
        renderNotifications({ unreadCount: 3, onToggle });
        expect(screen.getByTestId('classroom-notifications-badge')).toHaveTextContent('3');
        fireEvent.click(screen.getByTestId('classroom-notifications-button'));
        expect(onToggle).toHaveBeenCalled();
    });

    test('caps the badge at 9+', () => {
        renderNotifications({ unreadCount: 12 });
        expect(screen.getByTestId('classroom-notifications-badge')).toHaveTextContent('9+');
    });

    test('open panel with no items shows the empty state', () => {
        renderNotifications({ isOpen: true });
        expect(screen.getByTestId('classroom-notifications-panel')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-notifications-empty')).toBeInTheDocument();
    });

    test('lists items with unread dots and forwards the link on click', () => {
        const onOpenLink = jest.fn();
        const unread = notification();
        const read = notification({
            notificationId: '2026-07-24T01:00:00.000Z#n0',
            readAt: '2026-07-24T02:00:00.000Z',
            title: '既読のお知らせ',
        });
        renderNotifications({ isOpen: true, notifications: [unread, read], onOpenLink });

        const unreadItem = screen.getByTestId(`classroom-notification-item-${unread.notificationId}`);
        expect(unreadItem).toHaveTextContent('運営からのお知らせ');
        expect(unreadItem).toHaveTextContent('この課題、みんなの課題に共有しませんか？');
        // Only the unread item carries the dot.
        expect(screen.getAllByTestId('classroom-notification-unread-dot')).toHaveLength(1);

        fireEvent.click(unreadItem);
        expect(onOpenLink).toHaveBeenCalledWith({ kind: 'classroom', classroomId: 'c1' });
    });

    test('パネルは先頭5件のみプレビュー表示する (#1111)', () => {
        renderNotifications({ isOpen: true, notifications: many(8) });
        expect(screen.getAllByTestId(/classroom-notification-item-/)).toHaveLength(5);
    });

    test('「その他」メニューの記号は、クラス管理のほかの画面と同じ ⋮ (#1925)', () => {
        renderNotifications({ isOpen: true, notifications: many(1) });
        expect(screen.getByTestId('classroom-notifications-menu-button').textContent).toBe('⋮');
    });

    test('⋮メニューから「すべて既読にする」「お知らせを開く」を選べる (#1111 レビュー)', () => {
        const onMarkAllRead = jest.fn();
        const onShowAll = jest.fn();
        renderNotifications({ isOpen: true, notifications: many(3), unreadCount: 3, onMarkAllRead, onShowAll });
        // メニューは閉じている。
        expect(screen.queryByTestId('classroom-notifications-menu')).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId('classroom-notifications-menu-button'));
        // すべて既読にする
        fireEvent.click(screen.getByTestId('classroom-notifications-mark-all-read'));
        expect(onMarkAllRead).toHaveBeenCalled();
        // 再度開いて お知らせを開く
        fireEvent.click(screen.getByTestId('classroom-notifications-menu-button'));
        fireEvent.click(screen.getByTestId('classroom-notifications-open-all'));
        expect(onShowAll).toHaveBeenCalled();
    });

    test('クラス管理の外では、Esc はメニューもパネルも止めない', () => {
        const onModalKeyDown = jest.fn();
        render(
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions
            <div onKeyDown={onModalKeyDown}>
                <IntlProvider locale="en">
                    <TeacherNotifications {...defaultProps()} isOpen notifications={many(1)} unreadCount={1} />
                </IntlProvider>
            </div>,
        );
        fireEvent.click(screen.getByTestId('classroom-notifications-menu-button'));
        fireEvent.keyDown(screen.getByTestId('classroom-notifications-open-all'), { key: 'Escape', keyCode: 27 });
        expect(onModalKeyDown).toHaveBeenCalledTimes(1);
    });

    test('Esc は ⋮ のメニューを先に閉じ、次にパネルを閉じてフォーカスをベルへ戻す (#3484)', () => {
        const Panel = () => {
            const [isOpen, setOpen] = React.useState(false);
            return (
                <IntlProvider locale="en">
                    <TeacherEscapeScope>
                        <TeacherNotifications
                            {...defaultProps()}
                            isOpen={isOpen}
                            notifications={many(1)}
                            unreadCount={1}
                            onClose={() => setOpen(false)}
                            onToggle={() => setOpen((v) => !v)}
                        />
                    </TeacherEscapeScope>
                </IntlProvider>
            );
        };
        render(<Panel />);
        fireEvent.click(screen.getByTestId('classroom-notifications-button'));
        fireEvent.click(screen.getByTestId('classroom-notifications-menu-button'));
        screen.getByTestId('classroom-notifications-open-all').focus();
        pressEscape(fireEvent);
        expect(screen.queryByTestId('classroom-notifications-menu')).toBeNull();
        expect(screen.getByTestId('classroom-notifications-panel')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-notifications-menu-button')).toHaveFocus();
        pressEscape(fireEvent);
        expect(screen.queryByTestId('classroom-notifications-panel')).toBeNull();
        expect(screen.getByTestId('classroom-notifications-button')).toHaveFocus();
    });

    test('⋮メニューの項目を押すと、メニューを閉じてフォーカスを ⋮ へ移す (#3018)', () => {
        renderNotifications({ isOpen: true, notifications: many(3), unreadCount: 3 });
        fireEvent.click(screen.getByTestId('classroom-notifications-menu-button'));
        const item = screen.getByTestId('classroom-notifications-mark-all-read');
        item.focus();
        fireEvent.click(item);
        expect(screen.queryByTestId('classroom-notifications-menu')).not.toBeInTheDocument();
        expect(document.activeElement).toBe(screen.getByTestId('classroom-notifications-menu-button'));
    });

    test('未読0なら「すべて既読にする」は無効。1件でも一覧は件数に依らず開ける', () => {
        renderNotifications({ isOpen: true, notifications: many(1), unreadCount: 0 });
        fireEvent.click(screen.getByTestId('classroom-notifications-menu-button'));
        expect(screen.getByTestId('classroom-notifications-mark-all-read')).toBeDisabled();
        expect(screen.getByTestId('classroom-notifications-open-all')).toBeEnabled();
    });

    // #4335: ほかのメニュー（⋮・＋ 作成・アバター・［ほかの課題にする］）と同じく、外側のクリックで閉じる。
    const OpenablePanel = () => {
        const [isOpen, setOpen] = React.useState(true);
        return (
            <IntlProvider locale="en">
                <div>
                    <button data-testid="outside" type="button">
                        {'outside'}
                    </button>
                    <TeacherNotifications
                        {...defaultProps()}
                        isOpen={isOpen}
                        notifications={many(2)}
                        unreadCount={2}
                        onClose={() => setOpen(false)}
                        onToggle={() => setOpen((v) => !v)}
                    />
                </div>
            </IntlProvider>
        );
    };

    test('外側のクリックでパネルを閉じる (#4335)', () => {
        render(<OpenablePanel />);
        expect(screen.getByTestId('classroom-notifications-panel')).toBeInTheDocument();
        fireEvent.mouseDown(screen.getByTestId('outside'));
        expect(screen.queryByTestId('classroom-notifications-panel')).toBeNull();
    });

    test('パネルの中のクリックでは閉じない。ベルの押し直しで閉じて、また開かない (#4335)', () => {
        render(<OpenablePanel />);
        fireEvent.mouseDown(screen.getByTestId('classroom-notification-item-id-0'));
        fireEvent.mouseDown(screen.getByTestId('classroom-notifications-menu-button'));
        fireEvent.click(screen.getByTestId('classroom-notifications-menu-button'));
        fireEvent.mouseDown(screen.getByTestId('classroom-notifications-open-all'));
        expect(screen.getByTestId('classroom-notifications-panel')).toBeInTheDocument();
        const bell = screen.getByTestId('classroom-notifications-button');
        fireEvent.mouseDown(bell);
        fireEvent.click(bell);
        expect(screen.queryByTestId('classroom-notifications-panel')).toBeNull();
    });

    test('閉じているときの外側のクリックでは onClose も onToggle も呼ばない (#4335)', () => {
        const onClose = jest.fn();
        const onToggle = jest.fn();
        renderNotifications({ onClose, onToggle });
        fireEvent.mouseDown(document.body);
        expect(onClose).not.toHaveBeenCalled();
        expect(onToggle).not.toHaveBeenCalled();
    });

    test('外側のクリックでは onToggle ではなく onClose を呼ぶ (#4335)', () => {
        const onClose = jest.fn();
        const onToggle = jest.fn();
        renderNotifications({ isOpen: true, onClose, onToggle });
        fireEvent.mouseDown(document.body);
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onToggle).not.toHaveBeenCalled();
    });
});
