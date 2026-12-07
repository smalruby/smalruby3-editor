/* eslint-env jest */
/**
 * ログアウトの前の確認（#1990）。Esc は確認だけを閉じる（#3010）。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherLogoutConfirm from '../../../src/components/classroom-teacher-modal/teacher-logout-confirm.jsx';
import ja from '../../../src/locales/ja.js';

const renderConfirm = () => {
    const onCancel = jest.fn();
    const onConfirm = jest.fn();
    const onModalKeyDown = jest.fn();
    render(
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions
        <div onKeyDown={onModalKeyDown}>
            <IntlProvider locale="ja" messages={ja}>
                <TeacherLogoutConfirm onCancel={onCancel} onConfirm={onConfirm} />
            </IntlProvider>
        </div>,
    );
    return { onCancel, onConfirm, onModalKeyDown };
};

describe('TeacherLogoutConfirm', () => {
    test('［とどまる］・［ログアウト］がそれぞれを呼ぶ', () => {
        const { onCancel, onConfirm } = renderConfirm();
        fireEvent.click(screen.getByTestId('classroom-teacher-logout-cancel'));
        expect(onCancel).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('classroom-teacher-logout-confirm'));
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    test('Esc は確認だけを閉じ（［とどまる］と同じ）、モーダルへ届かない (#3010)', () => {
        const { onCancel, onConfirm, onModalKeyDown } = renderConfirm();
        fireEvent.keyDown(screen.getByTestId('classroom-teacher-logout-cancel'), { key: 'Escape', keyCode: 27 });
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
        expect(onModalKeyDown).not.toHaveBeenCalled();
    });

    test('Esc でないキーは受けない', () => {
        const { onCancel, onModalKeyDown } = renderConfirm();
        fireEvent.keyDown(screen.getByTestId('classroom-teacher-logout-cancel'), { key: 'Enter', keyCode: 13 });
        expect(onCancel).not.toHaveBeenCalled();
        expect(onModalKeyDown).toHaveBeenCalledTimes(1);
    });
});
