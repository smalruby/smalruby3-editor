/* eslint-env jest */
/**
 * 標準課題を作っている途中・クラスをアーカイブしている途中は、クラス管理のほかの画面へ移れない (#5912)。
 *
 * 途中の印は container（画面を隠しても残る所）に 1 つだけある。container もモーダルも本物を使い、
 * サーバーとのやりとり（use-teacher-classroom.js）だけを、答えを遅らせられる偽物にする。
 */
import '@testing-library/jest-dom';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherModal from '../../../src/containers/classroom-teacher-modal.jsx';
import alertsReducer from '../../../src/reducers/alerts.js';
import classroomReducer, { requestTeacherNavigation } from '../../../src/reducers/classroom.js';

let mockApi = null;
let mockCtl = null;

jest.mock('../../../src/containers/use-teacher-classroom.js', () => {
    const { useState } = jest.requireActual('react');
    return {
        __esModule: true,
        default: ({ setPhase }) => {
            const [selectedGroup, setSelectedGroup] = useState(null);
            const [idToken, setIdToken] = useState(mockApi.token);
            const [classrooms, setClassrooms] = useState(mockApi.classrooms);
            const [isOpen, setIsOpen] = useState(false);
            const [opened, setOpened] = useState(null);
            const handleSelectGroup = (group) => {
                setSelectedGroup(group);
                setPhase('teacher-dashboard');
            };
            const handleShowClassList = () => {
                mockApi.showClassList();
                setSelectedGroup(null);
                setPhase('teacher-class-list');
            };
            mockCtl = { handleSelectGroup, setClassrooms, setIdToken };
            return {
                ...mockApi.teacher,
                classrooms,
                classroomsLoaded: true,
                groups: mockApi.groups,
                groupsLoaded: true,
                handleSelectGroup,
                handleShowClassList,
                idToken,
                selectedClassroom: null,
                selectedGroup,
                setIdToken,
                notificationsCenter: {
                    isOpen,
                    notifications: [{ notificationId: 'n1', category: 'personal', title: 'お知らせ' }],
                    opened,
                    target: opened && { kind: 'classroom', state: 'ok' },
                    unreadCount: 1,
                    handleBackToList: () => setOpened(null),
                    handleCloseNotifications: () => setIsOpen(false),
                    handleOpenNotification: setOpened,
                    handleMarkAllRead: () => {},
                    handleGo: mockApi.openLink,
                    handleShowAll: mockApi.showAll,
                    handleToggleNotifications: () => setIsOpen((open) => !open),
                },
            };
        },
        getCachedTeacherIdToken: () => mockApi.token,
        setCachedTeacherIdToken: () => {},
    };
});

jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    getCachedTeacherAuthProvider: () => 'google',
}));

jest.mock('../../../src/lib/url-params.js', () => ({
    ...jest.requireActual('../../../src/lib/url-params.js'),
    getUrlParams: () => ({ noBeforeUnload: true }),
}));

jest.mock('../../../src/containers/alerts.jsx', () => ({ __esModule: true, default: () => null }));

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div>{children}</div>,
}));

jest.mock('../../../src/components/classroom-teacher-modal/teacher-login-phase.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-login" />,
}));

const INDEX = {
    units: [
        {
            name: 'chat',
            version: '0.1.1',
            title: 'Chat',
            schoolType: 'jhs',
            times: [
                { id: 'chat-intro', name: 'intro', number: 1, title: 'Intro' },
                { id: 'chat-io', name: 'io', number: 2, title: 'Input' },
            ],
        },
    ],
};

const jwt = (email) => `h.${btoa(JSON.stringify({ email, sub: email }))}.s`;
const groupA = { groupId: 'gA', name: 'A組', year: 2026, section: '1', topics: [] };
const groupB = { groupId: 'gB', name: 'B組', year: 2026, section: '2', topics: [] };
const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
const press = (id) => fireEvent.click(byTestId(id));
const tab = (name) => byTestId(`classroom-board-tab-${name}`);

/** @returns {{promise: Promise, resolve: Function}} an answer that comes when the test says so */
const deferred = () => {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
};

const renderModal = () => {
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({ alerts: alertsReducer, classroom: classroomReducer, vm: (s = null) => s }),
        }),
    );
    const tree = (visible) => (
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomTeacherModal visible={visible} />
            </IntlProvider>
        </Provider>
    );
    const view = render(tree(true));
    return { store, setVisible: (visible) => view.rerender(tree(visible)) };
};

// The token also goes from the cache when the login expires.
const loginAs = (token) => {
    mockApi.token = token;
    act(() => mockCtl.setIdToken(token));
};

const openStandard = async () => {
    act(() => mockCtl.handleSelectGroup(groupA));
    press('classroom-board-tab-classwork');
    press('classroom-board-create-menu');
    press('classroom-board-create-standard');
    await waitFor(() => expect(byTestId('classroom-standard-series-check-chat')).toBeInTheDocument());
    press('classroom-standard-series-check-chat');
};
const startCreating = async () => {
    await openStandard();
    await act(async () => press('classroom-standard-create'));
    await waitFor(() => expect(mockApi.teacher.handleCreateFromStandard).toHaveBeenCalled());
};
const startArchiving = async () => {
    act(() => mockCtl.handleSelectGroup(groupA));
    press('classroom-board-class-settings');
    press('classroom-class-settings-archive');
    await act(async () => press('classroom-class-settings-archive'));
    expect(mockApi.teacher.handleUpdateGroup).toHaveBeenCalled();
};
const openNotifications = () => {
    press('classroom-notifications-button');
    press('classroom-notifications-menu-button');
};

const TABS = [
    'classroom-board-tab-stream',
    'classroom-board-tab-classwork',
    'classroom-board-tab-now',
    'classroom-board-tab-grading',
];
const PATH = ['classroom-breadcrumb-class-list', 'classroom-breadcrumb-assignments', 'classroom-close-row-close'];
const NOTICES = ['classroom-notifications-open-all'];
// 中身は読める。移る青いボタンだけが押せない。
const expectGoButton = (disabled) => {
    press('classroom-notification-item-n1');
    expect(byTestId('classroom-notification-go').disabled).toBe(disabled);
};

let originalFetch;
let creating;
let archiving;
beforeEach(() => {
    window.localStorage.clear();
    creating = deferred();
    archiving = deferred();
    mockApi = {
        token: jwt('a@example.com'),
        classrooms: [],
        groups: [groupA, groupB],
        openLink: jest.fn(),
        showAll: jest.fn(),
        showClassList: jest.fn(),
        teacher: {
            authProvider: 'google',
            evaluation: { evalGroup: null, view: 'book', hasUnsavedWork: false },
            forgetTeacher: jest.fn(),
            handleCreateFromStandard: jest.fn(() => creating.promise),
            handleTeacherLogout: jest.fn(),
            handleUpdateGroup: jest.fn(() => archiving.promise),
            handleCreateAssignmentInClass: jest.fn(),
            handleCreateClassWithAssignment: jest.fn(),
            handleReuseAssignment: jest.fn(),
            handleSelectClassroom: jest.fn(),
            handleUpdateAssignmentMeta: jest.fn(),
            handleUpdateGroupTopics: jest.fn(),
            loadAssignmentSummary: jest.fn(() => Promise.resolve({ memberCount: 0 })),
            loadGroupPresence: jest.fn(() => Promise.resolve([])),
            setAuthProvider: jest.fn(),
            today: { authProvider: 'google', posts: {}, onMakeToday: jest.fn() },
        },
    };
    originalFetch = global.fetch;
    global.fetch = jest.fn((url) =>
        Promise.resolve({
            ok: true,
            json: () => Promise.resolve(url.endsWith('index.json') ? INDEX : { title: 'x', goal: 'g', files: [] }),
            text: () => Promise.resolve(''),
        }),
    );
});
afterEach(() => {
    global.fetch = originalFetch;
});

describe('while the standard assignments are being made (#5912)', () => {
    test('1. every way to another screen of class management is off, and on again at the end', async () => {
        renderModal();
        await startCreating();
        openNotifications();
        for (const id of [...TABS, ...PATH, 'classroom-standard-cancel', ...NOTICES]) {
            expect([id, byTestId(id).disabled]).toEqual([id, true]);
        }
        expectGoButton(true);
        expect(byTestId('classroom-teacher-back-to-editor')).toBeEnabled();
        await act(async () => creating.resolve({ made: 2, found: 0 }));
        expect(byTestId('classroom-standard-view')).not.toBeInTheDocument();
        expect(byTestId('classroom-standard-success')).toHaveTextContent('Created 2 assignments (in the order of the unit).');
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
        for (const id of [...TABS, PATH[0]]) expect([id, byTestId(id).disabled]).toEqual([id, false]);
        expect(byTestId('classroom-notification-go')).toBeEnabled();
    });

    test('1b. they are off from the reading of the files, before anything is sent', async () => {
        renderModal();
        await openStandard();
        const file = deferred();
        global.fetch = jest.fn(() => file.promise);
        await act(async () => press('classroom-standard-create'));
        expect(mockApi.teacher.handleCreateFromStandard).not.toHaveBeenCalled();
        expect(tab('stream')).toBeDisabled();
        expect(byTestId('classroom-standard-cancel')).toBeDisabled();
        // The files cannot be read: told, and everything can be pressed again.
        await act(async () => file.resolve({ ok: false, status: 500 }));
        await waitFor(() => expect(byTestId('classroom-standard-error')).toBeInTheDocument());
        expect(tab('stream')).toBeEnabled();
        expect(byTestId('classroom-standard-cancel')).toBeEnabled();
    });

    test('a jump asked from the menu bar does not leave the screen', async () => {
        const { store } = renderModal();
        await startCreating();
        await act(async () => store.dispatch(requestTeacherNavigation('class-list')));
        expect(mockApi.showClassList).not.toHaveBeenCalled();
        expect(store.getState().scratchGui.classroom.teacherNavTarget).toBeNull();
        expect(byTestId('classroom-standard-view')).toBeInTheDocument();
    });

    test('2. the answer of class A does not change the tab of class B', async () => {
        renderModal();
        await startCreating();
        // Not possible by pressing any more; kept safe for a way out added later.
        act(() => mockCtl.handleSelectGroup(groupB));
        press('classroom-board-tab-now');
        await act(async () => creating.resolve({ made: 2, found: 0 }));
        expect(tab('now')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-standard-success')).not.toBeInTheDocument();
        press('classroom-board-tab-stream');
        expect(tab('stream')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-board-stream')).toBeInTheDocument();
        // Nor does class A tell it much later.
        act(() => mockCtl.handleSelectGroup(groupA));
        press('classroom-board-tab-classwork');
        expect(byTestId('classroom-standard-success')).not.toBeInTheDocument();
    });

    test('3. hidden and shown again in the middle: the same screen, still off; then the list and the notice', async () => {
        const { setVisible } = renderModal();
        await startCreating();
        setVisible(false);
        setVisible(true);
        expect(byTestId('classroom-standard-view')).toBeInTheDocument();
        for (const id of [...TABS, ...PATH, 'classroom-standard-cancel', 'classroom-standard-create']) {
            expect([id, byTestId(id).disabled]).toEqual([id, true]);
        }
        await waitFor(() => expect(byTestId('classroom-standard-item-check-chat-intro')).toBeChecked());
        await act(async () => creating.resolve({ made: 2, found: 0 }));
        expect(byTestId('classroom-standard-view')).not.toBeInTheDocument();
        expect(byTestId('classroom-standard-success')).toHaveTextContent('Created 2 assignments (in the order of the unit).');
        expect(tab('stream')).toBeEnabled();
    });

    test('3b. made while hidden: shown again on［授業］with the notice', async () => {
        const { setVisible } = renderModal();
        await startCreating();
        setVisible(false);
        await act(async () => creating.resolve({ made: 1, found: 1 }));
        setVisible(true);
        expect(byTestId('classroom-standard-view')).not.toBeInTheDocument();
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-standard-success')).toHaveTextContent('Created 1 assignment.');
        expect(tab('stream')).toBeEnabled();
    });

    test('3c. another tab was making them: told after a hide too, and the choices stay', async () => {
        const { setVisible } = renderModal();
        await startCreating();
        setVisible(false);
        await act(async () => creating.resolve({ made: 0, found: 0, busy: true }));
        setVisible(true);
        await waitFor(() => expect(byTestId('classroom-standard-busy')).toBeInTheDocument());
        expect(byTestId('classroom-standard-create')).toHaveTextContent('Create 2');
        expect(byTestId('classroom-standard-create')).toBeEnabled();
        expect(tab('stream')).toBeEnabled();
        expect(byTestId('classroom-standard-cancel')).toBeEnabled();
    });

    test('nothing was made: the screen stays and can be left at once', async () => {
        renderModal();
        await startCreating();
        await act(async () => creating.resolve({ made: 0, found: 0 }));
        expect(byTestId('classroom-standard-view')).toBeInTheDocument();
        expect(tab('stream')).toBeEnabled();
        press('classroom-standard-cancel');
        expect(byTestId('classroom-standard-view')).not.toBeInTheDocument();
    });

    test('the login expires in the middle: nothing stays off after logging in again', async () => {
        renderModal();
        await startCreating();
        loginAs(null);
        expect(byTestId('mock-login')).toBeInTheDocument();
        loginAs(jwt('a@example.com'));
        // The answer has not come: the tabs can be pressed already.
        expect(tab('stream')).toBeEnabled();
        press('classroom-board-tab-stream');
        await act(async () => creating.resolve({ made: 1, found: 0 }));
        // It tells what was made, without moving the teacher.
        expect(tab('stream')).toHaveAttribute('aria-selected', 'true');
        press('classroom-board-tab-classwork');
        expect(byTestId('classroom-standard-success')).toHaveTextContent('Created 1 assignment.');
    });

    test('made while hidden: the choices do not come back the next time the screen opens', async () => {
        const { setVisible } = renderModal();
        await startCreating();
        setVisible(false);
        await act(async () => creating.resolve({ made: 1, found: 0 }));
        setVisible(true);
        expect(byTestId('classroom-standard-success')).toBeInTheDocument();
        press('classroom-board-create-menu');
        press('classroom-board-create-standard');
        await waitFor(() => expect(byTestId('classroom-standard-item-check-chat-intro')).toBeInTheDocument());
        expect(byTestId('classroom-standard-item-check-chat-intro')).not.toBeChecked();
        expect(byTestId('classroom-standard-item-check-chat-io')).not.toBeChecked();
    });

    test('the login expires with the making itself (a 401): what was made is told after logging in again', async () => {
        renderModal();
        await startCreating();
        // The making stops at the 401 and answers at once; the silent re-login fails a little later.
        await act(async () => creating.resolve({ made: 1, found: 0 }));
        expect(byTestId('classroom-standard-success')).toHaveTextContent('Created 1 assignment.');
        loginAs(null);
        expect(byTestId('mock-login')).toBeInTheDocument();
        loginAs(jwt('a@example.com'));
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-standard-success')).toHaveTextContent('Created 1 assignment.');
    });

    test('the notice closed before the login expires does not come back', async () => {
        renderModal();
        await startCreating();
        await act(async () => creating.resolve({ made: 1, found: 0 }));
        press('classroom-board-create-menu');
        press('classroom-board-reuse');
        press('classroom-close-row-close');
        expect(byTestId('classroom-standard-success')).not.toBeInTheDocument();
        loginAs(null);
        loginAs(jwt('a@example.com'));
        expect(tab('classwork')).toHaveAttribute('aria-selected', 'true');
        expect(byTestId('classroom-standard-success')).not.toBeInTheDocument();
    });

    test('another teacher logs in after the login expired: the answer is not theirs', async () => {
        renderModal();
        await startCreating();
        loginAs(null);
        loginAs(jwt('b@example.com'));
        act(() => mockCtl.handleSelectGroup(groupA));
        await act(async () => creating.resolve({ made: 1, found: 0 }));
        press('classroom-board-tab-classwork');
        expect(byTestId('classroom-standard-success')).not.toBeInTheDocument();
    });
});

describe('while a class is being archived (#5912)', () => {
    test('4. every way to another screen is off; then the class list', async () => {
        renderModal();
        await startArchiving();
        openNotifications();
        for (const id of [...TABS, ...PATH, ...NOTICES]) {
            expect([id, byTestId(id).disabled]).toEqual([id, true]);
        }
        expectGoButton(true);
        expect(byTestId('classroom-teacher-back-to-editor')).toBeEnabled();
        expect(mockApi.showClassList).not.toHaveBeenCalled();
        await act(async () => archiving.resolve(true));
        expect(mockApi.showClassList).toHaveBeenCalledTimes(1);
        expect(byTestId('classroom-class-tabs')).not.toBeInTheDocument();
    });

    test('4b. the teacher is on another class when it ends: nothing moves', async () => {
        renderModal();
        await startArchiving();
        act(() => mockCtl.handleSelectGroup(groupB));
        await act(async () => archiving.resolve(true));
        expect(mockApi.showClassList).not.toHaveBeenCalled();
        expect(byTestId('classroom-board-stream')).toBeInTheDocument();
    });

    test('hidden and shown again in the middle: still off; a failure turns everything on', async () => {
        const { setVisible } = renderModal();
        await startArchiving();
        setVisible(false);
        setVisible(true);
        expect(byTestId('classroom-board-settings-view')).toBeInTheDocument();
        for (const id of [...TABS, ...PATH]) expect([id, byTestId(id).disabled]).toEqual([id, true]);
        await act(async () => archiving.resolve(false));
        expect(mockApi.showClassList).not.toHaveBeenCalled();
        for (const id of [...TABS, ...PATH]) expect([id, byTestId(id).disabled]).toEqual([id, false]);
    });

    test('the login expires in the middle: the late answer does not pull the teacher to the class list', async () => {
        renderModal();
        await startArchiving();
        loginAs(null);
        await act(async () => archiving.resolve(true));
        expect(byTestId('mock-login')).toBeInTheDocument();
        expect(mockApi.showClassList).not.toHaveBeenCalled();
    });
});
