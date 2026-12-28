/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherMenu from '../../../src/containers/classroom-teacher-menu.jsx';
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';
import classroomReducer, {
    closeTeacherModal,
    openTeacherModal,
    setTeacherHasUnsavedWork,
    setTeacherLastSelection,
    setTeacherLoggedIn,
} from '../../../src/reducers/classroom.js';

let mockCachedToken = null;
const mockRestore = jest.fn();
const mockLogout = jest.fn();
jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    getCachedTeacherIdToken: () => mockCachedToken,
    setCachedTeacherIdToken: (t) => {
        mockCachedToken = t;
    },
    restoreTeacherLogin: (...args) => mockRestore(...args),
    logoutCachedTeacher: () => mockLogout(),
}));

const mockLoadDaily = jest.fn();
jest.mock('../../../src/containers/use-teacher-notifications.js', () => ({
    loadDailyNotifications: (...args) => mockLoadDaily(...args),
}));

let mockUrlParams = {};
jest.mock('../../../src/lib/url-params.js', () => ({
    getUrlParams: () => mockUrlParams,
}));

const TEACHER_KEY = 'smalruby:classroomTeacher';

const renderMenu = () => {
    const store = createStore(combineReducers({ scratchGui: combineReducers({ classroom: classroomReducer }) }));
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomTeacherMenu />
            </IntlProvider>
        </Provider>,
    );
    return store;
};

describe('ClassroomTeacherMenu container (#1199)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        mockCachedToken = null;
        mockUrlParams = {};
        mockRestore.mockReset();
        mockLogout.mockReset();
        mockLoadDaily.mockReset().mockResolvedValue({ notifications: [], unreadCount: 0 });
    });

    test('renders nothing and restores nothing without a persisted login', async () => {
        renderMenu();
        await act(async () => {});
        expect(mockRestore).not.toHaveBeenCalled();
        expect(screen.queryByTestId('classroom-teacher-menu-button')).not.toBeInTheDocument();
    });

    // Before #5461 a logout left these: the next teacher would see the name of the one who left.
    test('nobody is logged in: what a teacher who left earlier is known by does not stay (#5461)', async () => {
        window.localStorage.setItem('smalruby:sharedAuthorProfile', '{"authorName":"A"}');
        window.localStorage.setItem('smalruby:classroomNotifications', '{"teacher":"a@example.com"}');
        window.localStorage.setItem('smalruby:classroom:standardSchool', 'jhs');
        renderMenu();
        await act(async () => {});
        expect({ ...window.localStorage }).toEqual({ 'smalruby:classroom:standardSchool': 'jhs' });
    });

    test('a teacher is logged in already (the menu bar is drawn again): the name to post with stays (#5461)', async () => {
        mockCachedToken = 'token';
        window.localStorage.setItem('smalruby:sharedAuthorProfile', '{"authorName":"A"}');
        renderMenu();
        await act(async () => {});
        expect(window.localStorage.getItem('smalruby:sharedAuthorProfile')).not.toBeNull();
    });

    test('restores a persisted login silently and shows the menu', async () => {
        window.localStorage.setItem(TEACHER_KEY, JSON.stringify({ provider: 'microsoft' }));
        mockRestore.mockResolvedValue('restored-token');
        mockLoadDaily.mockResolvedValue({ notifications: [], unreadCount: 2 });
        const store = renderMenu();
        await waitFor(() => expect(screen.getByTestId('classroom-teacher-menu-button')).toBeInTheDocument());
        expect(mockRestore).toHaveBeenCalledWith('microsoft');
        await waitFor(() => expect(store.getState().scratchGui.classroom.teacherUnreadCount).toBe(2));
        expect(screen.getByTestId('classroom-teacher-menu-badge')).toBeInTheDocument();
    });

    test('stays logged out when silent re-auth fails (no error shown)', async () => {
        window.localStorage.setItem(TEACHER_KEY, JSON.stringify({ provider: 'google' }));
        mockRestore.mockResolvedValue(null);
        const store = renderMenu();
        await act(async () => {});
        expect(store.getState().scratchGui.classroom.teacherLoggedIn).toBe(false);
        expect(screen.queryByTestId('classroom-teacher-menu-button')).not.toBeInTheDocument();
    });

    test('failed restore drops the stale last assignment read at startup', async () => {
        window.localStorage.setItem(TEACHER_KEY, JSON.stringify({ provider: 'google' }));
        mockRestore.mockResolvedValue(null);
        const store = renderMenu();
        act(() => {
            store.dispatch(setTeacherLastSelection({ classroomId: 'c-old', groupId: 'g-old' }));
        });
        await act(async () => {});
        expect(store.getState().scratchGui.classroom.teacherLastSelection).toBeNull();
    });

    test('logs in from ?devlogin= without silent re-auth', async () => {
        mockUrlParams = { devlogin: 'dev-secret' };
        renderMenu();
        await waitFor(() => expect(screen.getByTestId('classroom-teacher-menu-button')).toBeInTheDocument());
        expect(mockRestore).not.toHaveBeenCalled();
        expect(mockCachedToken).toBe('dev-secret');
        expect(mockLoadDaily).toHaveBeenCalledWith('dev-secret');
    });

    test('an answer that comes after the logout does not show its unread count to the next teacher (#5461)', async () => {
        window.localStorage.setItem(TEACHER_KEY, JSON.stringify({ provider: 'google' }));
        mockRestore.mockResolvedValue('restored-token');
        mockLogout.mockImplementation(() => clearTeacherSession());
        let answer;
        mockLoadDaily.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        const store = renderMenu();
        await waitFor(() => expect(mockLoadDaily).toHaveBeenCalled());
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-button'));
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-logout'));
        await act(async () => answer({ notifications: [], unreadCount: 3 }));
        expect(store.getState().scratchGui.classroom.teacherUnreadCount).toBe(0);
    });

    test('menu items request a jump in the teacher modal', async () => {
        const store = renderMenu();
        act(() => {
            store.dispatch(setTeacherLoggedIn(true));
        });
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-button'));
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-class-list'));
        const state = store.getState().scratchGui.classroom;
        expect(state.teacherModalVisible).toBe(true);
        expect(state.teacherNavTarget).toBe('class-list');
    });

    test('「クラス管理に戻る」shows the hidden screen as it was, only while hidden (#3220)', () => {
        const store = renderMenu();
        act(() => {
            store.dispatch(setTeacherLoggedIn(true));
        });
        // Not opened yet: nothing to go back to.
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-button'));
        expect(screen.queryByTestId('classroom-teacher-menu-resume')).not.toBeInTheDocument();

        act(() => {
            store.dispatch(openTeacherModal());
            store.dispatch(closeTeacherModal());
        });
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-button'));
        const resume = screen.getByTestId('classroom-teacher-menu-resume');
        expect(resume).toHaveTextContent('Back to class management');
        fireEvent.click(resume);
        const state = store.getState().scratchGui.classroom;
        expect(state.teacherModalVisible).toBe(true);
        // No jump: the hidden screen is shown as it was.
        expect(state.teacherNavTarget).toBeNull();
    });

    test('logout clears the login and closes the teacher modal', async () => {
        const store = renderMenu();
        act(() => {
            store.dispatch(setTeacherLoggedIn(true));
            store.dispatch(openTeacherModal());
        });
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-button'));
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-logout'));
        expect(mockLogout).toHaveBeenCalled();
        const state = store.getState().scratchGui.classroom;
        expect(state.teacherLoggedIn).toBe(false);
        expect(state.teacherModalVisible).toBe(false);
        expect(screen.queryByTestId('classroom-teacher-menu-button')).not.toBeInTheDocument();
    });

    test('with work not saved in class management (maybe hidden), logout asks there first (#1990)', () => {
        mockLogout.mockClear();
        const store = renderMenu();
        act(() => {
            store.dispatch(setTeacherLoggedIn(true));
            store.dispatch(setTeacherHasUnsavedWork(true));
        });
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-button'));
        fireEvent.click(screen.getByTestId('classroom-teacher-menu-logout'));
        expect(mockLogout).not.toHaveBeenCalled();
        const state = store.getState().scratchGui.classroom;
        expect(state.teacherLoggedIn).toBe(true);
        expect(state.teacherModalVisible).toBe(true);
        expect(state.teacherNavTarget).toBe('logout');
    });
});
