/* eslint-env jest */
/**
 * ログアウトの前の確認（#1990）を［ログアウトしない］・Esc で閉じたときのフォーカス（#5482・#5582）。
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherAvatarMenu from '../../../src/components/classroom-teacher-modal/teacher-avatar-menu.jsx';
import TeacherLogoutConfirm from '../../../src/components/classroom-teacher-modal/teacher-logout-confirm.jsx';
import ja from '../../../src/locales/ja.js';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

// 本物の画面と同じく、確認は名前のメニューの［ログアウト］から開く。
// leaveFirst: 採点の画面の確認の［離れる］のように、押すと消えるボタンから続けて開く形。
const Screen = ({ leaveFirst = false, onLoggedOut = jest.fn() }) => {
    const [asking, setAsking] = React.useState(false);
    const [leaving, setLeaving] = React.useState(false);
    return (
        <IntlProvider locale="ja" messages={ja}>
            <TeacherEscapeScope>
                <TeacherAvatarMenu
                    email="kouji.takao@example.com"
                    onLogout={() => (leaveFirst ? setLeaving(true) : setAsking(true))}
                />
                {asking ? (
                    <TeacherLogoutConfirm
                        onCancel={() => setAsking(false)}
                        onConfirm={() => {
                            setAsking(false);
                            onLoggedOut();
                        }}
                    />
                ) : null}
                {leaving ? (
                    <button
                        data-testid="leave"
                        type="button"
                        onClick={() => {
                            setLeaving(false);
                            setAsking(true);
                        }}
                    />
                ) : null}
            </TeacherEscapeScope>
        </IntlProvider>
    );
};

// マウスで押す。ブラウザと同じく、押したボタンへフォーカスも移る。
const pressWithMouse = (el) => {
    fireEvent.mouseDown(el);
    act(() => el.focus());
    fireEvent.mouseUp(el);
    fireEvent.click(el, { detail: 1 });
};
// Enter で押す（フォーカスのあるボタンに、detail が 0 の click だけが届く）。
const pressWithEnter = (el) => {
    act(() => el.focus());
    fireEvent.click(el, { detail: 0 });
};
const avatar = () => screen.getByTestId('classroom-avatar-button');
const logout = () => screen.getByTestId('classroom-teacher-logout');
const cancel = () => screen.getByTestId('classroom-teacher-logout-cancel');
const question = () => screen.queryByTestId('classroom-teacher-logout-confirm-box');

describe.each([
    ['マウス', pressWithMouse],
    ['Enter', pressWithEnter],
])('名前のメニューから開くログアウトの前の確認（%s・#5582）', (_, push) => {
    test.each([
        ['［ログアウトしない］', () => push(cancel())],
        ['Esc', () => pressEscape(fireEvent)],
    ])('%s で閉じると、名前のボタンへフォーカスが戻り、もう一度メニューが開く', (__, close) => {
        render(<Screen />);
        push(avatar());
        push(logout());
        expect(cancel()).toHaveFocus();
        close();
        expect(question()).toBeNull();
        expect(avatar()).toHaveFocus();
        pressWithEnter(document.activeElement);
        expect(logout()).toBeInTheDocument();
    });

    test.each([
        ['［ログアウトしない］', () => push(cancel())],
        ['Esc', () => pressEscape(fireEvent)],
    ])('採点の画面の［離れる］から続けて開いたときも、%s で名前のボタンへ戻る', (__, close) => {
        render(<Screen leaveFirst />);
        push(avatar());
        push(logout());
        push(screen.getByTestId('leave'));
        expect(cancel()).toHaveFocus();
        close();
        expect(question()).toBeNull();
        expect(avatar()).toHaveFocus();
    });

    test('［ログアウト］を押すと、いままでどおりログアウトする', () => {
        const onLoggedOut = jest.fn();
        render(<Screen onLoggedOut={onLoggedOut} />);
        push(avatar());
        push(logout());
        push(screen.getByTestId('classroom-teacher-logout-confirm'));
        expect(onLoggedOut).toHaveBeenCalledTimes(1);
        expect(question()).toBeNull();
    });
});

describe('TeacherLogoutConfirm', () => {
    test('残っているボタンから開いたときは、そのボタンへフォーカスが戻る (#5482)', () => {
        const Opener = () => {
            const [open, setOpen] = React.useState(false);
            return (
                <IntlProvider locale="ja" messages={ja}>
                    <button data-testid="classroom-avatar-button" type="button" />
                    <button data-testid="opener" type="button" onClick={() => setOpen(true)} />
                    {open ? <TeacherLogoutConfirm onCancel={() => setOpen(false)} onConfirm={jest.fn()} /> : null}
                </IntlProvider>
            );
        };
        render(<Opener />);
        pressWithEnter(screen.getByTestId('opener'));
        fireEvent.click(cancel());
        expect(screen.getByTestId('opener')).toHaveFocus();
    });
});
