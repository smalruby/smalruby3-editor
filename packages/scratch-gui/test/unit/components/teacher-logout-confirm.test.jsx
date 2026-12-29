/* eslint-env jest */
/**
 * ログアウトの前の確認（#1990）を［とどまる］で閉じたときのフォーカス（#5482）。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherLogoutConfirm from '../../../src/components/classroom-teacher-modal/teacher-logout-confirm.jsx';
import ja from '../../../src/locales/ja.js';

describe('TeacherLogoutConfirm', () => {
    test('［とどまる］で閉じると、開いたボタンへフォーカスが戻る (#5482)', () => {
        const Opener = () => {
            const [open, setOpen] = React.useState(false);
            return (
                <IntlProvider locale="ja" messages={ja}>
                    <button data-testid="opener" type="button" onClick={() => setOpen(true)} />
                    {open ? <TeacherLogoutConfirm onCancel={() => setOpen(false)} onConfirm={jest.fn()} /> : null}
                </IntlProvider>
            );
        };
        render(<Opener />);
        screen.getByTestId('opener').focus();
        fireEvent.click(screen.getByTestId('opener'));
        fireEvent.click(screen.getByTestId('classroom-teacher-logout-cancel'));
        expect(document.activeElement).toBe(screen.getByTestId('opener'));
    });
});
