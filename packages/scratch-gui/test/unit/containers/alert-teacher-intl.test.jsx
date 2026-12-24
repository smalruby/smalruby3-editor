/* eslint-env jest */
/**
 * 先生のログイン切れの帯も先生の画面なので、ひらがな（ja-Hira）の設定でも漢字（ja）で出す（#3750）。
 * 生徒のセッション切れの帯は、ひらがなのまま。
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import Alert from '../../../src/containers/alert.jsx';
import alerts from '../../../src/lib/alerts/index.jsx';
import ConnectedIntlProvider from '../../../src/lib/connected-intl-provider.jsx';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';
import localesReducer, { selectLocale, setLocales } from '../../../src/reducers/locales.js';

// The download helper needs the VM; the alerts here do not download.
jest.mock('../../../src/containers/sb3-downloader.jsx', () => {
    const SB3Downloader = ({ children }) => children('', () => {});
    return SB3Downloader;
});

const findAlert = (alertId) => alerts.find((a) => a.alertId === alertId);

const renderAlert = (alertId, locale) => {
    const store = createStore(combineReducers({ locales: localesReducer }));
    store.dispatch(setLocales({ en: {}, ja, 'ja-Hira': jaHira }));
    store.dispatch(selectLocale(locale));
    const alert = findAlert(alertId);
    render(
        <Provider store={store}>
            <ConnectedIntlProvider>
                <Alert
                    closeButton={alert.closeButton}
                    content={alert.content}
                    index={0}
                    level={alert.level}
                    showRejoin={alert.showRejoin}
                    onCloseAlert={jest.fn()}
                />
            </ConnectedIntlProvider>
        </Provider>,
    );
};

describe('classroom session expired alerts with ja-Hira (#3750)', () => {
    test('the teacher alert is shown in ja', () => {
        expect(ja['gui.classroom.teacherSessionExpiredBanner']).not.toBe(
            jaHira['gui.classroom.teacherSessionExpiredBanner'],
        );
        renderAlert('classroomTeacherSessionExpired', 'ja-Hira');
        expect(screen.getByText(ja['gui.classroom.teacherSessionExpiredBanner'])).toBeInTheDocument();
        expect(screen.getByRole('button', { name: ja['gui.classroom.alert.relogin'] })).toBeInTheDocument();
    });

    test('the student alert stays in hiragana', () => {
        renderAlert('classroomSessionExpired', 'ja-Hira');
        expect(screen.getByText(jaHira['gui.classroom.sessionExpiredBanner'])).toBeInTheDocument();
        expect(screen.getByRole('button', { name: jaHira['gui.classroom.alert.rejoin'] })).toBeInTheDocument();
    });

    test('the teacher alert stays in English with en', () => {
        renderAlert('classroomTeacherSessionExpired', 'en');
        expect(screen.getByText('Your login has expired.')).toBeInTheDocument();
    });
});
