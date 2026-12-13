/* eslint-env jest */
/**
 * 課題を移ったあと（セッションに参加コードが無い）に `?classcode=` の URL を開き直したとき (#3603)。
 * 見た目のコンポーネントはスタブにして、container が呼ぶ API・dispatch・渡す props だけを見る。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import { clearPendingKickRequest } from '../../../src/lib/classroom-kick-request-storage.js';

const mockLookupClassroom = jest.fn();
const mockJoinClassroom = jest.fn();
const mockVerifySession = jest.fn();
const mockLeaveClassroom = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        lookupClassroom: (...args) => mockLookupClassroom(...args),
        joinClassroom: (...args) => mockJoinClassroom(...args),
        verifySession: (...args) => mockVerifySession(...args),
        leaveClassroom: (...args) => mockLeaveClassroom(...args),
    },
}));

let mockProps = null;
jest.mock('../../../src/components/classroom-modal/classroom-modal.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockProps = props;
        return null;
    },
}));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => ({
    __esModule: true,
    default: (Component) => Component,
}));
let mockClasscode = null;
jest.mock('../../../src/lib/url-params.js', () => ({
    getUrlParams: () => (mockClasscode ? { classcode: mockClasscode } : {}),
    clearClasscode: () => {},
}));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: () => {} } }));
jest.mock('../../../src/lib/lessons/open-lessons-library.js', () => ({ openAssignmentLessonsLibrary: () => {} }));
jest.mock('../../../src/containers/use-kick-request-polling.js', () => ({ __esModule: true, default: () => {} }));
jest.mock('../../../src/containers/use-student-submit.js', () => ({ __esModule: true, default: () => ({}) }));
let mockContinueOptions = null;
let mockRefreshContinueOptions = () => Promise.resolve();
let mockHasStarter = false;
let mockRefreshLesson = () => Promise.resolve();
jest.mock('../../../src/containers/use-student-assignment.js', () => ({
    __esModule: true,
    default: () => ({
        continueOptions: mockContinueOptions,
        hasStarter: mockHasStarter,
        handleJoined: () => Promise.resolve('student-joined'),
        refreshLesson: () => mockRefreshLesson(),
        refreshContinueOptions: () => mockRefreshContinueOptions(),
        setHasAssignment: () => {},
    }),
}));

const mockStore = configureStore();

// 課題 A（参加コード aaaaaa）から課題 B（c-b）へ移ったあとのセッション。移った先の参加コードは知らない。
const MOVED_SESSION = {
    role: 'student',
    sessionToken: 'tok-b',
    classroomId: 'c-b',
    joinCode: null,
    seatNumber: 4,
    className: '1年1組',
    assignmentName: '課題B',
};

const renderModal = (classroom, gui = {}) => {
    const store = mockStore({
        scratchGui: {
            classroom: { role: null, sessionToken: null, ...classroom },
            vm: null,
            projectTitle: '',
            lessonMode: { progress: {} },
            ...gui,
        },
    });
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomModal />
            </IntlProvider>
        </Provider>,
    );
    return store;
};

const lookup = (classroomId) => ({
    classroomId,
    groupId: 'g1',
    className: '1年1組',
    assignmentName: classroomId === 'c-b' ? '課題B' : '課題C',
    studentCount: 40,
    takenSeats: [4],
    activeKickRequestIds: [],
    expiresAt: null,
});

const flush = async () => {
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
    });
};

describe('ClassroomModal: ?classcode= after moving to another assignment (#3603)', () => {
    beforeEach(() => {
        mockProps = null;
        mockClasscode = null;
        mockLookupClassroom.mockReset();
        mockJoinClassroom.mockReset();
        mockVerifySession.mockReset();
        mockLeaveClassroom.mockReset();
        mockVerifySession.mockResolvedValue({ valid: true, hasAssignment: false, submission: null });
        mockLeaveClassroom.mockResolvedValue({});
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    test('いまの課題の参加コードなら、セッションを消さずにおかえりなさいへ戻る', async () => {
        mockClasscode = 'bbbbbb';
        mockLookupClassroom.mockResolvedValue(lookup('c-b'));
        const store = renderModal(MOVED_SESSION);
        await flush();

        expect(mockLookupClassroom).toHaveBeenCalledWith('bbbbbb');
        expect(mockLeaveClassroom).not.toHaveBeenCalled();
        const types = store.getActions().map((a) => a.type);
        expect(types).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-status');
        expect(mockVerifySession).toHaveBeenCalledWith('tok-b');
        // 次に同じ URL を開いたときは lookup なしで分かるよう、参加コードをセッションに残す。
        const set = store.getActions().find((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
        expect(set).toEqual(
            expect.objectContaining({ classroomId: 'c-b', joinCode: 'bbbbbb', seatNumber: 4, sessionToken: 'tok-b' }),
        );
    });

    test('ほかの課題の参加コードなら、いままでどおり席を空けて番号選びへ', async () => {
        mockClasscode = 'cccccc';
        mockLookupClassroom.mockResolvedValue(lookup('c-c'));
        const store = renderModal(MOVED_SESSION);
        await flush();

        expect(mockLeaveClassroom).toHaveBeenCalledWith('tok-b', 'c-b');
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-seat');
        // lookup は 1 回だけ（確かめたときの答えを番号選びに使う）。
        expect(mockLookupClassroom).toHaveBeenCalledTimes(1);
        expect(mockVerifySession).not.toHaveBeenCalled();
    });

    test('lookup が失敗したら、いままでどおり席を空けて参加画面にエラーを出す', async () => {
        mockClasscode = 'xxxxxx';
        mockLookupClassroom.mockRejectedValue(Object.assign(new Error('nf'), { status: 404 }));
        const store = renderModal(MOVED_SESSION);
        await flush();
        await flush();

        expect(mockLeaveClassroom).toHaveBeenCalledWith('tok-b', 'c-b');
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-join');
        // 参加の画面に lookup の失敗を出す（黙って参加の画面に戻さない）。
        expect(mockProps.error).toBeTruthy();
        expect(mockProps.errorTitle).toBeTruthy();
        expect(mockVerifySession).not.toHaveBeenCalled();
    });
});
