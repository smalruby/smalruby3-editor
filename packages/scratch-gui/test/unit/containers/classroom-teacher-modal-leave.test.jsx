/* eslint-env jest */
/**
 * 採点の画面から、確認なしに離れない (#1923 C4・レビュー M1)。
 *
 * - 退室依頼のトースト（モーダルより上）の「課題を開く」・メニューバーの先生メニューは、
 *   ナビゲーションの要求（teacherNavTarget）でモーダルの画面を移す。採点の画面にいるときは、
 *   要求は受け取って消し、移動は requestLeave に渡して先生の答えを待つ。
 * - ログアウト・お知らせも同じ。モーダルの［戻る］（✕・Esc）は聞かない: 閉じても先生の画面は
 *   隠して残る（#1990）ので、何も消えない。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomTeacherModal from '../../../src/containers/classroom-teacher-modal.jsx';
import alertsReducer, { showStandardAlert } from '../../../src/reducers/alerts.js';
import classroomReducer, {
    requestTeacherNavigation,
    setTeacherLastSelection,
} from '../../../src/reducers/classroom.js';

let mockSetPhase = null;
let mockCachedToken = 'cached-token';
let mockTeacher = null;
let mockComponentProps = null;

jest.mock('../../../src/containers/use-teacher-classroom.js', () => ({
    __esModule: true,
    default: (args) => {
        mockSetPhase = args.setPhase;
        return mockTeacher;
    },
    getCachedTeacherIdToken: () => mockCachedToken,
    setCachedTeacherIdToken: () => {},
}));

jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    getCachedTeacherAuthProvider: () => 'google',
}));

jest.mock('../../../src/lib/url-params.js', () => ({
    getUrlParams: () => ({ noBeforeUnload: true }),
}));

jest.mock('../../../src/components/classroom-teacher-modal/classroom-teacher-modal.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockComponentProps = props;
        return null;
    },
}));

jest.mock('../../../src/containers/alerts.jsx', () => ({
    __esModule: true,
    default: () => 'mock-alerts',
}));

const makeTeacher = () => ({
    idToken: 'cached-token',
    authProvider: 'google',
    setIdToken: jest.fn(),
    setAuthProvider: jest.fn(),
    groups: [{ groupId: 'g1', name: '技術' }],
    groupsLoaded: true,
    selectedClassroom: null,
    selectedGroup: null,
    notificationsCenter: { unreadCount: 0, handleShowAll: jest.fn(), handleGo: jest.fn() },
    evaluation: { hasUnsavedWork: true, handleRequestLeave: jest.fn() },
    handleSelectGroup: jest.fn(),
    handleSelectClassroom: jest.fn(() => Promise.resolve()),
    handleSelectMember: jest.fn(),
    handleShowClassList: jest.fn(),
    handleTeacherLogout: jest.fn(),
    forgetTeacher: jest.fn(),
});

const renderModal = () => {
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({ alerts: alertsReducer, classroom: classroomReducer, vm: (s = null) => s }),
        }),
    );
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomTeacherModal />
            </IntlProvider>
        </Provider>,
    );
    return store;
};

describe('ClassroomTeacherModal — leaving the grading screen (#1923)', () => {
    beforeEach(() => {
        mockTeacher = makeTeacher();
        mockComponentProps = null;
    });

    const openGrading = () => {
        act(() => mockSetPhase('teacher-evaluation'));
    };

    test('the kick toast / menu bar jump waits for the answer on the grading screen', async () => {
        const store = renderModal();
        openGrading();
        act(() => {
            store.dispatch(setTeacherLastSelection({ classroomId: 'c1', groupId: 'g1' }));
            store.dispatch(requestTeacherNavigation('current-assignment', 'seat-04'));
        });
        // The request is consumed, but nothing moved yet.
        expect(store.getState().scratchGui.classroom.teacherNavTarget).toBeNull();
        expect(mockTeacher.handleSelectClassroom).not.toHaveBeenCalled();
        expect(mockTeacher.evaluation.handleRequestLeave).toHaveBeenCalledTimes(1);
        const [action, kind] = mockTeacher.evaluation.handleRequestLeave.mock.calls[0];
        expect(kind).toBe('leave');
        // 「離れる」: the jump runs with the handlers of that time.
        await act(async () => {
            action();
        });
        expect(mockTeacher.handleSelectGroup).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g1' }));
        expect(mockTeacher.handleSelectClassroom).toHaveBeenCalledWith('c1', { tab: 'members' });
        expect(mockTeacher.handleSelectMember).toHaveBeenCalledWith('seat-04');
    });

    test('outside the grading screen the jump runs at once', async () => {
        const store = renderModal();
        await act(async () => {
            store.dispatch(requestTeacherNavigation('class-list'));
        });
        expect(mockTeacher.evaluation.handleRequestLeave).not.toHaveBeenCalled();
        expect(mockTeacher.handleShowClassList).toHaveBeenCalledTimes(1);
    });

    test('logging out and the notifications ask on the grading screen', () => {
        renderModal();
        openGrading();
        act(() => mockComponentProps.containerProps.onTeacherLogout());
        act(() => mockComponentProps.containerProps.notificationsCenter.handleShowAll());
        expect(mockTeacher.evaluation.handleRequestLeave).toHaveBeenCalledTimes(2);
        expect(mockTeacher.handleTeacherLogout).not.toHaveBeenCalled();
        expect(mockTeacher.notificationsCenter.handleShowAll).not.toHaveBeenCalled();
    });

    test('closing the modal does not ask: the screen stays behind the editor (#1990)', () => {
        const store = renderModal();
        act(() => store.dispatch({ type: 'scratch-gui/classroom/OPEN_TEACHER_MODAL' }));
        openGrading();
        act(() => mockComponentProps.onClose());
        expect(mockTeacher.evaluation.handleRequestLeave).not.toHaveBeenCalled();
        expect(store.getState().scratchGui.classroom.teacherModalVisible).toBe(false);
    });

    test('the menu bar logout (navigation "logout") asks on the grading screen, then logs out and closes', async () => {
        const store = renderModal();
        openGrading();
        act(() => store.dispatch(requestTeacherNavigation('logout')));
        expect(store.getState().scratchGui.classroom.teacherNavTarget).toBeNull();
        expect(mockTeacher.handleTeacherLogout).not.toHaveBeenCalled();
        const [action, kind] = mockTeacher.evaluation.handleRequestLeave.mock.calls[0];
        expect(kind).toBe('leave');
        await act(async () => action());
        expect(mockTeacher.handleTeacherLogout).toHaveBeenCalledTimes(1);
        expect(store.getState().scratchGui.classroom.teacherModalVisible).toBe(false);
    });

    test('the grading screen with work not saved is mirrored for the menu bar', () => {
        const store = renderModal();
        expect(store.getState().scratchGui.classroom.teacherHasUnsavedWork).toBe(false);
        openGrading();
        expect(store.getState().scratchGui.classroom.teacherHasUnsavedWork).toBe(true);
    });
});

describe('ClassroomTeacherModal — leaving an assignment with changes not saved (#5831)', () => {
    const props = () => mockComponentProps.containerProps;
    const openDetail = (over) => {
        mockTeacher = {
            ...makeTeacher(),
            evaluation: { hasUnsavedWork: false, handleRequestLeave: jest.fn() },
            selectedClassroom: { classroomId: 'c1', joinCode: 'abc234' },
            assignmentHasUnsavedChanges: true,
            ...over,
        };
        mockTeacher.notificationsCenter.handleCloseNotifications = jest.fn();
        const store = renderModal();
        act(() => mockSetPhase('teacher-class-detail'));
        return store;
    };

    beforeEach(() => {
        mockComponentProps = null;
    });

    test('a way out waits for the answer; [Discard] goes to the place pressed', () => {
        openDetail();
        const action = jest.fn();
        expect(props().leaveQuestionId).toBeNull();
        act(() => props().onRequestLeave(action));
        expect(action).not.toHaveBeenCalled();
        expect(props().leaveQuestionId).not.toBeNull();
        act(() => props().onConfirmLeave());
        expect(action).toHaveBeenCalledTimes(1);
        expect(props().leaveQuestionId).toBeNull();
    });

    test('[Cancel] stays: the place pressed is forgotten', () => {
        openDetail();
        const action = jest.fn();
        act(() => props().onRequestLeave(action));
        act(() => props().onCancelLeave());
        expect(props().leaveQuestionId).toBeNull();
        act(() => props().onConfirmLeave());
        expect(action).not.toHaveBeenCalled();
    });

    test('pressing another place while asked: one question, the last place wins', () => {
        openDetail();
        const first = jest.fn();
        const last = jest.fn();
        act(() => props().onRequestLeave(first));
        const firstId = props().leaveQuestionId;
        act(() => props().onRequestLeave(last));
        // A new id draws the question again, so it takes the focus and is read again.
        expect(props().leaveQuestionId).not.toBe(firstId);
        act(() => props().onConfirmLeave());
        expect(first).not.toHaveBeenCalled();
        expect(last).toHaveBeenCalledTimes(1);
        expect(props().leaveQuestionId).toBeNull();
    });

    test('[Open notifications] asks, and the panel closes', () => {
        openDetail();
        act(() => props().notificationsCenter.handleShowAll());
        expect(mockTeacher.notificationsCenter.handleShowAll).not.toHaveBeenCalled();
        expect(mockTeacher.notificationsCenter.handleCloseNotifications).toHaveBeenCalled();
        act(() => props().onConfirmLeave());
        expect(mockTeacher.notificationsCenter.handleShowAll).toHaveBeenCalledTimes(1);
    });

    test('the blue button of a notification asks when it is about to move; the same notification opens next (#5981)', () => {
        openDetail();
        const notification = { notificationId: 'n1' };
        const move = jest.fn();
        mockTeacher.notificationsCenter.handleGo = jest.fn();
        act(() => props().notificationsCenter.handleGo(notification, 'panel'));
        // Where it goes is checked first: nothing is asked yet.
        expect(props().leaveQuestionId).toBeNull();
        const [item, where, leave] = mockTeacher.notificationsCenter.handleGo.mock.calls[0];
        expect([item, where]).toEqual([notification, 'panel']);
        act(() => leave(move));
        expect(props().leaveQuestionId).not.toBeNull();
        expect(mockTeacher.notificationsCenter.handleCloseNotifications).toHaveBeenCalledWith({ resume: true });
        expect(move).not.toHaveBeenCalled();
        act(() => props().onConfirmLeave());
        expect(move).toHaveBeenCalledTimes(1);
    });

    test('the menu bar asks, and [Discard] makes the jump', async () => {
        const store = openDetail();
        act(() => store.dispatch(requestTeacherNavigation('class-list')));
        expect(store.getState().scratchGui.classroom.teacherNavTarget).toBeNull();
        expect(mockTeacher.handleShowClassList).not.toHaveBeenCalled();
        expect(props().leaveQuestionId).not.toBeNull();
        await act(async () => props().onConfirmLeave());
        expect(mockTeacher.handleShowClassList).toHaveBeenCalledTimes(1);
    });

    test('nothing changed: every way out goes at once', async () => {
        const store = openDetail({ assignmentHasUnsavedChanges: false });
        const action = jest.fn();
        act(() => props().onRequestLeave(action));
        act(() => props().notificationsCenter.handleShowAll());
        await act(async () => store.dispatch(requestTeacherNavigation('class-list')));
        expect(action).toHaveBeenCalledTimes(1);
        expect(mockTeacher.notificationsCenter.handleShowAll).toHaveBeenCalledTimes(1);
        expect(mockTeacher.handleShowClassList).toHaveBeenCalledTimes(1);
        expect(props().leaveQuestionId).toBeNull();
    });

    test('the changes were saved while asked: the question goes away and does not come back', () => {
        const store = openDetail();
        const rerender = () =>
            act(() => store.dispatch(setTeacherLastSelection({ classroomId: `c-${Math.random()}`, groupId: 'g' })));
        act(() => props().onRequestLeave(jest.fn()));
        mockTeacher.assignmentHasUnsavedChanges = false;
        rerender();
        expect(props().leaveQuestionId).toBeNull();
        mockTeacher.assignmentHasUnsavedChanges = true;
        rerender();
        expect(props().leaveQuestionId).toBeNull();
    });

    test('「← エディタに戻る」 does not ask, and cancels an open question', () => {
        const store = openDetail();
        act(() => store.dispatch({ type: 'scratch-gui/classroom/OPEN_TEACHER_MODAL' }));
        act(() => props().onRequestLeave(jest.fn()));
        act(() => mockComponentProps.onClose());
        expect(store.getState().scratchGui.classroom.teacherModalVisible).toBe(false);
        expect(props().leaveQuestionId).toBeNull();
    });

    test('on the grading screen the same guard uses the question of that screen', () => {
        openDetail({ evaluation: { hasUnsavedWork: true, handleRequestLeave: jest.fn() } });
        act(() => mockSetPhase('teacher-evaluation'));
        const action = jest.fn();
        act(() => props().onRequestLeave(action));
        expect(mockTeacher.evaluation.handleRequestLeave).toHaveBeenCalledWith(action, 'leave');
        expect(props().leaveQuestionId).toBeNull();
    });
});

describe('ClassroomTeacherModal — comments typed on the members tab (#1990)', () => {
    beforeEach(() => {
        mockTeacher = {
            ...makeTeacher(),
            evaluation: { hasUnsavedWork: false, handleRequestLeave: jest.fn() },
            selectedClassroom: { classroomId: 'c1', joinCode: 'abc234' },
            members: [{ memberId: 'seat-03', teacherComment: 'いいね' }],
        };
        mockComponentProps = null;
    });

    const typeDraft = (text) =>
        act(() => mockComponentProps.containerProps.onChangeMemberCommentDraft('seat-03', text));

    test('the draft is kept by the container and given back to the members tab', () => {
        renderModal();
        typeDraft('もう少し');
        expect(mockComponentProps.containerProps.memberCommentDrafts).toEqual({ 'seat-03': 'もう少し' });
    });

    test('logging out over a draft not returned asks; [Stay] keeps it, [Log out] drops it', () => {
        const store = renderModal();
        typeDraft('もう少し');
        expect(store.getState().scratchGui.classroom.teacherHasUnsavedWork).toBe(true);
        act(() => mockComponentProps.containerProps.onTeacherLogout());
        expect(mockTeacher.handleTeacherLogout).not.toHaveBeenCalled();
        expect(mockComponentProps.containerProps.logoutConfirm).toBe(true);
        act(() => mockComponentProps.containerProps.onCancelLogout());
        expect(mockComponentProps.containerProps.logoutConfirm).toBe(false);
        expect(mockComponentProps.containerProps.memberCommentDrafts).toEqual({ 'seat-03': 'もう少し' });
        act(() => mockComponentProps.containerProps.onTeacherLogout());
        act(() => mockComponentProps.containerProps.onConfirmLogout());
        expect(mockTeacher.handleTeacherLogout).toHaveBeenCalledTimes(1);
        expect(mockComponentProps.containerProps.memberCommentDrafts).toEqual({});
    });

    test('a draft equal to the returned comment does not ask', () => {
        const store = renderModal();
        typeDraft('いいね');
        expect(store.getState().scratchGui.classroom.teacherHasUnsavedWork).toBe(false);
        act(() => mockComponentProps.containerProps.onTeacherLogout());
        expect(mockTeacher.handleTeacherLogout).toHaveBeenCalledTimes(1);
    });

    test('returning the comment drops its draft: no question on logout, the flag goes down', async () => {
        mockTeacher.members = [{ memberId: 'seat-03', submissionId: 'sub-3', teacherComment: 'いいね' }];
        mockTeacher.handleReturnSubmission = jest.fn(() => Promise.resolve(true));
        const store = renderModal();
        typeDraft('もう少し');
        expect(store.getState().scratchGui.classroom.teacherHasUnsavedWork).toBe(true);
        await act(async () => {
            await mockComponentProps.containerProps.onReturnSubmission('sub-3', 'もう少し', true);
        });
        expect(mockTeacher.handleReturnSubmission).toHaveBeenCalledWith('sub-3', 'もう少し', true);
        expect(mockComponentProps.containerProps.memberCommentDrafts).toEqual({});
        expect(store.getState().scratchGui.classroom.teacherHasUnsavedWork).toBe(false);
        act(() => mockComponentProps.containerProps.onTeacherLogout());
        expect(mockComponentProps.containerProps.logoutConfirm).toBe(false);
        expect(mockTeacher.handleTeacherLogout).toHaveBeenCalledTimes(1);
    });

    test('a failed return keeps the draft', async () => {
        mockTeacher.members = [{ memberId: 'seat-03', submissionId: 'sub-3', teacherComment: '' }];
        mockTeacher.handleReturnSubmission = jest.fn(() => Promise.resolve(false));
        renderModal();
        typeDraft('もう少し');
        await act(async () => {
            await mockComponentProps.containerProps.onReturnSubmission('sub-3', 'もう少し');
        });
        expect(mockComponentProps.containerProps.memberCommentDrafts).toEqual({ 'seat-03': 'もう少し' });
    });
});

describe('ClassroomTeacherModal — 「もう一度」 chosen on the members tab (#5554)', () => {
    const props = () => mockComponentProps.containerProps;
    const choose = (resubmit) => act(() => props().onChangeMemberResubmit('seat-03', resubmit));

    beforeEach(() => {
        mockTeacher = {
            ...makeTeacher(),
            evaluation: { hasUnsavedWork: false, handleRequestLeave: jest.fn() },
            selectedClassroom: { classroomId: 'c1', joinCode: 'abc234' },
            members: [{ memberId: 'seat-03', submissionId: 'sub-3', teacherComment: '' }],
        };
        mockComponentProps = null;
    });

    test('the choice is kept with the submission it was made for, and dropped once returned', async () => {
        mockTeacher.handleReturnSubmission = jest.fn(() => Promise.resolve(true));
        renderModal();
        choose(true);
        expect(props().memberReturnDrafts).toEqual({ 'seat-03': { submissionId: 'sub-3', resubmit: true } });
        expect(props().memberCommentDrafts).toEqual({});
        await act(async () => {
            await props().onReturnSubmission('sub-3', '', true);
        });
        expect(props().memberReturnDrafts).toEqual({});
    });

    test('a return that overlapped a resubmission keeps the comment', async () => {
        mockTeacher.handleReturnSubmission = jest.fn(() => Promise.resolve(false));
        mockTeacher.replacedSubmissionIds = ['sub-3'];
        renderModal();
        act(() => props().onChangeMemberCommentDraft('seat-03', 'もう少し'));
        choose(true);
        await act(async () => {
            await props().onReturnSubmission('sub-3', 'もう少し', true);
        });
        expect(props().memberCommentDrafts).toEqual({ 'seat-03': 'もう少し' });
        expect(props().replacedSubmissionIds).toEqual(['sub-3']);
    });
});

describe('ClassroomTeacherModal — the login expires (#1990 M1)', () => {
    const jwt = (email) => `h.${btoa(JSON.stringify({ email }))}.s`;
    const rerenderWith = (store, token) => {
        mockTeacher.idToken = token;
        // A 401 the silent re-login could not fix forgets the cached token too.
        mockCachedToken = token;
        act(() => store.dispatch(setTeacherLastSelection({ classroomId: `c-${Math.random()}`, groupId: 'g' })));
    };

    beforeEach(() => {
        mockTeacher = makeTeacher();
        mockComponentProps = null;
    });
    afterEach(() => {
        mockCachedToken = 'cached-token';
    });

    test('expired on the grading screen: the login screen, everything kept; the same teacher comes back', () => {
        mockTeacher.idToken = jwt('a@example.com');
        const store = renderModal();
        act(() => mockSetPhase('teacher-evaluation'));
        rerenderWith(store, null);
        expect(mockComponentProps.containerProps.phase).toBe('teacher-login');
        const state = store.getState().scratchGui.classroom;
        expect(state.teacherLoggedIn).toBe(false);
        // The grading drafts behind the login screen still count (reload question, menu).
        expect(state.teacherHasUnsavedWork).toBe(true);
        expect(state.teacherLogoutCount).toBe(0);
        rerenderWith(store, jwt('a@example.com'));
        expect(mockComponentProps.containerProps.phase).toBe('teacher-evaluation');
        expect(mockTeacher.forgetTeacher).not.toHaveBeenCalled();
    });

    test('another teacher logging in after the expiry does not get the previous screen', () => {
        mockTeacher.idToken = jwt('a@example.com');
        const store = renderModal();
        act(() => mockSetPhase('teacher-evaluation'));
        rerenderWith(store, null);
        rerenderWith(store, jwt('b@example.com'));
        expect(mockComponentProps.containerProps.phase).not.toBe('teacher-evaluation');
        expect(mockTeacher.forgetTeacher).toHaveBeenCalled();
    });

    test('another teacher logging in after the expiry does not get the comments typed before', () => {
        Object.assign(mockTeacher, {
            idToken: jwt('a@example.com'),
            selectedClassroom: { classroomId: 'c1', joinCode: 'abc234' },
            members: [{ memberId: 'seat-03', teacherComment: '' }],
        });
        const store = renderModal();
        act(() => mockComponentProps.containerProps.onChangeMemberCommentDraft('seat-03', 'もう少し'));
        rerenderWith(store, null);
        expect(mockComponentProps.containerProps.memberCommentDrafts).toEqual({ 'seat-03': 'もう少し' });
        // Both teachers manage the class, so the same assignment can be opened.
        rerenderWith(store, jwt('b@example.com'));
        expect(mockComponentProps.containerProps.memberCommentDrafts).toEqual({});
        expect(store.getState().scratchGui.classroom.teacherHasUnsavedWork).toBe(false);
    });

    test('logging in again closes the 「login expired」 notice (#3863)', () => {
        mockTeacher.idToken = jwt('a@example.com');
        const store = renderModal();
        rerenderWith(store, null);
        act(() => store.dispatch(showStandardAlert('classroomTeacherSessionExpired')));
        const expiredShown = () =>
            store.getState().scratchGui.alerts.alertsList.some((a) => a.alertId === 'classroomTeacherSessionExpired');
        expect(expiredShown()).toBe(true);
        rerenderWith(store, jwt('a@example.com'));
        expect(expiredShown()).toBe(false);
    });

    test('a logout on purpose is not an expiry: no screen to come back to', () => {
        mockTeacher.idToken = jwt('a@example.com');
        mockTeacher.evaluation = { hasUnsavedWork: false, handleRequestLeave: jest.fn((action) => action()) };
        const store = renderModal();
        act(() => mockSetPhase('teacher-evaluation'));
        act(() => mockComponentProps.containerProps.onTeacherLogout());
        expect(store.getState().scratchGui.classroom.teacherLogoutCount).toBe(1);
        rerenderWith(store, null);
        // The real logout goes to the login screen itself; nothing brings the grading screen back.
        act(() => mockSetPhase('teacher-login'));
        rerenderWith(store, jwt('a@example.com'));
        expect(mockComponentProps.containerProps.phase).toBe('teacher-login');
    });
});

describe('ClassroomTeacherModal — the important notice in the band (#5982)', () => {
    const notice = { notificationId: 'b1', category: 'important', title: 'Stops at 22:00', dismissedAt: null };
    const renderInBand = () => {
        mockTeacher = makeTeacher();
        mockTeacher.notificationsCenter = { ...mockTeacher.notificationsCenter, notifications: [notice], band: {} };
        const store = renderModal();
        return () => {
            const { container } = render(
                <Provider store={store}>
                    <IntlProvider locale="en">{mockComponentProps.band}</IntlProvider>
                </Provider>,
            );
            return container.textContent;
        };
    };

    test.each([['teacher-class-list'], ['teacher-dashboard'], ['teacher-class-detail'], ['teacher-evaluation']])(
        'is under the alerts of the editor: %s',
        (phase) => {
            const bandText = renderInBand();
            act(() => mockSetPhase(phase));
            const text = bandText();
            expect(text).toMatch(/^mock-alerts.*Stops at 22:00/);
        },
    );

    test('is not on the login screen', () => {
        const bandText = renderInBand();
        act(() => mockSetPhase('teacher-login'));
        expect(bandText()).toBe('mock-alerts');
    });
});
