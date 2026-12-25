/* eslint-env jest */
/**
 * 課題から作品を開いて、いまの作品を置きかえる前の確認 (#4659)。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentReplaceConfirm from '../../../src/components/classroom-modal/student-replace-confirm.jsx';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

const renderConfirm = (props, locale = 'en', messages = en) => {
    const handlers = { onCancel: jest.fn(), onConfirm: jest.fn() };
    render(
        <IntlProvider locale={locale} messages={messages}>
            <StudentReplaceConfirm {...handlers} {...props} />
        </IntlProvider>,
    );
    return handlers;
};

describe('StudentReplaceConfirm', () => {
    test.each([
        ['starter', /starter project/],
        ['previous', /last time's submitted project/],
        ['current', /you submitted for this assignment/],
    ])('%s: names what is opened and says the work is replaced', (kind, text) => {
        renderConfirm({ kind });
        const notice = screen.getByRole('alertdialog');
        expect(notice).toHaveTextContent(text);
        expect(notice).toHaveTextContent(/will be replaced/);
    });

    test('starts on［やめる］, and each button gives its answer', () => {
        const h = renderConfirm({ kind: 'starter' });
        expect(screen.getByTestId('classroom-replace-confirm-cancel')).toHaveFocus();
        fireEvent.click(screen.getByTestId('classroom-replace-confirm-confirm'));
        expect(h.onConfirm).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('classroom-replace-confirm-cancel'));
        expect(h.onCancel).toHaveBeenCalledTimes(1);
    });

    test.each([
        ['ja', ja, '置きかえて開く'],
        ['ja-Hira', jaHira, 'おきかえてひらく'],
    ])('the deciding button says what happens (%s)', (locale, messages, label) => {
        renderConfirm({ kind: 'starter' }, locale.slice(0, 2), messages);
        expect(screen.getByTestId('classroom-replace-confirm-confirm')).toHaveTextContent(label);
    });
});
