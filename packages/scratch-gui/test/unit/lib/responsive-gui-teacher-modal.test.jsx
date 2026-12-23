/* eslint-env jest */
/**
 * 窓の幅で PC とスマホの作りが切りかわっても、先生のクラス管理は作り直さない (#3878)。
 *
 * ResponsiveGui は <GUI> と <MobileGui> を出し分けるので、切りかわると <GUI> の中が
 * 作り直される。先生の画面が <GUI> の中にあると、選んでいたクラス・タブ（container の
 * hooks の state）が消え、クラスの一覧に戻ってしまう。ResponsiveGui が <GUI> の外に
 * 置き場を持ち、<GUI> の中の置き場は何も描かない。
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherModalHost from '../../../src/containers/classroom-teacher-modal-host.jsx';
import log from '../../../src/lib/log.js';
import ResponsiveGui from '../../../src/lib/responsive-gui.jsx';
import classroomReducer, { openTeacherModal } from '../../../src/reducers/classroom.js';

// <GUI> / <MobileGui> は、どちらも中に先生の画面の置き場を持つ（gui.jsx と同じ）。
jest.mock('../../../src/containers/gui.jsx', () => {
    const Host = jest.requireActual('../../../src/containers/classroom-teacher-modal-host.jsx').default;
    const MockGui = () => (
        <div data-testid="mock-gui">
            <Host />
        </div>
    );
    return MockGui;
});
jest.mock('../../../src/components/mobile-gui/mobile-gui.jsx', () => {
    const Host = jest.requireActual('../../../src/containers/classroom-teacher-modal-host.jsx').default;
    const MockMobileGui = () => (
        <div data-testid="mock-mobile-gui">
            <Host />
        </div>
    );
    return MockMobileGui;
});

let mockMounts = 0;
let mockThrow = false;
jest.mock('../../../src/containers/classroom-teacher-modal.jsx', () => {
    const { useState } = jest.requireActual('react');
    const PropTypes = jest.requireActual('prop-types');
    const { useIntl } = jest.requireActual('react-intl');
    const MockModal = ({ visible }) => {
        const intl = useIntl();
        // 先生の画面の state（開いていたクラスとタブ）の代わり。
        const [screenState, setScreenState] = useState(() => {
            mockMounts += 1;
            return 'クラスの一覧';
        });
        if (!visible) return null;
        if (mockThrow) throw new Error('teacher screen broke');
        return (
            <div>
                <span data-testid="screen">{screenState}</span>
                <span data-testid="screen-locale">{intl.locale}</span>
                <button data-testid="open-class" onClick={() => setScreenState('1年1組・授業')} />
            </div>
        );
    };
    MockModal.propTypes = { visible: PropTypes.bool };
    return { __esModule: true, default: MockModal };
});

const mockUseIsNarrowScreen = jest.fn();
jest.mock('../../../src/lib/use-is-narrow-screen.js', () => ({
    __esModule: true,
    default: () => mockUseIsNarrowScreen(),
}));
jest.mock('../../../src/lib/use-display-mode.js', () => ({
    __esModule: true,
    default: () => 'auto',
}));

const makeStore = (locales = { locale: 'ja', messages: {} }) =>
    createStore(
        combineReducers({
            locales: () => locales,
            scratchGui: combineReducers({ classroom: classroomReducer }),
        }),
    );

beforeEach(() => {
    mockMounts = 0;
    mockThrow = false;
    mockUseIsNarrowScreen.mockReset();
});

describe('ResponsiveGui keeps the teacher class management (#3878)', () => {
    test('PC からスマホの作りへ変わっても、開いていたクラスとタブのまま', () => {
        mockUseIsNarrowScreen.mockReturnValue(false);
        const store = makeStore();
        const { rerender } = render(
            <Provider store={store}>
                <ResponsiveGui />
            </Provider>,
        );
        act(() => {
            store.dispatch(openTeacherModal());
        });
        fireEvent.click(screen.getByTestId('open-class'));
        expect(screen.getByTestId('screen')).toHaveTextContent('1年1組・授業');

        // 1300×600 → 844×390（スマホの作り）
        mockUseIsNarrowScreen.mockReturnValue(true);
        rerender(
            <Provider store={store}>
                <ResponsiveGui />
            </Provider>,
        );

        expect(screen.getByTestId('mock-mobile-gui')).toBeInTheDocument();
        expect(screen.getAllByTestId('screen')).toHaveLength(1);
        expect(screen.getByTestId('screen')).toHaveTextContent('1年1組・授業');
        expect(mockMounts).toBe(1);
    });

    test('スマホから PC の作りへ戻っても、開いていたクラスとタブのまま', () => {
        mockUseIsNarrowScreen.mockReturnValue(true);
        const store = makeStore();
        const { rerender } = render(
            <Provider store={store}>
                <ResponsiveGui />
            </Provider>,
        );
        act(() => {
            store.dispatch(openTeacherModal());
        });
        fireEvent.click(screen.getByTestId('open-class'));

        mockUseIsNarrowScreen.mockReturnValue(false);
        rerender(
            <Provider store={store}>
                <ResponsiveGui />
            </Provider>,
        );

        expect(screen.getByTestId('mock-gui')).toBeInTheDocument();
        expect(screen.getAllByTestId('screen')).toHaveLength(1);
        expect(screen.getByTestId('screen')).toHaveTextContent('1年1組・授業');
        expect(mockMounts).toBe(1);
    });
});

describe('ResponsiveGui catches an error of the teacher class management (#3878)', () => {
    test('クラス管理が落ちても真っ白にせず、再読み込みの画面を出す（<GUI> の中にいたときと同じ）', () => {
        mockUseIsNarrowScreen.mockReturnValue(false);
        mockThrow = true;
        const store = makeStore();
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const logSpy = jest.spyOn(log, 'error').mockImplementation(() => {});
        render(
            <Provider store={store}>
                <ResponsiveGui />
            </Provider>,
        );
        act(() => {
            store.dispatch(openTeacherModal());
        });
        expect(logSpy).toHaveBeenCalled();
        spy.mockRestore();
        logSpy.mockRestore();

        expect(screen.getByTestId('mock-gui')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    });
});

describe('ResponsiveGui shows the teacher class management in ja on ja-Hira (#3750)', () => {
    test.each([
        ['ja-Hira', 'ja'],
        ['en', 'en'],
    ])('エディタの言語が %s なら、<GUI> の外の先生の画面は %s で出す', (locale, expected) => {
        mockUseIsNarrowScreen.mockReturnValue(false);
        const store = makeStore({ locale, messages: {}, messagesByLocale: { ja: {} } });
        render(
            <Provider store={store}>
                <ResponsiveGui />
            </Provider>,
        );
        act(() => {
            store.dispatch(openTeacherModal());
        });
        expect(screen.getByTestId('screen-locale')).toHaveTextContent(new RegExp(`^${expected}$`));
    });
});

describe('ClassroomTeacherModalHost inside <GUI> alone', () => {
    test('ResponsiveGui の外（<GUI> だけの入口）では、これまでどおり <GUI> の中に出す', () => {
        const store = makeStore();
        render(
            <Provider store={store}>
                <IntlProvider locale="ja">
                    <ClassroomTeacherModalHost />
                </IntlProvider>
            </Provider>,
        );
        act(() => {
            store.dispatch(openTeacherModal());
        });
        expect(screen.getByTestId('screen')).toHaveTextContent('クラスの一覧');
    });
});
