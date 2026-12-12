/* eslint-env jest */
/**
 * クラス管理のセッション切れの帯 (#3282)。先生の帯は先生向けの文と「ログインしなおす」を出し、
 * 生徒の帯は「セッションが無効になりました。」と「参加しなおす」のまま。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import AlertComponent from '../../../src/components/alerts/alert.jsx';
import alerts from '../../../src/lib/alerts/index.jsx';
import enMessages from '../../../src/locales/en.js';
import jaHiraMessages from '../../../src/locales/ja-Hira.js';
import jaMessages from '../../../src/locales/ja.js';

const findAlert = (alertId) => alerts.find((a) => a.alertId === alertId);

const renderAlert = (alertId, { locale = 'ja', messages = jaMessages, onRejoin = jest.fn() } = {}) => {
    const alert = findAlert(alertId);
    render(
        <IntlProvider locale={locale} messages={messages}>
            <AlertComponent
                closeButton={alert.closeButton}
                content={alert.content}
                level={alert.level}
                showRejoin={alert.showRejoin}
                onCloseAlert={jest.fn()}
                onRejoin={onRejoin}
            />
        </IntlProvider>,
    );
    return onRejoin;
};

describe('classroom session expired alerts (#3282)', () => {
    test('the teacher alert tells the teacher to log in again', () => {
        const onRejoin = renderAlert('classroomTeacherSessionExpired');
        expect(screen.getByText('ログインが切れました。')).toBeTruthy();
        expect(screen.queryByText('セッションが無効になりました。')).toBeNull();
        expect(screen.queryByText('参加しなおす')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'ログインしなおす' }));
        expect(onRejoin).toHaveBeenCalledTimes(1);
    });

    test('the student alert keeps the rejoin wording', () => {
        const onRejoin = renderAlert('classroomSessionExpired');
        expect(screen.getByText('セッションが無効になりました。')).toBeTruthy();
        expect(screen.queryByText('ログインしなおす')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '参加しなおす' }));
        expect(onRejoin).toHaveBeenCalledTimes(1);
    });

    test('the teacher alert has hiragana wording', () => {
        renderAlert('classroomTeacherSessionExpired', { locale: 'ja-Hira', messages: jaHiraMessages });
        expect(screen.getByText('ログインがきれました。')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'ログインしなおす' })).toBeTruthy();
    });

    test('the teacher alert has English wording', () => {
        renderAlert('classroomTeacherSessionExpired', { locale: 'en', messages: enMessages });
        expect(screen.getByText('Your login has expired.')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Log in again' })).toBeTruthy();
    });
});
