/* eslint-env jest */
/**
 * 大事なお知らせの帯 (#5982 / EPIC #5903 A1・A2)。何を出すか（新しい 1 件と残りの数）・× は 1 件だけ・開いたあとの
 * フォーカス。見た目と高さは tools/playwright-verify/verify-notification-center.mjs の band。
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomTeacherModal from '../../../src/components/classroom-teacher-modal/classroom-teacher-modal.jsx';
import TeacherImportantBand from '../../../src/components/classroom-teacher-modal/teacher-important-band.jsx';
import TeacherNotifications from '../../../src/components/classroom-teacher-modal/teacher-notifications.jsx';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div>{children}</div>,
}));
jest.mock('../../../src/components/classroom-modal/teacher-class-list.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-class-list" />,
}));

const important = (id, over = {}) => ({
    notificationId: id,
    category: 'important',
    broadcast: true,
    title: `題 ${id}`,
    body: '本文',
    readAt: null,
    dismissedAt: null,
    postedAt: '2027-01-01T00:00:00.000Z',
    ...over,
});
const handlers = () => ({ onDismiss: jest.fn(), onOpenDetail: jest.fn(), onOpenList: jest.fn() });
const renderBand = (notifications, props = handlers(), locale = 'ja') => {
    const view = (list) => (
        <IntlProvider locale={locale} messages={locale === 'ja' ? ja : en}>
            <TeacherImportantBand notifications={list} {...props} />
        </IntlProvider>
    );
    const { rerender } = render(view(notifications));
    return { props, setNotifications: (list) => rerender(view(list)) };
};
const band = () => screen.queryByTestId('classroom-important-band');
const closeButton = () => screen.getByTestId('classroom-important-band-close');
const moreButton = () => screen.queryByTestId('classroom-important-band-more');
const detailButton = () => screen.getByTestId('classroom-important-band-detail');

describe('帯に出すもの', () => {
    test('大事なお知らせが無ければ、何も出さない', () => {
        renderBand([important('news', { category: 'news' }), important('mine', { category: 'personal' })]);
        expect(band()).toBeNull();
    });

    test('1 件なら題だけ。「ほか N 件」は出さない', () => {
        renderBand([important('a')]);
        expect(band()).toHaveTextContent('大事なお知らせ');
        expect(band()).toHaveTextContent('題 a');
        expect(moreButton()).toBeNull();
    });

    test('2 件以上は先頭の 1 件と、まだ閉じていない残りの数', () => {
        renderBand([important('a'), important('b'), important('closed', { dismissedAt: 'x' }), important('c')]);
        expect(band()).toHaveTextContent('題 a');
        expect(moreButton()).toHaveTextContent('ほか 2 件');
    });

    test('既読でも、閉じるまでは出す', () => {
        renderBand([important('a', { readAt: 'x' })]);
        expect(band()).toHaveTextContent('題 a');
    });

    test('英語の文', () => {
        renderBand([important('a'), important('b')], handlers(), 'en');
        expect(moreButton()).toHaveTextContent('1 more');
        expect(detailButton()).toHaveTextContent('Details');
    });
});

describe('帯のボタン', () => {
    test('× は出ている 1 件だけを閉じ、次の 1 件が出てもフォーカスは × のまま', () => {
        const { props, setNotifications } = renderBand([important('a'), important('b')]);
        closeButton().focus();
        fireEvent.click(closeButton());
        expect(props.onDismiss.mock.calls).toEqual([['a']]);
        setNotifications([important('a', { dismissedAt: 'x' }), important('b')]);
        expect(band()).toHaveTextContent('題 b');
        expect(closeButton()).toHaveFocus();
        expect(closeButton()).toHaveAccessibleName('「題 b」を閉じる');
    });

    test('× を続けて 2 回押しても（ダブルクリック）、次の 1 件は閉じない', () => {
        const { props, setNotifications } = renderBand([important('a'), important('b')]);
        fireEvent.click(closeButton(), { detail: 1 });
        setNotifications([important('b')]);
        fireEvent.click(closeButton(), { detail: 2 });
        expect(props.onDismiss.mock.calls).toEqual([['a']]);
    });

    test('［くわしく］は出ている 1 件を、「ほか N 件」は一覧を開く。押したボタンも渡す', () => {
        const notifications = [important('a'), important('b')];
        const { props } = renderBand(notifications);
        fireEvent.click(detailButton());
        expect(props.onOpenDetail).toHaveBeenCalledWith(notifications[0], detailButton());
        fireEvent.click(moreButton());
        expect(props.onOpenList).toHaveBeenCalledWith(moreButton());
        expect(props.onDismiss).not.toHaveBeenCalled();
    });
});

// 帯とベルのパネルを、クラス管理と同じく外で持った状態でつなぐ。
const BandAndBell = () => {
    const openerRef = React.useRef(null);
    const [panel, setPanel] = React.useState({ isOpen: false, opened: null });
    const notifications = [important('a'), important('b')];
    const openPanel = (opener, opened = null) => {
        openerRef.current = opener;
        setPanel({ isOpen: true, opened });
    };
    return (
        <IntlProvider locale="ja" messages={ja}>
            <TeacherEscapeScope>
                <TeacherNotifications
                    isOpen={panel.isOpen}
                    notifications={notifications}
                    opened={panel.opened}
                    openerRef={openerRef}
                    unreadCount={2}
                    onBackToList={() => openPanel(openerRef.current)}
                    onClose={() => setPanel({ isOpen: false, opened: null })}
                    onGo={jest.fn()}
                    onMarkAllRead={jest.fn()}
                    onOpenNotification={(n) => openPanel(openerRef.current, n)}
                    onShowAll={jest.fn()}
                    onToggle={() => (panel.isOpen ? setPanel({ isOpen: false, opened: null }) : openPanel(null))}
                />
                <TeacherImportantBand
                    notifications={notifications}
                    onDismiss={jest.fn()}
                    onOpenDetail={(n, opener) => openPanel(opener, n)}
                    onOpenList={(opener) => openPanel(opener)}
                />
            </TeacherEscapeScope>
        </IntlProvider>
    );
};
const press = (el) => {
    fireEvent.mouseDown(el);
    act(() => el.focus());
    fireEvent.mouseUp(el);
    fireEvent.click(el, { detail: 1 });
};
const panel = () => screen.queryByTestId('classroom-notifications-panel');
const detail = () => screen.queryByTestId('classroom-notification-detail');

describe('帯から開いたパネル', () => {
    test('［くわしく］→ Esc で一覧 → Esc で閉じ、フォーカスは押した［くわしく］へ', () => {
        render(<BandAndBell />);
        press(detailButton());
        expect(detail()).toHaveTextContent('題 a');
        pressEscape(fireEvent);
        expect(detail()).toBeNull();
        expect(panel()).toBeInTheDocument();
        pressEscape(fireEvent);
        expect(panel()).toBeNull();
        expect(detailButton()).toHaveFocus();
    });

    test('説明の × で閉じても、押した［くわしく］へ', () => {
        render(<BandAndBell />);
        press(detailButton());
        fireEvent.click(screen.getByTestId('classroom-notification-close'));
        expect(panel()).toBeNull();
        expect(detailButton()).toHaveFocus();
    });

    test('「ほか N 件」で一覧を開くと、フォーカスは一覧の見出しへ（帯のボタンはパネルの下に隠れる）。Esc で戻る', () => {
        render(<BandAndBell />);
        press(moreButton());
        expect(screen.getByTestId('classroom-notifications-heading')).toHaveFocus();
        pressEscape(fireEvent);
        expect(moreButton()).toHaveFocus();
    });

    test('説明を開いたままキーボードで「ほか N 件」を押しても、一覧の見出しへ', () => {
        render(<BandAndBell />);
        press(detailButton());
        act(() => moreButton().focus());
        fireEvent.click(moreButton(), { detail: 0 });
        expect(detail()).toBeNull();
        expect(screen.getByTestId('classroom-notifications-heading')).toHaveFocus();
    });

    test('ベルで一覧を開いたときは、フォーカスはベルのまま', () => {
        render(<BandAndBell />);
        press(screen.getByTestId('classroom-notifications-button'));
        expect(panel()).toBeInTheDocument();
        expect(screen.getByTestId('classroom-notifications-button')).toHaveFocus();
    });

    test('ベルから開いたときは、いままでどおりベルへ', () => {
        render(<BandAndBell />);
        press(detailButton());
        press(screen.getByTestId('classroom-notifications-button'));
        expect(panel()).toBeNull();
        press(screen.getByTestId('classroom-notifications-button'));
        pressEscape(fireEvent);
        expect(screen.getByTestId('classroom-notifications-button')).toHaveFocus();
    });

    test('パネルを開いたまま、帯のもう一方のボタンを押すと、その中身に変わる', () => {
        render(<BandAndBell />);
        press(detailButton());
        press(moreButton());
        expect(panel()).toBeInTheDocument();
        expect(detail()).toBeNull();
        press(detailButton());
        expect(detail()).toHaveTextContent('題 a');
    });
});

test('最後の 1 件を × で閉じると、フォーカスは画面（main）へ移る', () => {
    jest.useFakeTimers();
    const Screen = () => {
        const [notifications, setNotifications] = React.useState([important('a')]);
        return (
            <IntlProvider locale="ja" messages={ja}>
                <ClassroomTeacherModal
                    band={
                        <TeacherImportantBand
                            notifications={notifications}
                            onDismiss={() => setNotifications([])}
                            onOpenDetail={jest.fn()}
                            onOpenList={jest.fn()}
                        />
                    }
                    containerProps={{ phase: 'teacher-class-list', classrooms: [] }}
                    onClose={jest.fn()}
                />
            </IntlProvider>
        );
    };
    render(<Screen />);
    closeButton().focus();
    fireEvent.click(closeButton());
    act(() => jest.runAllTimers());
    expect(band()).toBeNull();
    expect(document.querySelector('main')).toHaveFocus();
    jest.useRealTimers();
});
