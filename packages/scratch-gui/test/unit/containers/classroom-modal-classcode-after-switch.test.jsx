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
const mockSwitchClassroom = jest.fn();
const mockCreateSwitchKickRequest = jest.fn(() => Promise.resolve({ requestId: 'r1' }));
const mockListClassAssignments = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        lookupClassroom: (...args) => mockLookupClassroom(...args),
        joinClassroom: (...args) => mockJoinClassroom(...args),
        verifySession: (...args) => mockVerifySession(...args),
        leaveClassroom: (...args) => mockLeaveClassroom(...args),
        switchClassroom: (...args) => mockSwitchClassroom(...args),
        createSwitchKickRequest: (...args) => mockCreateSwitchKickRequest(...args),
        listClassAssignments: (...args) => mockListClassAssignments(...args),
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
    groupId: 'g1',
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

const lookup = (classroomId, groupId = 'g1') => ({
    classroomId,
    groupId,
    className: '1年1組',
    assignmentName: { 'c-a': '課題A', 'c-b': '課題B' }[classroomId] || '課題C',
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
        mockSwitchClassroom.mockReset();
        mockListClassAssignments.mockReset();
        mockListClassAssignments.mockResolvedValue({ assignments: [] });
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

    test('ほかのクラスの課題の参加コードなら、いままでどおり席を空けて番号選びへ', async () => {
        mockClasscode = 'cccccc';
        mockLookupClassroom.mockResolvedValue(lookup('c-c', 'g2'));
        const write = jest.spyOn(Storage.prototype, 'setItem');
        const store = renderModal(MOVED_SESSION);
        await flush();

        // 共用のパソコンで、ほかのタブに前の生徒のふりかえりを残さない（EPIC #5514）
        expect(write.mock.calls.map(([key]) => key)).toContain('smalruby:classroom:left');
        write.mockRestore();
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

    // 照会が届かない・サーバーが答えられない失敗は、参加コードが無いという答えではない (#3936)。
    // 出ると、leave も届かずにサーバーに席が残り、入り直すと自分の番号が「使用中」になる。
    describe.each([
        ['通信が届かない', () => Object.assign(new Error('Failed to fetch'), { isNetworkError: true })],
        ['サーバーのエラー（500）', () => Object.assign(new Error('API error 500'), { status: 500 })],
        ['混みあって再試行を使い切った（429）', () => Object.assign(new Error('API error 429'), { status: 429 })],
    ])('lookup が %s で失敗したとき (#3936)', (_label, makeError) => {
        test.each([
            ['課題を移ったセッション', MOVED_SESSION],
            ['参加コードで入ったセッション', { ...MOVED_SESSION, joinCode: 'bbbbbb' }],
        ])('%s: 席を空けずセッションを残して、おかえりなさいにエラーを出す', async (_l, session) => {
            mockClasscode = 'xxxxxx';
            mockLookupClassroom.mockRejectedValue(makeError());
            const store = renderModal(session);
            await flush();
            await flush();

            expect(mockLeaveClassroom).not.toHaveBeenCalled();
            const types = store.getActions().map((a) => a.type);
            expect(types).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
            // URL の参加コードはセッションに入れない（いまの課題の参加コードではない）。
            expect(types).not.toContain('scratch-gui/classroom/SET_SESSION');
            expect(mockProps.phase).toBe('student-status');
            expect(mockProps.error).toBeTruthy();
            expect(mockProps.errorTitle).toBeTruthy();
            // URL の課題に入れず、いまの課題のままだと伝える (#4145)。
            expect(mockProps.error).toContain('You are still in the current assignment (課題B)');
        });
    });

    // 同じ課題の URL で戻ったのに、持っているセッションが確かめで 401（期限切れ・引き継がれた）と答えられたとき。
    // URL が行き先を示すので、黙って入り直しの照会をする。その照会も失敗したら、セッションが無いおかえりなさい
    // （「出席番号null」・#1797）に残さず、参加の画面でエラーを出す（#4147）。
    describe('同じ課題の URL・確かめが 401・入り直しの照会が失敗 (#4147)', () => {
        const dead = () => Object.assign(new Error('expired'), { status: 401 });

        describe.each([
            ['参加コードが無い（404）', () => Object.assign(new Error('nf'), { status: 404 })],
            ['通信が届かない', () => Object.assign(new Error('Failed to fetch'), { isNetworkError: true })],
        ])('照会が %s', (_label, makeError) => {
            test('参加コードで入ったセッション: セッションを消して、参加の画面にエラーを出す', async () => {
                mockClasscode = 'bbbbbb';
                mockVerifySession.mockRejectedValue(dead());
                mockLookupClassroom.mockRejectedValue(makeError());
                const store = renderModal({ ...MOVED_SESSION, joinCode: 'bbbbbb' });
                await flush();
                await flush();
                await flush();

                expect(mockVerifySession).toHaveBeenCalledWith('tok-b');
                // 入り直しの照会は URL の参加コードで 1 回だけ。
                expect(mockLookupClassroom).toHaveBeenCalledTimes(1);
                expect(mockLookupClassroom).toHaveBeenCalledWith('bbbbbb');
                // 使えないセッションに席は残っていないので、leave しない。
                expect(mockLeaveClassroom).not.toHaveBeenCalled();
                expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
                expect(mockProps.phase).toBe('student-join');
                expect(mockProps.error).toBeTruthy();
                // 入り直しの照会の失敗の見出し（セッション切れのアラートではない）。
                expect(mockProps.errorTitle).toBe('Could not join');
            });

            test('課題を移ったセッション: いまの課題と分かったあと、同じく参加の画面にエラーを出す', async () => {
                mockClasscode = 'bbbbbb';
                mockVerifySession.mockRejectedValue(dead());
                // 1 回目（いまの課題かを確かめる照会）は通り、2 回目（入り直しの照会）が失敗する。
                mockLookupClassroom.mockResolvedValueOnce(lookup('c-b')).mockRejectedValueOnce(makeError());
                const store = renderModal(MOVED_SESSION);
                await flush();
                await flush();
                await flush();

                expect(mockVerifySession).toHaveBeenCalledWith('tok-b');
                expect(mockLookupClassroom).toHaveBeenCalledTimes(2);
                expect(mockLookupClassroom).toHaveBeenNthCalledWith(2, 'bbbbbb');
                expect(mockLeaveClassroom).not.toHaveBeenCalled();
                expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
                expect(mockProps.phase).toBe('student-join');
                expect(mockProps.error).toBeTruthy();
                expect(mockProps.errorTitle).toBe('Could not join');
            });
        });
    });

    test('lookup の失敗で、いまの課題の名前が分からないときも、いまの課題のままだと伝える (#4145)', async () => {
        mockClasscode = 'xxxxxx';
        mockLookupClassroom.mockRejectedValue(Object.assign(new Error('API error 500'), { status: 500 }));
        renderModal({ ...MOVED_SESSION, assignmentName: null });
        await flush();
        await flush();

        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.error).toContain('You are still in the current assignment.');
        expect(mockProps.error).not.toContain('()');
    });

    // ゲートウェイなどが訳の無い英語の文で 5xx を返したとき (#4197)。その文をくっつけず、
    // いまの課題のままの文を先に、サーバーの問題の一般の文を後に出す。
    test('lookup の 5xx が訳の無い文のとき、その文を出さず、いまの課題のままの文を先に出す (#4197)', async () => {
        mockClasscode = 'xxxxxx';
        mockLookupClassroom.mockRejectedValue(
            Object.assign(new Error('Service temporarily unavailable, upstream timeout'), { status: 503 }),
        );
        renderModal(MOVED_SESSION);
        await flush();
        await flush();

        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.errorTitle).toBe('Could not join');
        expect(mockProps.error).not.toContain('Service temporarily unavailable');
        expect(mockProps.error).toBe(
            'You are still in the current assignment (課題B). The assignment of the link could not be opened. ' +
                'Something went wrong on the server. Please wait a moment and try again.',
        );
        // 参加コードを文に入れない。
        expect(mockProps.error).not.toContain('xxxxxx');
    });

    // 同じクラスのほかの課題（移る前の課題 A など）の URL は、一覧から移るのと同じ switch で移る (#3607)。
    // leave して番号選びにすると、A に残っている自分の行で席が「使用中」になり、自分の席への退室依頼になってしまう。
    describe('同じクラスのほかの課題の参加コード (#3607)', () => {
        const moved = {
            classroomId: 'c-a',
            className: '1年1組',
            assignmentName: '課題A',
            seatNumber: 4,
            memberId: 'seat-04',
            classSeatId: 'cs-1',
            sessionToken: 'tok-a',
            hasAssignment: false,
        };

        test('席を空けずに switch で同じ席のまま移る', async () => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            mockSwitchClassroom.mockResolvedValue(moved);
            const store = renderModal(MOVED_SESSION);
            await flush();
            await flush();

            expect(mockSwitchClassroom).toHaveBeenCalledWith('tok-b', 'c-b', 'c-a');
            expect(mockLeaveClassroom).not.toHaveBeenCalled();
            const types = store.getActions().map((a) => a.type);
            expect(types).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
            const set = store.getActions().find((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
            expect(set).toEqual(
                expect.objectContaining({ classroomId: 'c-a', groupId: 'g1', seatNumber: 4, sessionToken: 'tok-a' }),
            );
            expect(mockProps.phase).toBe('student-joined');
            expect(mockVerifySession).not.toHaveBeenCalledWith('tok-b');
        });

        // 参加コードの URL で移ったときは、参加コードで参加したときと同じく前回の課題のコメントを出す。
        // 次の週の授業で先生が映す URL を開いた生徒は、前の週のセッションを持ったまま switch で移るため (#3847)。
        test('参加コードの URL で移ったときは、前回の課題のコメントを出す', async () => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            const previousComment = { assignmentName: '課題B', teacherComment: 'よくできました' };
            mockSwitchClassroom.mockResolvedValue({ ...moved, previousComment });
            renderModal(MOVED_SESSION);
            await flush();
            await flush();

            expect(mockSwitchClassroom).toHaveBeenCalledWith('tok-b', 'c-b', 'c-a');
            expect(mockProps.joinedInfo).toMatchObject({ assignmentName: '課題A', previousComment });
        });

        test('参加コードで入ったセッションでも、同じクラスのほかの課題なら switch で移る', async () => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            mockSwitchClassroom.mockResolvedValue(moved);
            renderModal({ ...MOVED_SESSION, joinCode: 'bbbbbb' });
            await flush();
            await flush();

            expect(mockSwitchClassroom).toHaveBeenCalledWith('tok-b', 'c-b', 'c-a');
            expect(mockLeaveClassroom).not.toHaveBeenCalled();
            expect(mockProps.phase).toBe('student-joined');
        });

        test('保存していない作品があれば、一覧から移るときと同じ確認を課題の一覧に出す', async () => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            renderModal(MOVED_SESSION, { projectChanged: true });
            await flush();
            await flush();

            expect(mockSwitchClassroom).not.toHaveBeenCalled();
            expect(mockLeaveClassroom).not.toHaveBeenCalled();
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.switchConfirm).toEqual(
                expect.objectContaining({ to: { classroomId: 'c-a', name: '課題A' }, fromName: '課題B' }),
            );
            expect(mockListClassAssignments).toHaveBeenCalledWith('tok-b', 'c-b');
        });

        test('移る先の席が使われている（409）なら、先生に自動で知らせて一覧に出す', async () => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            mockSwitchClassroom.mockRejectedValue(
                Object.assign(new Error('taken'), { status: 409, body: { seatNumber: 4 } }),
            );
            const store = renderModal(MOVED_SESSION);
            await flush();
            await flush();

            expect(mockLeaveClassroom).not.toHaveBeenCalled();
            expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockCreateSwitchKickRequest).toHaveBeenCalledWith(expect.any(String), 'c-b', 'c-a', null);
            expect(mockProps.switchKickPending).toEqual(
                expect.objectContaining({ seatNumber: 4, toClassroomId: 'c-a', toName: '課題A' }),
            );
        });

        test('移る先に席が無い（400）なら、いまの課題に残って一覧にお知らせを出す', async () => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            mockSwitchClassroom.mockRejectedValue(Object.assign(new Error('no seat'), { status: 400 }));
            const store = renderModal(MOVED_SESSION);
            await flush();
            await flush();

            expect(mockLeaveClassroom).not.toHaveBeenCalled();
            expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
            expect(mockProps.phase).toBe('student-class-assignments');
            expect(mockProps.classAssignmentsNotice).toBeTruthy();
        });

        test('一覧を読み終えてから移る（移っているあいだに読み込み中が外れない）', async () => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            mockSwitchClassroom.mockResolvedValue(moved);
            let answerList;
            mockListClassAssignments.mockReturnValue(
                new Promise((resolve) => {
                    answerList = resolve;
                }),
            );
            renderModal(MOVED_SESSION);
            await flush();
            await flush();

            expect(mockListClassAssignments).toHaveBeenCalledWith('tok-b', 'c-b');
            expect(mockSwitchClassroom).not.toHaveBeenCalled();

            answerList({ assignments: [] });
            await flush();
            await flush();
            expect(mockSwitchClassroom).toHaveBeenCalledWith('tok-b', 'c-b', 'c-a');
            expect(mockProps.phase).toBe('student-joined');
        });

        test.each([
            ['退室させられた（410）', 410],
            ['期限が切れた（401）', 401],
        ])('持っているセッションが使えない（%s）なら、URL の課題の番号選びへ', async (_label, status) => {
            mockClasscode = 'aaaaaa';
            mockLookupClassroom.mockResolvedValue(lookup('c-a'));
            mockListClassAssignments.mockRejectedValue(Object.assign(new Error('dead'), { status }));
            mockSwitchClassroom.mockRejectedValue(Object.assign(new Error('dead'), { status }));
            const store = renderModal(MOVED_SESSION);
            await flush();
            await flush();
            await flush();

            expect(mockSwitchClassroom).toHaveBeenCalledWith('tok-b', 'c-b', 'c-a');
            expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
            expect(mockProps.phase).toBe('student-seat');
            expect(mockProps.error).toBeFalsy();
            // lookup は 1 回だけ（確かめたときの答えを番号選びに使う）。
            expect(mockLookupClassroom).toHaveBeenCalledTimes(1);
        });
    });
});

// 照会（lookup）はセッションを使わないので、照会の 401・410 はセッションについて何も言わない (#4631)。
// サーバーは照会でこれを返さないが、返ったときに「セッションが無効」や英語の文を出さず、
// 「出席番号がちがう」の取り直しの照会 (#4367) と同じく、サーバーの問題の一般の文を出す。
describe('ClassroomModal: 参加の道の照会が 401・410 のとき (#4631)', () => {
    const SERVER_PROBLEM = 'Something went wrong on the server. Please wait a moment and try again.';
    const deadAnswers = [
        ['401', () => Object.assign(new Error('Invalid or expired session'), { status: 401 })],
        ['410', () => Object.assign(new Error('You were removed from this classroom'), { status: 410 })],
    ];

    beforeEach(() => {
        mockProps = null;
        mockClasscode = null;
        mockLookupClassroom.mockReset();
        mockJoinClassroom.mockReset();
        mockVerifySession.mockReset();
        mockLeaveClassroom.mockReset();
        mockSwitchClassroom.mockReset();
        mockListClassAssignments.mockReset();
        mockListClassAssignments.mockResolvedValue({ assignments: [] });
        mockVerifySession.mockResolvedValue({ valid: true, hasAssignment: false, submission: null });
        mockLeaveClassroom.mockResolvedValue({});
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    const expectNoSessionWords = (store) => {
        expect(mockProps.error).not.toMatch(/session/i);
        expect(mockProps.error).not.toContain('You were removed');
        // セッション切れの知らせ（アラート）も出さない。
        expect(store.getActions().filter((a) => a.type === 'scratch-gui/alerts/SHOW_ALERT')).toEqual([]);
    };

    test.each(deadAnswers)(
        '参加コードの入力: 照会が %s なら、参加できなかったとサーバーの問題の文を出す',
        async (_l, makeError) => {
            mockLookupClassroom.mockRejectedValue(makeError());
            const store = renderModal({});
            await flush();
            await act(async () => {
                await mockProps.onJoinWithCode('abc123');
            });

            expect(mockProps.errorTitle).toBe('Could not join');
            expect(mockProps.error).toBe(SERVER_PROBLEM);
            expectNoSessionWords(store);
        },
    );

    test.each(deadAnswers)('?classcode=（セッションなし）: 照会が %s なら、同じ文を出す', async (_l, makeError) => {
        mockClasscode = 'xxxxxx';
        mockLookupClassroom.mockRejectedValue(makeError());
        const store = renderModal({});
        await flush();
        await flush();

        expect(mockProps.errorTitle).toBe('Could not join');
        expect(mockProps.error).toBe(SERVER_PROBLEM);
        expectNoSessionWords(store);
    });

    describe.each(deadAnswers)('?classcode=（セッションあり）: 照会が %s', (_l, makeError) => {
        test.each([
            ['課題を移ったセッション', MOVED_SESSION],
            ['参加コードで入ったセッション', { ...MOVED_SESSION, joinCode: 'bbbbbb' }],
        ])('%s: 5xx と同じく席を空けずセッションを残し、いまの課題のままの文を出す', async (_s, session) => {
            mockClasscode = 'xxxxxx';
            mockLookupClassroom.mockRejectedValue(makeError());
            const store = renderModal(session);
            await flush();
            await flush();

            expect(mockLeaveClassroom).not.toHaveBeenCalled();
            const types = store.getActions().map((a) => a.type);
            expect(types).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
            expect(types).not.toContain('scratch-gui/classroom/SET_SESSION');
            expect(mockProps.phase).toBe('student-status');
            expect(mockProps.errorTitle).toBe('Could not join');
            expect(mockProps.error).toBe(
                `You are still in the current assignment (課題B). The assignment of the link could not be opened. ${SERVER_PROBLEM}`,
            );
            expectNoSessionWords(store);
        });
    });
});
