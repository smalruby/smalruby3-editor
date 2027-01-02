/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomConfirmDialog from '../../../src/components/classroom-modal/classroom-confirm-dialog.jsx';
import TeacherEvaluation from '../../../src/components/classroom-modal/teacher-evaluation.jsx';
import TeacherAvatarMenu from '../../../src/components/classroom-teacher-modal/teacher-avatar-menu.jsx';
import TeacherNotifications from '../../../src/components/classroom-teacher-modal/teacher-notifications.jsx';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

const notification = (over = {}) => ({
    category: 'personal',
    broadcast: false,
    postedAt: '2026-07-25T01:00:00.000Z',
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
    opened: null,
    target: null,
    unreadCount: 0,
    onBackToList: jest.fn(),
    onClose: jest.fn(),
    onGo: jest.fn(),
    onMarkAllRead: jest.fn(),
    onOpenNotification: jest.fn(),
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

    test('lists items with unread dots and opens the pressed one', () => {
        const onOpenNotification = jest.fn();
        const unread = notification();
        const read = notification({
            notificationId: '2026-07-24T01:00:00.000Z#n0',
            readAt: '2026-07-24T02:00:00.000Z',
            title: '既読のお知らせ',
        });
        renderNotifications({ isOpen: true, notifications: [unread, read], onOpenNotification });

        const unreadItem = screen.getByTestId(`classroom-notification-item-${unread.notificationId}`);
        expect(unreadItem).toHaveTextContent('運営からのお知らせ');
        expect(unreadItem).toHaveTextContent('この課題、みんなの課題に共有しませんか？');
        // Only the unread item carries the dot.
        expect(screen.getAllByTestId('classroom-notification-unread-dot')).toHaveLength(1);

        fireEvent.click(unreadItem);
        expect(onOpenNotification).toHaveBeenCalledWith(unread);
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
// confirmLeave: 説明の青いボタンを押すと、採点の画面と同じく、離れる前の確認が出る。
const Header = ({ confirmLeave = false, onGo = jest.fn(), onLogout = jest.fn() }) => {
    const [isOpen, setOpen] = React.useState(false);
    const [opened, setOpened] = React.useState(null);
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
                        opened={opened}
                        target={opened && { kind: 'classroom', state: 'ok' }}
                        unreadCount={2}
                        onBackToList={() => setOpened(null)}
                        onClose={() => {
                            setOpen(false);
                            setOpened(null);
                        }}
                        onGo={confirmLeave ? () => setAsking(true) : onGo}
                        onOpenNotification={setOpened}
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
const detail = () => screen.queryByTestId('classroom-notification-detail');
const goButton = () => screen.getByTestId('classroom-notification-go');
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
        render(<Header />);
        press(bell());
        press(screen.getByTestId('classroom-notifications-menu-button'));
        press(screen.getByTestId('classroom-notifications-mark-all-read'));
        expect(panel()).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-notifications-menu')).toBeNull();
        press(screen.getByTestId('classroom-notification-item-id-0'));
        expect(detail()).toBeInTheDocument();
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
    ])('離れる前の確認で［キャンセル］を%sで押すと、欄は開いたままで、青いボタンへフォーカスが戻る', (_, push) => {
        render(<Header confirmLeave />);
        press(bell());
        press(screen.getByTestId('classroom-notification-item-id-0'));
        pressWithKeyboard(goButton());
        // 後ろの灰色の所を押しても、確認も欄もそのまま。
        press(screen.getByTestId('leave-dialog').parentElement);
        expect(panel()).toBeInTheDocument();
        push(screen.getByTestId('leave-cancel'));
        expect(screen.queryByTestId('leave-dialog')).toBeNull();
        expect(panel()).toBeInTheDocument();
        expect(document.activeElement).toBe(goButton());
    });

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

// 本物の採点の画面とヘッダー。離れる前の確認は、ダイアログではなく画面の下の行に出る（teacher-grading.md の
// 「離れるとき」）。確かめる・取りやめる・離れるは use-teacher-evaluation.js と同じ形で、外で持つ。
const GradingScreen = ({ onLeft = jest.fn(), view = 'assignment' }) => {
    const [isOpen, setOpen] = React.useState(false);
    const [opened, setOpened] = React.useState(null);
    const closePanel = () => {
        setOpen(false);
        setOpened(null);
    };
    const [toastOpen, setToastOpen] = React.useState(true);
    const [jump, setJump] = React.useState(false);
    const [leaveRequest, setLeaveRequest] = React.useState(null);
    const requestLeave = (action, kind) => setLeaveRequest({ kind, action });
    const guard = (name) => () =>
        requestLeave(() => {
            closePanel();
            onLeft(name);
        }, 'leave');
    // 退室依頼の知らせの「課題を開く」: 知らせは押した時点で消え、確認はそのあとに出る
    // （classroom-teacher-kick-alerts.jsx → containers/classroom-teacher-modal.jsx の effect）。
    React.useEffect(() => {
        if (!jump) return;
        setJump(false);
        guard('toast')();
    }, [jump]);
    return (
        <IntlProvider locale="en">
            <TeacherEscapeScope>
                <div aria-modal="true" role="dialog">
                    <TeacherNotifications
                        {...defaultProps()}
                        isOpen={isOpen}
                        notifications={many(2)}
                        opened={opened}
                        target={opened && { kind: 'classroom', state: 'ok' }}
                        unreadCount={2}
                        onBackToList={() => setOpened(null)}
                        onClose={closePanel}
                        onGo={guard('link')}
                        onOpenNotification={setOpened}
                        onShowAll={guard('all')}
                        onToggle={() => setOpen((v) => !v)}
                    />
                    <TeacherAvatarMenu email="kouji.takao@example.com" onLogout={guard('logout')} />
                    <button data-testid="tab" type="button" onClick={guard('tab')} />
                    <main tabIndex={-1}>
                        <TeacherEvaluation
                            comments={{}}
                            currentId="c1"
                            evalLessons={[{ classroomId: 'c1', assignmentName: '迷路' }]}
                            getCell={() => ({ submitted: true, grade: 'A' })}
                            leaveRequest={leaveRequest}
                            seats={[1]}
                            unsavedWork={{ grades: false, comments: true }}
                            view={view}
                            onBack={jest.fn()}
                            onCancelLeave={() => setLeaveRequest(null)}
                            onConfirmLeave={() => {
                                setLeaveRequest(null);
                                leaveRequest.action();
                            }}
                            onExportAuditCsv={jest.fn()}
                            onExportEvaluationCsv={jest.fn()}
                            onLoadSubmissions={jest.fn()}
                            onRequestLeave={requestLeave}
                            onReturnComments={jest.fn()}
                            onRunAi={jest.fn()}
                            onSetCellGrade={jest.fn()}
                            onSetCellReason={jest.fn()}
                            onSetComment={jest.fn()}
                        />
                    </main>
                </div>
                {/* クラス管理の外（メニューバーなど）。 */}
                <button data-testid="behind" type="button" onClick={guard('behind')} />
                {toastOpen && (
                    <button
                        data-testid="toast"
                        type="button"
                        onClick={() => {
                            setToastOpen(false);
                            setJump(true);
                        }}
                    />
                )}
            </TeacherEscapeScope>
        </IntlProvider>
    );
};

// マウスで押す。ブラウザと同じく、押したボタンへフォーカスも移る。
const pressAndFocus = (el) => {
    fireEvent.mouseDown(el);
    act(() => el.focus());
    fireEvent.mouseUp(el);
    fireEvent.click(el, { detail: 1 });
};
const question = () => screen.queryByTestId('classroom-eval-leave-confirm-message');
const stay = () => screen.getByTestId('classroom-eval-leave-cancel');
const leave = () => screen.getByTestId('classroom-eval-leave-confirm');

describe.each([
    ['マウス', pressAndFocus],
    ['キーボード', pressWithKeyboard],
])('採点の画面の離れる前の確認と、お知らせの欄（%s・#5481）', (_, push) => {
    test('お知らせの青いボタン →［採点を続ける］で、欄は開いたまま、青いボタンへフォーカスが戻る', () => {
        const onLeft = jest.fn();
        render(<GradingScreen onLeft={onLeft} />);
        push(bell());
        push(screen.getByTestId('classroom-notification-item-id-1'));
        push(goButton());
        expect(stay()).toHaveFocus();
        push(stay());
        expect(question()).toBeNull();
        expect(panel()).toBeInTheDocument();
        expect(goButton()).toHaveFocus();
        expect(onLeft).not.toHaveBeenCalled();
    });

    test('⋮ の「お知らせを開く」→［採点を続ける］で、欄は開いたまま、⋮ へフォーカスが戻る', () => {
        render(<GradingScreen />);
        push(bell());
        push(screen.getByTestId('classroom-notifications-menu-button'));
        push(screen.getByTestId('classroom-notifications-open-all'));
        push(stay());
        expect(panel()).toBeInTheDocument();
        expect(screen.getByTestId('classroom-notifications-menu-button')).toHaveFocus();
    });

    test('確認の［採点結果を書き出す］を押しても、欄も確認もそのまま', () => {
        render(<GradingScreen />);
        push(bell());
        push(screen.getByTestId('classroom-notification-item-id-0'));
        push(goButton());
        push(screen.getByTestId('classroom-eval-leave-export'));
        expect(panel()).toBeInTheDocument();
        expect(question()).toBeInTheDocument();
    });

    test('［離れる］を押すと、お知らせの行き先へ移り、欄が閉じる', () => {
        const onLeft = jest.fn();
        render(<GradingScreen onLeft={onLeft} />);
        push(bell());
        push(screen.getByTestId('classroom-notification-item-id-0'));
        push(goButton());
        push(leave());
        expect(onLeft.mock.calls).toEqual([['link']]);
        expect(panel()).toBeNull();
        expect(question()).toBeNull();
    });

    test('確認と欄を出したまま名前を押すと欄が閉じ、［ログアウト］→［離れる］でログアウトできる', () => {
        const onLeft = jest.fn();
        render(<GradingScreen onLeft={onLeft} />);
        push(bell());
        push(screen.getByTestId('classroom-notification-item-id-0'));
        push(goButton());
        push(avatar());
        expect(panel()).toBeNull();
        push(screen.getByTestId('classroom-teacher-logout'));
        push(leave());
        expect(onLeft.mock.calls).toEqual([['logout']]);
    });

    test('先に出ていた確認は外側のまま。押すと、あとから開いた欄が閉じる', () => {
        render(<GradingScreen />);
        push(screen.getByTestId('tab'));
        push(bell());
        push(stay());
        expect(panel()).toBeNull();
        expect(screen.getByTestId('tab')).toHaveFocus();
    });

    test('ほかの確認が出ていても、お知らせを押して出し直した確認なら、欄は開いたまま', () => {
        render(<GradingScreen />);
        push(screen.getByTestId('tab'));
        push(bell());
        push(screen.getByTestId('classroom-notification-item-id-0'));
        push(goButton());
        expect(stay()).toHaveFocus();
        push(stay());
        expect(panel()).toBeInTheDocument();
        expect(goButton()).toHaveFocus();
    });

    test('ヘッダーの「クラス管理」→［採点を続ける］で、押したところへフォーカスが戻る', () => {
        render(<GradingScreen />);
        const crumb = screen.getByTestId('classroom-breadcrumb-class-list');
        push(crumb);
        expect(stay()).toHaveFocus();
        push(stay());
        expect(question()).toBeNull();
        expect(crumb).toHaveFocus();
    });

    test('名前のメニューの［ログアウト］→［採点を続ける］で、名前のボタンへフォーカスが戻る (#5582)', () => {
        render(<GradingScreen />);
        push(avatar());
        push(screen.getByTestId('classroom-teacher-logout'));
        push(stay());
        expect(question()).toBeNull();
        expect(popup()).toBeNull();
        expect(avatar()).toHaveFocus();
    });

    test('［キャンセル］→［採点を続ける］で、戻ってきた［キャンセル］へフォーカスが戻る (#5486)', () => {
        render(<GradingScreen view="book" />);
        push(screen.getByTestId('classroom-evaluation-cancel'));
        expect(screen.queryByTestId('classroom-evaluation-cancel')).toBeNull();
        push(stay());
        expect(question()).toBeNull();
        expect(screen.getByTestId('classroom-evaluation-cancel')).toHaveFocus();
    });

    test('［読み込む］→［採点を続ける］で、戻ってきた［読み込む］へフォーカスが戻る (#5486)', () => {
        render(<GradingScreen />);
        push(screen.getByTestId('classroom-eval-load'));
        expect(screen.queryByTestId('classroom-eval-load')).toBeNull();
        push(stay());
        expect(question()).toBeNull();
        expect(screen.getByTestId('classroom-eval-load')).toHaveFocus();
    });

    test('退室依頼の知らせの「課題を開く」→［採点を続ける］で、採点の画面へフォーカスが移る (#5486)', () => {
        render(<GradingScreen />);
        push(screen.getByTestId('toast'));
        expect(screen.queryByTestId('toast')).toBeNull();
        expect(stay()).toHaveFocus();
        push(stay());
        expect(question()).toBeNull();
        expect(screen.getByRole('main')).toHaveFocus();
    });

    test('［キャンセル］→［戻る］では、フォーカスを［キャンセル］へ戻さない (#5486)', () => {
        render(<GradingScreen view="book" />);
        push(screen.getByTestId('classroom-evaluation-cancel'));
        push(leave());
        expect(question()).toBeNull();
        expect(screen.getByTestId('classroom-evaluation-cancel')).not.toHaveFocus();
    });

    test('クラス管理の外から出した確認では、［採点を続ける］で後ろの画面ではなく採点の画面へフォーカスを移す', () => {
        render(<GradingScreen />);
        push(screen.getByTestId('behind'));
        push(stay());
        expect(question()).toBeNull();
        expect(screen.getByTestId('behind')).not.toHaveFocus();
        expect(screen.getByRole('main')).toHaveFocus();
    });
});

describe('採点の画面の離れる前の確認と、お知らせの欄 (#5481)', () => {
    test('確認の文や、ボタンのあいだを押しても、欄は閉じない', () => {
        render(<GradingScreen />);
        press(bell());
        press(screen.getByTestId('classroom-notification-item-id-0'));
        press(goButton());
        press(question());
        expect(panel()).toBeInTheDocument();
        press(screen.getByTestId('classroom-eval-leave').parentElement);
        expect(panel()).toBeInTheDocument();
    });

    test('Esc は、確認を残して、説明 → 欄の順に閉じる', () => {
        render(<GradingScreen />);
        pressAndFocus(bell());
        pressAndFocus(screen.getByTestId('classroom-notification-item-id-0'));
        pressAndFocus(goButton());
        pressEscape(fireEvent);
        expect(detail()).toBeNull();
        expect(panel()).toBeInTheDocument();
        pressEscape(fireEvent);
        expect(panel()).toBeNull();
        expect(question()).toBeInTheDocument();
        expect(bell()).toHaveFocus();
    });
});

describe('見出しと説明 (#5981)', () => {
    const important = notification({
        notificationId: 'i1',
        category: 'important',
        broadcast: true,
        title: '大事な題',
        postedAt: '2027-01-05T00:00:00.000Z',
    });
    const suggestion = notification({ notificationId: 's1', type: 'share_suggestion', body: '共有しませんか？' });
    const show = (props) => renderNotifications({ isOpen: true, notifications: [important, suggestion], ...props });
    const ok = (kind, more = {}) => ({ kind, state: 'ok', ...more });

    test('中身のある見出しだけを、決まった順に出す', () => {
        show();
        const headings = screen.getAllByTestId(/classroom-notifications-section-/);
        expect(headings.map((h) => h.textContent)).toEqual(['Important', 'For you']);
    });

    test('読み込み中と、読めなかったことを伝える。読めた分は出す', () => {
        show({ notifications: [], loading: true });
        expect(screen.getByTestId('classroom-notifications-loading')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-notifications-empty')).toBeNull();
    });

    test('読めなかったときは「ありません」と言わない', () => {
        show({ notifications: [], failed: true });
        expect(screen.getByTestId('classroom-notifications-failed')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-notifications-empty')).toBeNull();
    });

    test('一部だけ読めなかったときは、読めた分と、読めなかったことの両方を出す', () => {
        show({ failed: true });
        expect(screen.getByTestId('classroom-notifications-failed')).toBeInTheDocument();
        expect(screen.getByTestId('classroom-notification-item-i1')).toBeInTheDocument();
    });

    test('説明は、一覧の代わりに出る。見出しの名前・題・本文・青いボタン', () => {
        const onGo = jest.fn();
        show({ opened: important, target: ok('classroom'), onGo });
        const shown = screen.getByTestId('classroom-notification-detail');
        expect(shown).toHaveTextContent('Important');
        expect(shown).toHaveTextContent('大事な題');
        expect(screen.queryByTestId('classroom-notification-item-i1')).toBeNull();
        expect(screen.queryByTestId('classroom-notifications-menu-button')).toBeNull();
        expect(goButton()).toHaveTextContent('Open the assignment');
        fireEvent.click(goButton());
        expect(onGo).toHaveBeenCalledWith(important);
    });

    test.each([
        ['share', 'Open the sharing screen'],
        ['post', 'Open your post'],
    ])('青いボタンの文字（%s）', (kind, label) => {
        show({ opened: suggestion, target: ok(kind) });
        expect(goButton()).toHaveTextContent(label);
    });

    test('共有のすすめだけ、共有するときにすることを出す', () => {
        const { unmount } = show({ opened: suggestion, target: ok('share') });
        expect(screen.getByTestId('classroom-notification-share-steps').querySelectorAll('li')).toHaveLength(3);
        unmount();
        show({ opened: important, target: ok('classroom') });
        expect(screen.queryByTestId('classroom-notification-share-steps')).toBeNull();
    });

    test('使い方のページは、新しいタブで開くリンク', () => {
        show({ opened: important, target: ok('guide', { href: 'https://smalruby.app/guide/' }) });
        expect(goButton().tagName).toBe('A');
        expect(goButton()).toHaveAttribute('href', 'https://smalruby.app/guide/');
        expect(goButton()).toHaveAttribute('target', '_blank');
        expect(goButton()).toHaveAttribute('rel', 'noopener noreferrer');
    });

    test.each([
        ['classroom', 'notFound', 'could not be found'],
        ['classroom', 'archived', 'archived'],
        ['share', 'classArchived', 'class'],
        ['post', 'postNotFound', 'This post could not be found'],
        ['post', 'postNotMine', 'Only the teacher who shared'],
    ])('行き先が無いとき（%s・%s）は、ボタンの代わりに理由', (kind, state, text) => {
        show({ opened: suggestion, target: { kind, state } });
        expect(screen.getByTestId('classroom-notification-reason')).toHaveTextContent(text);
        expect(screen.queryByTestId('classroom-notification-go')).toBeNull();
        expect(screen.queryByTestId('classroom-notification-share-steps')).toBeNull();
    });

    test('押したボタンが理由に変わったら、フォーカスは題へ移る（パネルの後ろへ落ちない）', () => {
        const draw = (state) => (
            <IntlProvider locale="en">
                <TeacherNotifications
                    {...defaultProps()}
                    isOpen
                    notifications={[important]}
                    opened={important}
                    target={{ kind: 'classroom', state }}
                />
            </IntlProvider>
        );
        const { rerender } = render(draw('ok'));
        act(() => goButton().focus());
        rerender(draw('notFound'));
        expect(screen.getByRole('heading', { name: '大事な題' })).toHaveFocus();
    });

    test('確かめ中はボタンも理由も出さない。確かめられなければボタンを出す', () => {
        const { unmount } = show({ opened: important, target: { kind: 'classroom', state: 'checking' } });
        expect(screen.queryByTestId('classroom-notification-go')).toBeNull();
        expect(screen.getByTestId('classroom-notification-checking')).toBeInTheDocument();
        unmount();
        show({ opened: important, target: { kind: 'classroom', state: 'unknown' } });
        expect(goButton()).toBeInTheDocument();
    });

    test('行き先の無いお知らせは、本文だけ', () => {
        show({ opened: important, target: null });
        for (const id of ['go', 'reason', 'checking']) {
            expect(screen.queryByTestId(`classroom-notification-${id}`)).toBeNull();
        }
    });

    test('ほかの作業の途中は、移るボタンだけを押せなくする', () => {
        show({ disabled: true, opened: important, target: ok('classroom') });
        expect(goButton()).toBeDisabled();
        expect(screen.getByTestId('classroom-notification-back')).toBeEnabled();
    });

    test('説明を開くと題へ、「← お知らせの一覧」と Esc で戻ると押した項目へフォーカスが移る', () => {
        render(<Header />);
        for (const back of [
            () => pressWithKeyboard(screen.getByTestId('classroom-notification-back')),
            () => pressEscape(fireEvent),
        ]) {
            if (!panel()) pressWithKeyboard(bell());
            pressWithKeyboard(screen.getByTestId('classroom-notification-item-id-1'));
            expect(screen.getByRole('heading', { name: 'お知らせ1' })).toHaveFocus();
            back();
            expect(detail()).toBeNull();
            expect(panel()).toBeInTheDocument();
            expect(screen.getByTestId('classroom-notification-item-id-1')).toHaveFocus();
        }
        pressEscape(fireEvent);
        expect(panel()).toBeNull();
        expect(bell()).toHaveFocus();
    });

    test('説明の ✕ はパネルを閉じ、フォーカスをベルへ戻す', () => {
        render(<Header />);
        press(bell());
        press(screen.getByTestId('classroom-notification-item-id-0'));
        pressWithKeyboard(screen.getByTestId('classroom-notification-close'));
        expect(panel()).toBeNull();
        expect(bell()).toHaveFocus();
    });
});
