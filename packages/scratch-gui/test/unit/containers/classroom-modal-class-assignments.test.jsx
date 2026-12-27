/* eslint-env jest */
/**
 * クラスの課題を選ぶ（EPIC #2704）: 一覧を開く・移る・番号が使用中・席が無い・移る前の確認。
 * 見た目のコンポーネントはスタブにして、container が渡す props と API の呼び方だけを見る。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import {
    clearPendingKickRequest,
    loadPendingKickRequest,
    savePendingKickRequest,
} from '../../../src/lib/classroom-kick-request-storage.js';
import { forgetStudentView } from '../../../src/lib/classroom-student-view-memory.js';

const mockApi = {
    verifySession: jest.fn(),
    listClassAssignments: jest.fn(),
    switchClassroom: jest.fn(),
    createSwitchKickRequest: jest.fn(),
    cancelSwitchKickRequest: jest.fn(() => Promise.resolve(null)),
    getSwitchKickRequest: jest.fn(),
    listMyClassSubmissions: jest.fn(),
};
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: new Proxy(
        {},
        {
            get:
                (_t, name) =>
                (...args) =>
                    mockApi[name] ? mockApi[name](...args) : Promise.resolve({}),
        },
    ),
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
let mockUnchangedSinceSubmit = false;
jest.mock('../../../src/lib/classroom-unsent-changes.js', () => ({
    isUnchangedSinceSubmit: (_vm, mark) => !!mark && mockUnchangedSinceSubmit,
}));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: () => {} } }));
jest.mock('../../../src/lib/lessons/open-lessons-library.js', () => ({ openAssignmentLessonsLibrary: () => {} }));
jest.mock('../../../src/containers/use-kick-request-polling.js', () => ({ __esModule: true, default: () => {} }));
const mockStartSubmit = jest.fn();
jest.mock('../../../src/containers/use-student-submit.js', () => ({
    __esModule: true,
    default: () => ({ handleStartSubmit: mockStartSubmit }),
}));
const mockHandleJoined = jest.fn();
jest.mock('../../../src/containers/use-student-assignment.js', () => ({
    __esModule: true,
    default: () => ({
        handleJoined: (...args) => mockHandleJoined(...args),
        refreshLesson: () => Promise.resolve(),
        refreshContinueOptions: () => Promise.resolve(),
        setHasAssignment: () => {},
    }),
}));

const mockStore = configureStore();

const session = {
    role: 'student',
    classroomId: 'a1',
    groupId: 'g1',
    className: '6年1組',
    assignmentName: 'はじめに',
    joinCode: 'ABC123',
    seatNumber: 3,
    memberId: 'seat-03',
    sessionToken: 'tok1',
};

const renderModal = ({ projectChanged = false, classroom = session } = {}) => {
    const store = mockStore({
        scratchGui: {
            classroom,
            vm: null,
            projectTitle: '',
            projectChanged,
            lessonMode: { progress: {} },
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

const list = {
    groupId: 'g1',
    className: '6年1組',
    topics: [],
    todayAssignmentId: 'a2',
    assignments: [
        { classroomId: 'a1', name: 'はじめに', topic: null, sortDate: '2026-10-20', status: 'inProgress' },
        { classroomId: 'a2', name: 'めいろ', topic: null, sortDate: '2026-10-27', status: 'todo' },
    ],
};

const target = list.assignments[1];

describe('ClassroomModal class assignments (EPIC #2704)', () => {
    beforeEach(() => {
        mockProps = null;
        Object.values(mockApi).forEach((fn) => fn.mockReset());
        mockApi.cancelSwitchKickRequest.mockResolvedValue(null);
        mockStartSubmit.mockReset();
        mockHandleJoined.mockReset();
        mockHandleJoined.mockResolvedValue('student-joined');
        mockApi.verifySession.mockResolvedValue({ valid: true, todayAssignmentId: null });
        mockApi.listClassAssignments.mockResolvedValue(list);
        window.localStorage.clear();
        clearPendingKickRequest();
        // 作り直しの覚え（#4271）はモジュールの中にあり、開いたまま外したテストのあとに残る。テストごとに忘れる
        forgetStudentView();
    });

    test('opens the list and reads it with the session', async () => {
        renderModal();
        await act(async () => {
            await mockProps.onOpenClassAssignments();
        });
        expect(mockProps.phase).toBe('student-class-assignments');
        expect(mockApi.listClassAssignments).toHaveBeenCalledWith('tok1', 'a1');
        expect(mockProps.classAssignments).toEqual(list);
    });

    test('the reflection reads the own submissions, shows the slides and closes when the list is left (#3816)', async () => {
        mockApi.listMyClassSubmissions.mockResolvedValue({
            groupId: 'g1',
            topics: [],
            assignments: [
                {
                    classroomId: 'a1',
                    name: 'はじめに',
                    topic: null,
                    sortDate: '2026-10-20',
                    status: 'submitted',
                    submission: {
                        thumbnailUrl: 'u',
                        screenshotUrls: [],
                        screenshotLabels: null,
                        teacherComment: null,
                    },
                },
            ],
        });
        renderModal();
        await act(async () => {
            await mockProps.onOpenClassAssignments();
        });
        expect(mockProps.reflection).toBeNull();
        await act(async () => {
            await mockProps.onOpenReflection();
        });
        expect(mockApi.listMyClassSubmissions).toHaveBeenCalledWith('tok1', 'a1');
        expect(mockProps.reflection.isLoading).toBe(false);
        expect(mockProps.reflection.slides.map((x) => x.classroomId)).toEqual(['a1']);
        act(() => mockProps.onCloseReflection());
        expect(mockProps.reflection).toBeNull();
        // 開いたまま一覧を離れたら閉じる（次に一覧を開いたときは一覧から）
        await act(async () => {
            await mockProps.onOpenReflection();
        });
        expect(mockProps.reflection).not.toBeNull();
        act(() => mockProps.onBackFromClassAssignments());
        expect(mockProps.reflection).toBeNull();
    });

    test('a failed read of the reflection is shown as an error to retry (#3816)', async () => {
        mockApi.listMyClassSubmissions.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
        renderModal();
        await act(async () => {
            await mockProps.onOpenClassAssignments();
        });
        await act(async () => {
            await mockProps.onOpenReflection();
        });
        expect(mockProps.reflection).toEqual({ slides: [], isLoading: false, error: 'failed' });
    });

    describe('the screen is made again while the modal stays open (#4271)', () => {
        // 画面の大きさを変えて PC の画面とスマホの画面が入れかわると、GUI ごと作り直され、このモーダルも
        // 作り直される（ResponsiveGui）。閉じたのではないので、ふりかえりと見ていた回をそのまま残す。
        const submissions = {
            groupId: 'g1',
            topics: [],
            assignments: ['a1', 'a2'].map((classroomId) => ({
                classroomId,
                name: classroomId,
                topic: null,
                sortDate: '2026-10-20',
                status: 'submitted',
                submission: { thumbnailUrl: 'u', screenshotUrls: [], screenshotLabels: null, teacherComment: null },
            })),
        };
        const renderOpen = (state) => {
            // 同じ classroom の間は同じ物を返す（useSelector が毎回ちがう物を受け取ると描画が止まらない）
            const progress = {};
            let last = null;
            const store = mockStore(() => {
                if (!last || last.scratchGui.classroom !== state.classroom) {
                    last = {
                        scratchGui: {
                            classroom: state.classroom,
                            vm: null,
                            projectTitle: '',
                            projectChanged: false,
                            lessonMode: { progress },
                        },
                    };
                }
                return last;
            });
            const tree = () => (
                <Provider store={store}>
                    <IntlProvider locale="en">
                        <ClassroomModal key={state.key} />
                    </IntlProvider>
                </Provider>
            );
            const view = render(tree());
            return { rerender: () => view.rerender(tree()), unmount: () => view.unmount() };
        };
        const openReflection = async () => {
            await act(async () => {
                await mockProps.onOpenClassAssignments();
            });
            await act(async () => {
                await mockProps.onOpenReflection();
            });
            act(() => mockProps.onReflectionIndexChange(1));
        };

        beforeEach(() => {
            mockApi.listMyClassSubmissions.mockResolvedValue(submissions);
        });

        test('keeps the reflection and the slide seen, without checking the session again', async () => {
            const state = { classroom: { ...session, modalVisible: true }, key: 'gui' };
            const view = renderOpen(state);
            await act(async () => {});
            await openReflection();
            const verifyCalls = mockApi.verifySession.mock.calls.length;
            // PC の画面 → スマホの画面（別の木に作り直す）
            state.key = 'mobile';
            await act(async () => view.rerender());
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.reflection.slides.map((x) => x.classroomId)).toEqual(['a1', 'a2']);
            expect(mockProps.reflectionInitialIndex).toBe(1);
            expect(mockProps.classAssignments).toEqual(list);
            expect(mockApi.verifySession.mock.calls.length).toBe(verifyCalls);
            expect(mockApi.listMyClassSubmissions).toHaveBeenCalledTimes(1);
            // もう一度（スマホ → PC）
            state.key = 'gui';
            await act(async () => view.rerender());
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.reflectionInitialIndex).toBe(1);
            // 一覧へもどってから作り直しても、一覧のまま
            act(() => mockProps.onCloseReflection());
            state.key = 'mobile';
            await act(async () => view.rerender());
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.reflection).toBeNull();
            // もどるの行き先も同じ
            act(() => mockProps.onBackFromClassAssignments());
            expect(mockProps.phase).toBe('student-status');
            view.unmount();
        });

        test('made again while the list is still being read: reads it again', async () => {
            // groupId が無いと、おかえりなさいでクラスの流れ（一覧と同じ口）を読まない
            const state = { classroom: { ...session, groupId: null, modalVisible: true }, key: 'gui' };
            const view = renderOpen(state);
            await act(async () => {});
            mockApi.listClassAssignments.mockReturnValueOnce(new Promise(() => {}));
            act(() => {
                mockProps.onOpenClassAssignments();
            });
            mockApi.listClassAssignments.mockClear();
            state.key = 'mobile';
            await act(async () => view.rerender());
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockApi.listClassAssignments).toHaveBeenCalledWith('tok1', 'a1');
            expect(mockProps.classAssignments).toEqual(list);
            view.unmount();
        });

        test('closing the modal and opening it again starts at the welcome back screen, as before', async () => {
            const state = { classroom: { ...session, modalVisible: true }, key: 'gui' };
            const view = renderOpen(state);
            await act(async () => {});
            await openReflection();
            // 閉じる: 閉じた状態でモーダルが外れる
            state.classroom = { ...session, modalVisible: false };
            view.unmount();
            state.classroom = { ...session, modalVisible: true };
            mockApi.verifySession.mockClear();
            const again = renderOpen(state);
            await act(async () => {});
            expect(mockProps.phase).toBe('student-status');
            expect(mockProps.reflection).toBeNull();
            expect(mockApi.verifySession).toHaveBeenCalledTimes(1);
            again.unmount();
        });

        test('the welcome back screen made again checks the session again, as before', async () => {
            const state = { classroom: { ...session, modalVisible: true }, key: 'gui' };
            const view = renderOpen(state);
            await act(async () => {});
            mockApi.verifySession.mockClear();
            state.key = 'mobile';
            await act(async () => view.rerender());
            expect(mockProps.phase).toBe('student-status');
            expect(mockApi.verifySession).toHaveBeenCalledTimes(1);
            view.unmount();
        });
    });

    test('the welcome back screen reads the class stream: today is the pinned one, previous is the joined one (#3810)', async () => {
        renderModal();
        await act(async () => {});
        expect(mockApi.listClassAssignments).toHaveBeenCalledWith('tok1', 'a1');
        expect(mockProps.classStream.today).toMatchObject({ isCurrent: false, kind: 'new' });
        expect(mockProps.classStream.today.assignment.classroomId).toBe('a2');
        expect(mockProps.classStream.previous).toMatchObject({ isCurrent: true, needsSubmit: true });
    });

    test('［提出する］ of the previous card starts the submission when it is the open assignment (#3810)', async () => {
        renderModal();
        await act(async () => {});
        act(() => mockProps.onSubmitPrevious(mockProps.classStream.previous));
        expect(mockStartSubmit).toHaveBeenCalled();
        expect(mockApi.switchClassroom).not.toHaveBeenCalled();
    });

    test('「前回の作品を出す」 then 「今日の課題にもどる」 moves to today’s assignment (#3864)', async () => {
        mockApi.switchClassroom.mockResolvedValue({
            classroomId: 'a2',
            className: '6年1組',
            assignmentName: 'めいろ',
            seatNumber: 3,
            memberId: 'seat-03',
            sessionToken: 'tok2',
            classSeatId: 'mark',
        });
        renderModal();
        await act(async () => {});
        expect(mockProps.backToToday).toBeNull();
        act(() => mockProps.onSubmitPrevious(mockProps.classStream.previous));
        expect(mockStartSubmit).toHaveBeenCalled();
        // The submit done screen gets today's assignment to go back to.
        expect(mockProps.backToToday).toMatchObject({ classroomId: 'a2', name: 'めいろ' });
        await act(async () => {
            await mockProps.onBackToToday(mockProps.backToToday);
        });
        expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a2');
        expect(mockProps.backToToday).toBeNull();
    });

    test('［提出する］ of the previous card opens another previous assignment (#3810)', async () => {
        mockApi.switchClassroom.mockResolvedValue({
            classroomId: 'a0',
            className: '6年1組',
            assignmentName: 'まえ',
            seatNumber: 3,
            memberId: 'seat-03',
            sessionToken: 'tok2',
            classSeatId: 'mark',
        });
        renderModal();
        await act(async () => {});
        const previous = { assignment: { classroomId: 'a0', name: 'まえ' }, isCurrent: false, needsSubmit: true };
        await act(async () => {
            await mockProps.onSubmitPrevious(previous);
        });
        expect(mockStartSubmit).not.toHaveBeenCalled();
        expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a0');
    });

    test('no stream when the class assignments cannot be read (#3810)', async () => {
        mockApi.listClassAssignments.mockRejectedValue(new Error('down'));
        renderModal();
        await act(async () => {});
        expect(mockProps.classStream).toBeNull();
    });

    test('moves with the same seat and keeps the class, without a join code', async () => {
        mockApi.switchClassroom.mockResolvedValue({
            classroomId: 'a2',
            className: '6年1組',
            assignmentName: 'めいろ',
            seatNumber: 3,
            memberId: 'seat-03',
            sessionToken: 'tok2',
            classSeatId: 'mark',
        });
        const store = renderModal();
        await act(async () => {
            await mockProps.onSelectClassAssignment(target);
        });
        expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a2');
        const action = store.getActions().find((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
        expect(action).toMatchObject({ classroomId: 'a2', groupId: 'g1', joinCode: null, sessionToken: 'tok2' });
        expect(mockProps.phase).toBe('student-joined');
        expect(JSON.parse(window.localStorage.getItem('smalruby:classroom:classSeatIds'))).toEqual({
            'group:g1': { seatNumber: 3, classSeatId: 'mark' },
        });
    });

    test('does not show the comment of the assignment moved from as the previous comment (#3847)', async () => {
        mockApi.switchClassroom.mockResolvedValue({
            classroomId: 'a2',
            className: '6年1組',
            assignmentName: 'めいろ',
            seatNumber: 3,
            memberId: 'seat-03',
            sessionToken: 'tok2',
            previousComment: { assignmentName: 'はじめに', teacherComment: 'よくできました' },
        });
        renderModal();
        await act(async () => {
            await mockProps.onSelectClassAssignment(target);
        });
        expect(mockProps.joinedInfo).toMatchObject({ assignmentName: 'めいろ', previousComment: null });
    });

    test.each(['submitted', 'returned'])(
        'asks before moving from a %s assignment with the changes since submitting (#3869)',
        (submissionStatus) => {
            renderModal({ projectChanged: true, classroom: { ...session, submissionStatus } });
            act(() => mockProps.onSelectClassAssignment(target));
            expect(mockProps.switchConfirm).toEqual({
                to: target,
                fromName: 'はじめに',
                fromSubmitted: true,
                fromExpired: false,
            });
        },
    );

    describe('the work submitted and the changes since then (#5301)', () => {
        const submitted = {
            ...session,
            submissionStatus: 'submitted',
            submittedWorkMark: { generation: 1, changeCount: 2 },
        };
        afterEach(() => {
            mockUnchangedSinceSubmit = false;
        });

        test('moves without asking when nothing changed since submitting, although it is not saved', async () => {
            mockUnchangedSinceSubmit = true;
            mockApi.switchClassroom.mockResolvedValue({
                classroomId: 'a2',
                className: '6年1組',
                assignmentName: 'めいろ',
                seatNumber: 3,
                memberId: 'seat-03',
                sessionToken: 'tok2',
            });
            renderModal({ projectChanged: true, classroom: submitted });
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
            expect(mockProps.switchConfirm).toBeNull();
            expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a2');
        });

        test('asks when the work changed after submitting', () => {
            renderModal({ projectChanged: true, classroom: submitted });
            act(() => mockProps.onSelectClassAssignment(target));
            expect(mockApi.switchClassroom).not.toHaveBeenCalled();
            expect(mockProps.switchConfirm).toMatchObject({ fromSubmitted: true });
        });
    });

    describe('the current assignment is past its storage period (#3877)', () => {
        const expiredList = { ...list, currentExpired: true, assignments: [list.assignments[1]] };

        test('the list opens with the live assignments and the name of the current one', async () => {
            mockApi.listClassAssignments.mockResolvedValue(expiredList);
            renderModal();
            await act(async () => {
                await mockProps.onOpenClassAssignments();
            });
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.error).toBeFalsy();
            expect(mockProps.classAssignments.currentExpired).toBe(true);
            expect(mockProps.classroomState.assignmentName).toBe('はじめに');
        });

        test('the welcome back screen shows today’s card, without a card of the expired one', async () => {
            mockApi.listClassAssignments.mockResolvedValue(expiredList);
            renderModal();
            await act(async () => {});
            expect(mockProps.classStream.today.assignment.classroomId).toBe('a2');
            expect(mockProps.classStream.today.isCurrent).toBe(false);
            expect(mockProps.classStream.current).toBeNull();
        });

        test('moves to a live assignment of the class', async () => {
            mockApi.listClassAssignments.mockResolvedValue(expiredList);
            mockApi.switchClassroom.mockResolvedValue({
                classroomId: 'a2',
                className: '6年1組',
                assignmentName: 'めいろ',
                seatNumber: 3,
                memberId: 'seat-03',
                sessionToken: 'tok2',
                classSeatId: 'mark',
            });
            renderModal();
            await act(async () => {
                await mockProps.onOpenClassAssignments();
            });
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
            expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a2');
            expect(mockProps.phase).toBe('student-joined');
        });

        test('the confirmation before moving does not offer to submit to the expired assignment', async () => {
            mockApi.listClassAssignments.mockResolvedValue(expiredList);
            renderModal({ projectChanged: true });
            await act(async () => {
                await mockProps.onOpenClassAssignments();
            });
            act(() => mockProps.onSelectClassAssignment(target));
            expect(mockApi.switchClassroom).not.toHaveBeenCalled();
            expect(mockProps.switchConfirm).toEqual({
                to: target,
                fromName: 'はじめに',
                fromSubmitted: false,
                fromExpired: true,
            });
            // Even if asked, it never starts a submission to the expired assignment.
            act(() => mockProps.onSubmitThenSwitch());
            expect(mockStartSubmit).not.toHaveBeenCalled();
        });

        test('the list says it expired only after the confirmation was made: never starts a submission', async () => {
            let answerList;
            mockApi.listClassAssignments.mockImplementation(
                () =>
                    new Promise((resolve) => {
                        answerList = resolve;
                    }),
            );
            renderModal({ projectChanged: true });
            // The welcome back screen asks for the list of the class stream; it has not answered yet.
            await act(async () => {});
            act(() => mockProps.onSelectClassAssignment(target));
            expect(mockProps.switchConfirm.fromExpired).toBe(false);
            await act(async () => {
                answerList(expiredList);
            });
            expect(mockProps.classAssignments.currentExpired).toBe(true);
            act(() => mockProps.onSubmitThenSwitch());
            expect(mockStartSubmit).not.toHaveBeenCalled();
        });
    });

    test('asks before moving when the work changed, and submit-then-move opens the submission', async () => {
        renderModal({ projectChanged: true });
        act(() => mockProps.onSelectClassAssignment(target));
        expect(mockApi.switchClassroom).not.toHaveBeenCalled();
        expect(mockProps.switchConfirm).toEqual({
            to: target,
            fromName: 'はじめに',
            fromSubmitted: false,
            fromExpired: false,
        });
        act(() => mockProps.onSubmitThenSwitch());
        expect(mockStartSubmit).toHaveBeenCalled();
        expect(mockProps.switchConfirm).toBeNull();
    });

    // 提出の確認で［やめる］を押しても、モーダルを閉じずに、移る前の確認を出した画面へ戻す (#3848)。
    describe('［やめる］ of the submission started by submit-then-move goes back, not closing the modal (#3848)', () => {
        test('from the list: back to the list', async () => {
            renderModal({ projectChanged: true });
            act(() => mockProps.onOpenClassAssignments());
            await act(async () => {});
            act(() => mockProps.onSelectClassAssignment(target));
            act(() => mockProps.onSubmitThenSwitch());
            expect(mockStartSubmit).toHaveBeenCalledWith({ cancelTo: 'student-class-assignments' });
        });

        test('from the class stream: back to the stream', async () => {
            renderModal({ projectChanged: true });
            await act(async () => {});
            expect(mockProps.phase).toBe('student-status');
            act(() => mockProps.onSelectClassAssignment(target));
            expect(mockProps.phase).toBe('student-class-assignments');
            act(() => mockProps.onSubmitThenSwitch());
            expect(mockStartSubmit).toHaveBeenCalledWith({ cancelTo: 'student-status' });
        });
    });

    // 「前回の作品を出す」から開いた提出の確認で［やめる］を押したら、開く前のストリームの画面へ戻す (#3870)。
    describe('［やめる］ of the submission started by 「前回の作品を出す」 goes back to the stream (#3870)', () => {
        test('from the welcome back screen: back to it', async () => {
            renderModal();
            await act(async () => {});
            expect(mockProps.phase).toBe('student-status');
            act(() => mockProps.onSubmitPrevious(mockProps.classStream.previous));
            expect(mockStartSubmit).toHaveBeenCalledWith({ cancelTo: 'student-status' });
        });

        test('after moving to the previous assignment: back to its stream', async () => {
            mockApi.switchClassroom.mockResolvedValue({
                classroomId: 'a0',
                className: '6年1組',
                assignmentName: 'まえ',
                seatNumber: 3,
                memberId: 'seat-03',
                sessionToken: 'tok2',
                classSeatId: 'mark',
            });
            mockApi.listClassAssignments.mockResolvedValue({
                ...list,
                assignments: [
                    { classroomId: 'a0', name: 'まえ', topic: null, sortDate: '2026-10-13', status: 'inProgress' },
                    ...list.assignments,
                ],
            });
            renderModal();
            await act(async () => {});
            const previous = { assignment: { classroomId: 'a0', name: 'まえ' }, isCurrent: false, needsSubmit: true };
            await act(async () => {
                await mockProps.onSubmitPrevious(previous);
            });
            expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a0');
            expect(mockProps.phase).toBe('student-joined');
            expect(mockStartSubmit).not.toHaveBeenCalled();
            // On the stream of the assignment moved to, its card submits the open assignment.
            act(() =>
                mockProps.onSubmitPrevious({ assignment: { classroomId: 'a0', name: 'まえ' }, isCurrent: true }),
            );
            expect(mockStartSubmit).toHaveBeenCalledWith({ cancelTo: 'student-joined' });
        });
    });

    const moved = {
        classroomId: 'a2',
        className: '6年1組',
        assignmentName: 'めいろ',
        seatNumber: 3,
        memberId: 'seat-03',
        sessionToken: 'tok2',
    };

    test('moving without submitting does not ask about replacing the work again', async () => {
        mockApi.switchClassroom.mockResolvedValue(moved);
        renderModal({ projectChanged: true });
        act(() => mockProps.onSelectClassAssignment(target));
        await act(async () => {
            await mockProps.onSwitchWithoutSubmit();
        });
        expect(mockHandleJoined).toHaveBeenCalledWith('tok2', 'a2', false, { overwriteConfirmed: true });
    });

    test('moving without the confirmation keeps the replace confirmation', async () => {
        mockApi.switchClassroom.mockResolvedValue(moved);
        renderModal();
        await act(async () => {
            await mockProps.onSelectClassAssignment(target);
        });
        expect(mockHandleJoined).toHaveBeenCalledWith('tok2', 'a2', false, { overwriteConfirmed: false });
    });

    test('moving to the assignment of a pending kick request drops the request', async () => {
        savePendingKickRequest({ requestId: 'r1', toClassroomId: 'a2', toName: 'めいろ', seatNumber: 3 });
        mockApi.switchClassroom.mockResolvedValue(moved);
        renderModal();
        expect(mockProps.switchKickPending).toMatchObject({ requestId: 'r1' });
        await act(async () => {
            await mockProps.onSelectClassAssignment(target);
        });
        expect(loadPendingKickRequest()).toBeNull();
        expect(mockProps.switchKickPending).toBeNull();
    });

    test('without a session the request to move is dropped (not watched by a later session)', async () => {
        savePendingKickRequest({ requestId: 'r1', toClassroomId: 'a2', toName: 'めいろ', seatNumber: 3 });
        await act(async () => {
            renderModal({ classroom: { ...session, sessionToken: null, classroomId: null } });
        });
        expect(loadPendingKickRequest()).toBeNull();
        expect(mockProps.switchKickPending).toBeNull();
    });

    test('a taken seat asks the teacher at once and keeps the request with the assignment to move to', async () => {
        const conflict = Object.assign(new Error('taken'), {
            status: 409,
            body: { reason: 'seat-taken', seatNumber: 3 },
        });
        mockApi.switchClassroom.mockRejectedValue(conflict);
        mockApi.createSwitchKickRequest.mockResolvedValue({ requestId: 'r1' });
        renderModal();
        await act(async () => {
            await mockProps.onSelectClassAssignment(target);
        });
        expect(mockApi.createSwitchKickRequest).toHaveBeenCalledWith('tok1', 'a1', 'a2', null);
        expect(loadPendingKickRequest()).toMatchObject({ requestId: 'r1', toClassroomId: 'a2', seatNumber: 3 });
        expect(mockProps.switchKickPending).toMatchObject({ toName: 'めいろ' });
    });

    describe('while waiting to move (#5374)', () => {
        const other = { classroomId: 'a3', name: 'ピンポン' };
        const wait = async () => {
            mockApi.switchClassroom.mockRejectedValue(
                Object.assign(new Error('taken'), { status: 409, body: { seatNumber: 3 } }),
            );
            mockApi.createSwitchKickRequest.mockReset();
            mockApi.createSwitchKickRequest.mockResolvedValueOnce({ requestId: 'r1' });
            mockApi.cancelSwitchKickRequest.mockReset();
            mockApi.cancelSwitchKickRequest.mockResolvedValue(null);
            renderModal();
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
        };

        test('pressing the same assignment again does not tell the teacher twice', async () => {
            await wait();
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
            expect(mockApi.createSwitchKickRequest).toHaveBeenCalledTimes(1);
            expect(mockProps.switchKickPending).toMatchObject({ requestId: 'r1' });
        });

        test('choosing another assignment takes the first request back', async () => {
            await wait();
            mockApi.createSwitchKickRequest.mockResolvedValueOnce({ requestId: 'r2' });
            await act(async () => {
                await mockProps.onSelectClassAssignment(other);
            });
            expect(mockApi.cancelSwitchKickRequest).toHaveBeenCalledWith('tok1', 'a1', 'r1', 'a2');
            expect(mockProps.switchKickPending).toMatchObject({ requestId: 'r2', toClassroomId: 'a3' });
        });

        test('stopping takes the request back and stays on the current assignment', async () => {
            await wait();
            act(() => mockProps.onStopSwitchWaiting());
            expect(mockApi.cancelSwitchKickRequest).toHaveBeenCalledWith('tok1', 'a1', 'r1', 'a2');
            expect(mockProps.switchKickPending).toBeNull();
            expect(loadPendingKickRequest()).toBeNull();
        });
    });

    test('no seat for the number on the assignment to move to: stays with a notice', async () => {
        mockApi.switchClassroom.mockRejectedValue(Object.assign(new Error('bad'), { status: 400 }));
        renderModal();
        await act(async () => {
            await mockProps.onSelectClassAssignment(target);
        });
        expect(mockProps.classAssignmentsNotice).toMatch(/03/);
    });

    describe('a move from the class stream that did not happen opens the list, which shows it (#3810)', () => {
        test.each([
            [
                'a taken seat',
                { status: 409, body: { seatNumber: 3 } },
                (p) => expect(p.switchKickPending).toMatchObject({ requestId: 'r1', seatNumber: 3 }),
            ],
            ['no seat for the number', { status: 400 }, (p) => expect(p.classAssignmentsNotice).toMatch(/03/)],
            ['an error', { status: 500 }, (p) => expect(p.error).toBeTruthy()],
        ])('%s', async (_name, fields, check) => {
            mockApi.switchClassroom.mockRejectedValue(Object.assign(new Error('no'), fields));
            mockApi.createSwitchKickRequest.mockResolvedValue({ requestId: 'r1' });
            renderModal();
            await act(async () => {});
            expect(mockProps.phase).toBe('student-status');
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
            expect(mockProps.phase).toBe('student-class-assignments');
            check(mockProps);
            act(() => mockProps.onBackFromClassAssignments());
            expect(mockProps.phase).toBe('student-status');
        });
    });

    // 課題のページがある課題（標準課題）へ参加した・移った直後の課題パネル（#3846）
    describe('the assignment panel right after a move (#3846)', () => {
        const moved = {
            classroomId: 'a2',
            className: '6年1組',
            assignmentName: 'めいろ',
            seatNumber: 3,
            memberId: 'seat-03',
            sessionToken: 'tok2',
        };
        // the mock store keeps the session of a1: move on to another assignment than a1
        const another = { classroomId: 'a3', name: 'つぎ', topic: null, sortDate: '2026-11-03', status: 'todo' };
        const toPanel = async () => {
            mockHandleJoined.mockResolvedValue('student-assignment');
            mockApi.switchClassroom.mockResolvedValueOnce(moved);
            renderModal();
            await act(async () => {});
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
            expect(mockProps.phase).toBe('student-assignment');
        };

        test('「課題の一覧」 opens the list, and 「もどる」 goes back to the panel', async () => {
            await toPanel();
            await act(async () => {
                await mockProps.onOpenClassAssignments();
            });
            expect(mockProps.phase).toBe('student-class-assignments');
            act(() => mockProps.onBackFromClassAssignments());
            expect(mockProps.phase).toBe('student-assignment');
        });

        test('a move from the panel’s stream that did not happen opens the list, which goes back to the panel', async () => {
            await toPanel();
            mockApi.switchClassroom.mockRejectedValueOnce(Object.assign(new Error('bad'), { status: 400 }));
            await act(async () => {
                await mockProps.onSelectClassAssignment(another);
            });
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.classAssignmentsNotice).toMatch(/03/);
            act(() => mockProps.onBackFromClassAssignments());
            expect(mockProps.phase).toBe('student-assignment');
        });

        test('asking before moving from the panel goes back to the panel', async () => {
            mockHandleJoined.mockResolvedValue('student-assignment');
            mockApi.switchClassroom.mockResolvedValueOnce(moved);
            renderModal({ projectChanged: true });
            await act(async () => {});
            act(() => mockProps.onSelectClassAssignment(target));
            await act(async () => {
                await mockProps.onSwitchWithoutSubmit();
            });
            expect(mockProps.phase).toBe('student-assignment');
            // the work has unsent changes: today's ［はじめる］ asks first, in the list
            act(() => mockProps.onSelectClassAssignment(another));
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.switchConfirm).toBeTruthy();
            act(() => mockProps.onBackFromClassAssignments());
            expect(mockProps.phase).toBe('student-assignment');
        });
    });

    describe('「前回のつづき」 stays after moving to an assignment worked on before (#3810)', () => {
        const moved = { classroomId: 'a2', className: '6年1組', assignmentName: 'めいろ', seatNumber: 3 };

        test('the move keeps whether the assignment moved to was worked on before', async () => {
            mockApi.switchClassroom.mockResolvedValue({ ...moved, memberId: 'seat-03', sessionToken: 'tok2' });
            const store = renderModal();
            await act(async () => {});
            await act(async () => {
                await mockProps.onSelectClassAssignment({ ...target, status: 'inProgress' });
            });
            const action = store.getActions().find((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
            expect(action.startedBefore).toBe(true);
        });

        test('a move to an assignment not worked on yet is new', async () => {
            mockApi.switchClassroom.mockResolvedValue({ ...moved, memberId: 'seat-03', sessionToken: 'tok2' });
            const store = renderModal();
            await act(async () => {});
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
            const action = store.getActions().find((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
            expect(action.startedBefore).toBe(false);
        });

        test('a move the server answers as worked on before keeps it, whatever the list said (#3838)', async () => {
            mockApi.switchClassroom.mockResolvedValue({
                ...moved,
                memberId: 'seat-03',
                sessionToken: 'tok2',
                startedBefore: true,
            });
            const store = renderModal();
            await act(async () => {});
            await act(async () => {
                await mockProps.onSelectClassAssignment(target);
            });
            const action = store.getActions().find((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
            expect(action.startedBefore).toBe(true);
        });

        test.each([
            [true, 'continue'],
            [false, 'new'],
        ])('joined today, startedBefore %s: today is %s', async (startedBefore, kind) => {
            mockApi.listClassAssignments.mockResolvedValue({
                ...list,
                assignments: [list.assignments[0], { ...list.assignments[1], status: 'inProgress' }],
            });
            renderModal({
                classroom: {
                    ...session,
                    classroomId: 'a2',
                    assignmentName: 'めいろ',
                    joinedAt: new Date().toISOString(),
                    startedBefore,
                },
            });
            await act(async () => {});
            expect(mockProps.classStream.today).toMatchObject({ isCurrent: true, kind });
        });
    });

    describe('the answer seen while the modal was closed (#3580)', () => {
        const saveAnswered = (answer) =>
            savePendingKickRequest({
                requestId: 'r1',
                toClassroomId: 'a2',
                toName: 'めいろ',
                seatNumber: 3,
                answer,
            });
        const settle = async () => {
            await act(async () => {
                await Promise.resolve();
                await Promise.resolve();
                await Promise.resolve();
            });
        };

        test('approved: moves to the assignment right away', async () => {
            mockApi.switchClassroom.mockResolvedValue(moved);
            saveAnswered('approved');
            renderModal();
            await settle();
            expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a2');
            expect(mockApi.getSwitchKickRequest).not.toHaveBeenCalled();
            expect(loadPendingKickRequest()).toBeNull();
            expect(mockProps.phase).toBe('student-joined');
            expect(mockHandleJoined).toHaveBeenCalledWith('tok2', 'a2', false, { overwriteConfirmed: false });
        });

        test('approved: waits for the status check of the welcome back screen before moving', async () => {
            let answerVerify;
            mockApi.verifySession.mockImplementation(
                () =>
                    new Promise((resolve) => {
                        answerVerify = resolve;
                    }),
            );
            mockApi.switchClassroom.mockResolvedValue(moved);
            saveAnswered('approved');
            renderModal();
            await settle();
            expect(mockApi.verifySession).toHaveBeenCalledWith('tok1');
            expect(mockApi.switchClassroom).not.toHaveBeenCalled();
            await act(async () => {
                answerVerify({ valid: true, todayAssignmentId: null });
            });
            await settle();
            expect(mockApi.switchClassroom).toHaveBeenCalledWith('tok1', 'a1', 'a2');
            expect(mockProps.phase).toBe('student-joined');
        });

        test('approved with changed work: asks the same as before moving, without closing the work', async () => {
            saveAnswered('approved');
            renderModal({ projectChanged: true });
            await settle();
            expect(mockApi.switchClassroom).not.toHaveBeenCalled();
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.switchConfirm).toEqual({
                to: { classroomId: 'a2', name: 'めいろ' },
                fromName: 'はじめに',
                fromSubmitted: false,
                fromExpired: false,
            });
            expect(loadPendingKickRequest()).toBeNull();
        });

        test('rejected: opens the list with the 1-line notice and stays', async () => {
            saveAnswered('rejected');
            renderModal();
            await settle();
            expect(mockApi.switchClassroom).not.toHaveBeenCalled();
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.classAssignmentsNotice).toMatch(/03/);
            expect(mockProps.classAssignments).toEqual(list);
            expect(mockProps.switchKickPending).toBeNull();
            expect(loadPendingKickRequest()).toBeNull();
        });
    });
});
