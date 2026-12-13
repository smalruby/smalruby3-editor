/* eslint-env jest */
/**
 * ひらがな（ja-Hira）の設定でも、クラス管理の先生の画面は漢字（ja）で出す（#3750）。
 *
 * - ja-Hira のときだけ、先生の画面を locale `ja`・文言を ja にした IntlProvider で包む。
 * - 包む外（生徒の画面）は、ひらがなのまま。
 * - ほかの言語（en など）は包まない。
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherIntl from '../../../src/containers/classroom-teacher-intl.jsx';
import { teacherIntlOverride } from '../../../src/lib/classroom-teacher-intl.js';
import ConnectedIntlProvider from '../../../src/lib/connected-intl-provider.jsx';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';
import localesReducer, { localesInitialState, selectLocale, setLocales } from '../../../src/reducers/locales.js';

// ja と ja-Hira の両方にあり、文の違うキー（ja-Hira に置くのは生徒の画面のキーだけ・#3751）
const KEY = 'gui.classroomPeerPanel.title';

const Probe = ({ testId }) => {
    const intl = useIntl();
    return (
        <span data-testid={testId}>
            <span data-testid={`${testId}-locale`}>{intl.locale}</span>
            <FormattedMessage defaultMessage="Classmates' work" id={KEY} />
        </span>
    );
};

const renderWith = (locale) => {
    const store = createStore(combineReducers({ locales: localesReducer }));
    store.dispatch(setLocales({ en: {}, ja, 'ja-Hira': jaHira }));
    store.dispatch(selectLocale(locale));
    const { messagesByLocale } = store.getState().locales;
    render(
        <Provider store={store}>
            <ConnectedIntlProvider>
                <div>
                    <Probe testId="student" />
                    <ClassroomTeacherIntl>
                        <Probe testId="teacher" />
                    </ClassroomTeacherIntl>
                </div>
            </ConnectedIntlProvider>
        </Provider>,
    );
    return messagesByLocale;
};

describe('ClassroomTeacherIntl (#3750)', () => {
    test('ja-Hira では、先生の画面を ja の文で出し、外（生徒の画面）はひらがなのまま', () => {
        const messages = renderWith('ja-Hira');
        expect(messages.ja[KEY]).not.toBe(messages['ja-Hira'][KEY]);
        expect(screen.getByTestId('teacher')).toHaveTextContent(messages.ja[KEY]);
        expect(screen.getByTestId('teacher-locale')).toHaveTextContent(/^ja$/);
        expect(screen.getByTestId('student')).toHaveTextContent(messages['ja-Hira'][KEY]);
        expect(screen.getByTestId('student-locale')).toHaveTextContent(/^ja-Hira$/);
    });

    test('ja では包まずに、そのまま ja', () => {
        const messages = renderWith('ja');
        expect(screen.getByTestId('teacher')).toHaveTextContent(messages.ja[KEY]);
        expect(screen.getByTestId('teacher-locale')).toHaveTextContent(/^ja$/);
    });

    test('en では包まない（英語のまま）', () => {
        renderWith('en');
        expect(screen.getByTestId('teacher')).toHaveTextContent("Classmates' work");
        expect(screen.getByTestId('teacher-locale')).toHaveTextContent(/^en$/);
    });
});

describe('teacherIntlOverride (#3750)', () => {
    test('ja-Hira のときだけ ja の locale と文言を返す', () => {
        const ja = { a: '漢字' };
        expect(teacherIntlOverride({ locale: 'ja-Hira', messagesByLocale: { ja } })).toEqual({
            locale: 'ja',
            messages: ja,
        });
        expect(teacherIntlOverride({ locale: 'ja', messagesByLocale: { ja } })).toBeNull();
        expect(teacherIntlOverride({ locale: 'en', messagesByLocale: { ja } })).toBeNull();
    });

    test('ja の文言が無い・locales が無いときは包まない', () => {
        expect(teacherIntlOverride({ locale: 'ja-Hira', messagesByLocale: {} })).toBeNull();
        expect(teacherIntlOverride(null)).toBeNull();
        expect(teacherIntlOverride(localesInitialState)).toBeNull();
    });
});
