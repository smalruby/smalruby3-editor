/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomConfirmDialog from '../../../src/components/classroom-modal/classroom-confirm-dialog.jsx';
import TeacherAvatarMenu from '../../../src/components/classroom-teacher-modal/teacher-avatar-menu.jsx';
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
});

// ヘッダーの右端と同じ並び（ベル → 名前）。開け閉めの状態は、実際と同じく外で持つ。
// confirmLeave: お知らせ 1 件を押すと、採点の画面と同じく、離れる前の確認が出る。
const Header = ({ confirmLeave = false, onOpenLink = jest.fn(), onLogout = jest.fn() }) => {
    const [isOpen, setOpen] = React.useState(false);
    const [asking, setAsking] = React.useState(false);
    return (
        <IntlProvider locale="en">
            <TeacherEscapeScope>
                {/* クラス管理そのものも aria-modal（react-modal）。 */}
                <div aria-modal="true" role="dialog">
                    <TeacherNotifications
                        {...defaultProps()}
                        isOpen={isOpen}
                        notifications={many(2)}
                        unreadCount={2}
                        onClose={() => setOpen(false)}
                        onOpenLink={confirmLeave ? () => setAsking(true) : onOpenLink}
                        onToggle={() => setOpen((v) => !v)}
                    />
                    {asking && (
                        <ClassroomConfirmDialog
                            cancelLabel="Cancel"
                            cancelTestId="leave-cancel"
                            confirmLabel="Leave"
                            testId="leave-dialog"
                            title="Leave?"
                            onCancel={() => setAsking(false)}
                            onConfirm={jest.fn()}
                        />
                    )}
                    <TeacherAvatarMenu email="kouji.takao@example.com" onLogout={onLogout} />
                    <button data-testid="outside" type="button" />
                    <div data-testid="earlier-backdrop">
                        <div aria-modal="true" role="dialog">
                            <button data-testid="earlier-dialog" type="button" />
                        </div>
                    </div>
                </div>
            </TeacherEscapeScope>
        </IntlProvider>
    );
};

// マウスで押す（ブラウザと同じ順。マウスの click は detail が 1）。
const press = (el) => {
    fireEvent.mouseDown(el);
    fireEvent.mouseUp(el);
    fireEvent.click(el, { detail: 1 });
};
// キーボードで押す（フォーカスのあるボタンに、detail が 0 の click だけが届く）。
const pressWithKeyboard = (el) => {
    act(() => el.focus());
    fireEvent.click(el, { detail: 0 });
};
const bell = () => screen.getByTestId('classroom-notifications-button');
const avatar = () => screen.getByTestId('classroom-avatar-button');
const panel = () => screen.queryByTestId('classroom-notifications-panel');
const popup = () => screen.queryByTestId('classroom-avatar-popup');

describe('お知らせの欄の外側を押したとき (#5458)', () => {
    test('名前を押すと欄が閉じ、名前のメニューの［ログアウト］を押せる', () => {
        const onLogout = jest.fn();
        render(<Header onLogout={onLogout} />);
        press(bell());
        expect(panel()).toBeInTheDocument();
        press(avatar());
        expect(panel()).toBeNull();
        press(screen.getByTestId('classroom-teacher-logout'));
        expect(onLogout).toHaveBeenCalledTimes(1);
    });

    test('キーボードで名前を押したとき（mousedown が無い）も欄が閉じる', () => {
        render(<Header />);
        press(bell());
        pressWithKeyboard(avatar());
        expect(panel()).toBeNull();
        expect(popup()).toBeInTheDocument();
    });

    test('名前のメニューを開いたままキーボードでベルを押すと、名前のメニューが閉じる', () => {
        render(<Header />);
        press(avatar());
        pressWithKeyboard(bell());
        expect(popup()).toBeNull();
        expect(panel()).toBeInTheDocument();
    });

    test('画面のほかの所を押すと閉じる', () => {
        render(<Header />);
        press(bell());
        press(screen.getByTestId('outside'));
        expect(panel()).toBeNull();
    });

    test('先に開いていたダイアログの中や、その後ろの灰色の所を押すと閉じる', () => {
        render(<Header />);
        press(bell());
        press(screen.getByTestId('earlier-dialog'));
        expect(panel()).toBeNull();
        press(bell());
        press(screen.getByTestId('earlier-backdrop'));
        expect(panel()).toBeNull();
    });

    test('ベルをもう一度押すと閉じる（外側の扱いと重なって開き直さない）', () => {
        render(<Header />);
        press(bell());
        press(bell());
        expect(panel()).toBeNull();
    });

    test('欄の中を押しても閉じない。⋮ のメニューとお知らせ 1 件は、いままでどおり', () => {
        const onOpenLink = jest.fn();
        render(<Header onOpenLink={onOpenLink} />);
        press(bell());
        press(screen.getByTestId('classroom-notifications-menu-button'));
        press(screen.getByTestId('classroom-notifications-mark-all-read'));
        expect(panel()).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-notifications-menu')).toBeNull();
        press(screen.getByTestId('classroom-notification-item-id-0'));
        expect(onOpenLink).toHaveBeenCalledTimes(1);
        expect(panel()).toBeInTheDocument();
    });

    test('キーボードで ⋮ の項目を押しても、欄は開いたまま', () => {
        render(<Header />);
        press(bell());
        pressWithKeyboard(screen.getByTestId('classroom-notifications-menu-button'));
        pressWithKeyboard(screen.getByTestId('classroom-notifications-mark-all-read'));
        expect(panel()).toBeInTheDocument();
    });

    test('欄の中から外へドラッグして離しても閉じない', () => {
        render(<Header />);
        press(bell());
        fireEvent.mouseDown(screen.getByTestId('classroom-notification-item-id-0'));
        // 押した所と離した所が違うと、click は両方を含む親に届く。
        fireEvent.click(document.body, { detail: 1 });
        expect(panel()).toBeInTheDocument();
    });

    test.each([
        ['マウス', press],
        ['キーボード', pressWithKeyboard],
    ])(
        '離れる前の確認で［キャンセル］を%sで押すと、欄は開いたままで、押したお知らせへフォーカスが戻る',
        (_, push) => {
            render(<Header confirmLeave />);
            press(bell());
            const item = screen.getByTestId('classroom-notification-item-id-0');
            pressWithKeyboard(item);
            // 後ろの灰色の所を押しても、確認も欄もそのまま。
            press(screen.getByTestId('leave-dialog').parentElement);
            expect(panel()).toBeInTheDocument();
            push(screen.getByTestId('leave-cancel'));
            expect(screen.queryByTestId('leave-dialog')).toBeNull();
            expect(panel()).toBeInTheDocument();
            expect(document.activeElement).toBe(item);
        },
    );

    test('ファイルの保存が終わったとき（プログラムからのクリック）は閉じない', () => {
        render(<Header />);
        press(bell());
        // use-teacher-submissions.js の saveZip と同じ形。
        const link = document.createElement('a');
        document.body.appendChild(link);
        act(() => link.click());
        link.remove();
        expect(panel()).toBeInTheDocument();
    });
});
