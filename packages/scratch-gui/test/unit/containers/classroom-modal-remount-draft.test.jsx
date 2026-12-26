/* eslint-env jest */
/**
 * 窓の幅が変わって <GUI> と <MobileGui> が入れかわると、生徒のクラスの画面（ClassroomModal）は
 * 作り直される (#4144)。入れかけの参加コードと、席選びの途中（参加コードと選んだ番号）は、
 * <GUI> の外の redux（classroom）に持ち、作り直したあとも戻す。閉じたら・参加したら残さない。
 * 見た目のコンポーネントはスタブにして、container が渡す props だけを見る。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import { clearPendingKickRequest, savePendingKickRequest } from '../../../src/lib/classroom-kick-request-storage.js';
import classroomReducer, { classroomInitialState } from '../../../src/reducers/classroom.js';

const mockLookupClassroom = jest.fn();
const mockJoinClassroom = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        lookupClassroom: (...args) => mockLookupClassroom(...args),
        joinClassroom: (...args) => mockJoinClassroom(...args),
        verifySession: () => Promise.resolve({}),
        leaveClassroom: () => Promise.resolve(),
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
jest.mock('../../../src/lib/url-params.js', () => ({
    getUrlParams: () => ({}),
    clearClasscode: () => {},
}));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: () => {} } }));
jest.mock('../../../src/lib/lessons/open-lessons-library.js', () => ({ openAssignmentLessonsLibrary: () => {} }));
jest.mock('../../../src/containers/use-kick-request-polling.js', () => ({ __esModule: true, default: () => {} }));
jest.mock('../../../src/containers/use-student-submit.js', () => ({ __esModule: true, default: () => ({}) }));
jest.mock('../../../src/containers/use-student-assignment.js', () => ({
    __esModule: true,
    default: () => ({
        handleJoined: () => Promise.resolve('student-joined'),
        refreshLesson: () => Promise.resolve(),
    }),
}));

// The redux store lives above <GUI>, so it is the same one before and after the remount.
const makeStore = (classroom = {}) =>
    createStore(
        (state, action) => ({
            ...state,
            scratchGui: { ...state.scratchGui, classroom: classroomReducer(state.scratchGui.classroom, action) },
        }),
        {
            scratchGui: {
                classroom: { ...classroomInitialState, modalVisible: true, ...classroom },
                vm: null,
                projectTitle: '',
                lessonMode: { progress: {} },
            },
        },
    );

const renderModal = (store) =>
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomModal />
            </IntlProvider>
        </Provider>,
    );

const flush = () =>
    act(async () => {
        for (let i = 0; i < 6; i++) await Promise.resolve();
    });

const lookup = (extra = {}) => ({
    classroomId: 'c1',
    groupId: 'g1',
    className: '1年1組',
    assignmentName: '課題',
    studentCount: 40,
    takenSeats: [],
    activeKickRequestIds: [],
    expiresAt: null,
    ...extra,
});

describe('ClassroomModal keeps what the student was entering through a remount (#4144)', () => {
    beforeEach(() => {
        mockProps = null;
        mockLookupClassroom.mockReset();
        mockJoinClassroom.mockReset();
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    test('the join code typed so far comes back after the remount', async () => {
        const store = makeStore();
        const first = renderModal(store);
        expect(mockProps.joinCodeDraft).toBe('');
        act(() => mockProps.onJoinCodeDraftChange('ab3'));
        first.unmount();
        renderModal(store);
        await flush();
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.joinCodeDraft).toBe('ab3');
        expect(mockLookupClassroom).not.toHaveBeenCalled();
    });

    test('the seat selection and the picked seat come back after the remount', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        const store = makeStore();
        const first = renderModal(store);
        await act(async () => {
            await mockProps.onJoinWithCode('abc123');
        });
        act(() => mockProps.onSelectSeat(5));
        first.unmount();
        renderModal(store);
        await flush();
        expect(mockLookupClassroom).toHaveBeenLastCalledWith('abc123');
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.selectedSeat).toBe(5);
    });

    test('a picked seat taken meanwhile is not picked again', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        const store = makeStore();
        const first = renderModal(store);
        await act(async () => {
            await mockProps.onJoinWithCode('abc123');
        });
        act(() => mockProps.onSelectSeat(5));
        first.unmount();
        mockLookupClassroom.mockResolvedValue(lookup({ takenSeats: [5] }));
        renderModal(store);
        await flush();
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.selectedSeat).toBeNull();
    });

    test('closing the modal forgets what was entered', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        const store = makeStore();
        const first = renderModal(store);
        act(() => mockProps.onJoinCodeDraftChange('abc123'));
        await act(async () => {
            await mockProps.onJoinWithCode('abc123');
        });
        act(() => mockProps.onClose());
        first.unmount();
        mockLookupClassroom.mockClear();
        renderModal(store);
        await flush();
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.joinCodeDraft).toBe('');
        expect(mockLookupClassroom).not.toHaveBeenCalled();
    });

    test('joining forgets what was entered', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        mockJoinClassroom.mockResolvedValue({
            classroomId: 'c1',
            className: '1年1組',
            assignmentName: '課題',
            seatNumber: 5,
            memberId: 'm5',
            sessionToken: 'tok',
            hasAssignment: false,
        });
        const store = makeStore();
        renderModal(store);
        act(() => mockProps.onJoinCodeDraftChange('abc123'));
        await act(async () => {
            await mockProps.onJoinWithCode('abc123');
        });
        act(() => mockProps.onSelectSeat(5));
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        const { classroom } = store.getState().scratchGui;
        expect(classroom.studentJoinCodeDraft).toBe('');
        expect(classroom.studentSeatDraft).toBeNull();
    });

    test('a seat selection kept while joined is not taken up, and is forgotten', async () => {
        const store = makeStore({
            role: 'student',
            sessionToken: 'tok',
            joinCode: 'abc123',
            studentSeatDraft: { joinCode: 'abc123', selectedSeat: 5 },
        });
        renderModal(store);
        await flush();
        expect(mockProps.phase).not.toBe('student-seat');
        expect(mockLookupClassroom).not.toHaveBeenCalled();
        expect(store.getState().scratchGui.classroom.studentSeatDraft).toBeNull();
    });

    test('a failed lookup while a kick request is pending forgets the seat selection too', async () => {
        savePendingKickRequest({ requestId: 'r1', joinCode: 'abc123', seatNumber: 7 });
        mockLookupClassroom.mockRejectedValue(new Error('network'));
        const store = makeStore({ studentSeatDraft: { joinCode: 'abc123', selectedSeat: 5 } });
        renderModal(store);
        await flush();
        expect(mockLookupClassroom).toHaveBeenLastCalledWith('abc123');
        expect(mockProps.phase).toBe('student-join');
        expect(store.getState().scratchGui.classroom.studentSeatDraft).toBeNull();
    });

    // While the seat selection is looked up again, the join screen (with the code) is not shown (#4365).
    test('while the seat selection is looked up again, the join screen is not shown', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        const store = makeStore();
        const first = renderModal(store);
        await act(async () => {
            await mockProps.onJoinWithCode('abc123');
        });
        act(() => mockProps.onSelectSeat(5));
        first.unmount();
        let answer;
        mockLookupClassroom.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        renderModal(store);
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.restoringSeatSelection).toBe(true);
        await act(async () => {
            answer(lookup());
        });
        await flush();
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.selectedSeat).toBe(5);
        expect(mockProps.restoringSeatSelection).toBe(false);
    });

    test('a failed look-up again shows the join screen with its error', async () => {
        mockLookupClassroom.mockRejectedValue(new Error('network'));
        const store = makeStore({ studentSeatDraft: { joinCode: 'abc123', selectedSeat: 5 } });
        renderModal(store);
        expect(mockProps.restoringSeatSelection).toBe(true);
        await flush();
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.restoringSeatSelection).toBe(false);
        expect(mockProps.error).toBeTruthy();
    });

    test('a remount with only the join code typed so far is not a look-up again', async () => {
        const store = makeStore({ studentJoinCodeDraft: 'ab3' });
        renderModal(store);
        expect(mockProps.restoringSeatSelection).toBe(false);
        await flush();
        expect(mockProps.restoringSeatSelection).toBe(false);
    });
});
