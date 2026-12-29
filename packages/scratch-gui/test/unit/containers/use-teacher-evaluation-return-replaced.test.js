/* eslint-env jest */
/**
 * 採点の画面のまとめて返却が、出し直した生徒で止まらない（#5535・#5554。EPIC #5514 R8・R15）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherEvaluation from '../../../src/containers/use-teacher-evaluation.js';

const mockListSubmissions = jest.fn();
const mockUpdateSubmission = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getGrading: jest.fn(() => Promise.resolve({ grading: null })),
        putGrading: jest.fn((token, id, updates) => Promise.resolve({ grading: updates })),
        listMembers: jest.fn(() => Promise.resolve({ members: [] })),
        getAssignment: jest.fn(() => Promise.resolve({})),
        listSubmissions: (...args) => mockListSubmissions(...args),
        updateSubmission: (...args) => mockUpdateSubmission(...args),
    },
}));

const submission = (seat, over = {}) => ({
    submissionId: `s${seat}`,
    memberId: `seat-0${seat}`,
    status: 'submitted',
    projectUrl: `https://example.invalid/${seat}.sb3`,
    ...over,
});
const replaced = () =>
    Object.assign(new Error('Submission not found'), { status: 409, body: { reason: 'submissionReplaced' } });

const setup = async () => {
    const deps = {
        idToken: 'id-token',
        classrooms: [{ classroomId: 'c1', groupId: 'g1', assignmentName: '迷路' }],
        handleTeacher401: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || m.id },
        setPhase: jest.fn(),
    };
    const hook = renderHook(() => useTeacherEvaluation(deps));
    await act(async () => hook.result.current.handleShowEvaluation({ groupId: 'g1', name: '技術' }));
    await act(async () => hook.result.current.handleOpenAssignment('c1'));
    await act(async () => hook.result.current.handleLoadSubmissions());
    act(() => [1, 2, 3].forEach((seat) => hook.result.current.handleSetComment(seat, 'c1', `コメント${seat}`)));
    return { hook, deps };
};
const returnAll = (hook) => act(async () => hook.result.current.handleReturnComments());
const sentTo = () => mockUpdateSubmission.mock.calls.map((call) => call[2]);

beforeEach(() => {
    jest.clearAllMocks();
    mockListSubmissions.mockResolvedValue({ submissions: [submission(1), submission(2), submission(3)] });
    mockUpdateSubmission.mockImplementation((token, id, submissionId) =>
        submissionId === 's2' ? Promise.reject(replaced()) : Promise.resolve({}),
    );
    global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
});

afterEach(() => jest.useRealTimers());

describe('useTeacherEvaluation — まとめて返却と出し直し', () => {
    test('出し直した席を飛ばして残りに返し、その席を知らせる。下書きは残る', async () => {
        const { hook, deps } = await setup();
        await returnAll(hook);
        expect(sentTo()).toEqual(['s1', 's2', 's3']);
        expect(mockUpdateSubmission.mock.calls.every((call) => call[3].resubmitRequested !== true)).toBe(true);
        expect(hook.result.current.evalResult).toEqual({ kind: 'return', count: 2, replacedSeats: [2] });
        expect(deps.showError).not.toHaveBeenCalled();
        expect(hook.result.current.getCell(3, 'c1').returned).toBe(true);
        expect(hook.result.current.getCell(2, 'c1').returned).toBe(false);
        expect(hook.result.current.comments['2:c1']).toBe('コメント2');
        expect(hook.result.current.hasUnsavedWork).toBe(true);
    });

    test('返せなかった席の知らせは、自動で消えない', async () => {
        const { hook } = await setup();
        jest.useFakeTimers();
        await returnAll(hook);
        act(() => jest.advanceTimersByTime(60000));
        expect(hook.result.current.evalResult.replacedSeats).toEqual([2]);
    });

    test('読み込み直すと、残っている下書きを新しい提出に返せる。前のコメントも読める', async () => {
        const { hook } = await setup();
        await returnAll(hook);
        mockListSubmissions.mockResolvedValue({
            submissions: [
                submission(1),
                submission(2, { submissionId: 's2b', previousTeacherComment: '前の' }),
                submission(3),
            ],
        });
        await act(async () => hook.result.current.handleLoadSubmissions());
        expect(hook.result.current.getCell(2, 'c1').previousTeacherComment).toBe('前の');
        mockUpdateSubmission.mockClear();
        await returnAll(hook);
        expect(mockUpdateSubmission.mock.calls.find((call) => call[2] === 's2b')[3].teacherComment).toBe('コメント2');
        expect(hook.result.current.evalResult).toEqual({ kind: 'return', count: 3 });
    });

    test('通信の失敗では、いままでどおり止まる。それまでに飛ばした席も知らせる', async () => {
        const { hook, deps } = await setup();
        mockUpdateSubmission.mockImplementation((token, id, submissionId) => {
            if (submissionId === 's1') return Promise.reject(replaced());
            return Promise.reject(new Error('offline'));
        });
        await returnAll(hook);
        expect(sentTo()).toEqual(['s1', 's2']);
        expect(deps.showError).toHaveBeenCalledTimes(1);
        expect(hook.result.current.evalResult).toEqual({
            kind: 'return',
            failed: true,
            done: 0,
            total: 3,
            replacedSeats: [1],
        });
    });

    test('ログインの期限切れでは、いままでどおり止まる', async () => {
        const { hook, deps } = await setup();
        mockUpdateSubmission.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }));
        await returnAll(hook);
        expect(sentTo()).toEqual(['s1']);
        expect(deps.handleTeacher401).toHaveBeenCalledTimes(1);
    });
});

// メンバーの詳細で「直して、もう一度出してもらう」と返した席の印を、まとめて返却で消さない（#5566）。
describe('useTeacherEvaluation — まとめて返却と「もう一度」の印', () => {
    const askedAgain = (seat, over) =>
        submission(seat, { status: 'returned', teacherComment: '直そう', resubmitRequested: true, ...over });
    const seen = (seat) => submission(seat, { status: 'returned', teacherComment: '見た', resubmitRequested: false });
    const sentMarks = () =>
        Object.fromEntries(mockUpdateSubmission.mock.calls.map((call) => [call[2], call[3].resubmitRequested]));

    beforeEach(() => mockUpdateSubmission.mockResolvedValue({}));

    test('「もう一度」で返してある席だけ、印を付けたまま返す', async () => {
        mockListSubmissions.mockResolvedValue({ submissions: [askedAgain(1), seen(2), submission(3)] });
        const { hook } = await setup();
        await returnAll(hook);
        expect(sentMarks()).toEqual({ s1: true, s2: undefined, s3: undefined });
        expect(mockUpdateSubmission.mock.calls[0][3].teacherComment).toBe('コメント1');
        expect(hook.result.current.evalResult).toEqual({ kind: 'return', count: 3 });
    });

    test('表を読み込んだあとに選び直していたら、いまの印に合わせる', async () => {
        mockListSubmissions.mockResolvedValue({ submissions: [askedAgain(1), seen(2), submission(3)] });
        const { hook } = await setup();
        mockListSubmissions.mockResolvedValue({ submissions: [seen(1), askedAgain(2), askedAgain(3)] });
        await returnAll(hook);
        expect(sentMarks()).toEqual({ s1: undefined, s2: true, s3: true });
    });

    test('出し直したあとの新しい提出は「見ました」で返す', async () => {
        mockListSubmissions.mockResolvedValue({ submissions: [askedAgain(1), submission(2), submission(3)] });
        const { hook } = await setup();
        mockListSubmissions.mockResolvedValue({
            submissions: [
                submission(1, { submissionId: 's1b', previousTeacherComment: '直そう', resubmitRequested: false }),
                submission(2),
                submission(3),
            ],
        });
        // 読み込み直す前は、前の提出に印を付けずに送り、409 で飛ばす。
        mockUpdateSubmission.mockImplementation((token, id, submissionId) =>
            submissionId === 's1' ? Promise.reject(replaced()) : Promise.resolve({}),
        );
        await returnAll(hook);
        expect(sentMarks()).toEqual({ s1: undefined, s2: undefined, s3: undefined });
        expect(hook.result.current.evalResult).toEqual({ kind: 'return', count: 2, replacedSeats: [1] });
        await act(async () => hook.result.current.handleLoadSubmissions());
        mockUpdateSubmission.mockClear();
        await returnAll(hook);
        expect(sentMarks()).toEqual({ s1b: undefined, s2: undefined, s3: undefined });
    });

    test('いまの印を読めなければ、1 件も返さずに止まって知らせる。下書きは残る', async () => {
        const { hook, deps } = await setup();
        mockListSubmissions.mockRejectedValue(new Error('offline'));
        await returnAll(hook);
        expect(mockUpdateSubmission).not.toHaveBeenCalled();
        expect(deps.showError).toHaveBeenCalledTimes(1);
        expect(hook.result.current.evalResult).toEqual({ kind: 'return', failed: true, done: 0, total: 3 });
        expect(hook.result.current.evalProgress).toBeNull();
        expect(hook.result.current.hasUnsavedWork).toBe(true);
    });

    test('いまの印を読んでいるあいだに離れたら、1 件も返さない', async () => {
        const { hook } = await setup();
        let resolveList;
        mockListSubmissions.mockImplementation(() => new Promise((resolve) => (resolveList = resolve)));
        let returning;
        await act(async () => {
            returning = hook.result.current.handleReturnComments();
        });
        act(() => hook.result.current.handleRequestLeave(jest.fn(), 'leave'));
        act(() => hook.result.current.handleConfirmLeave());
        await act(async () => {
            resolveList({ submissions: [askedAgain(1), submission(2), submission(3)] });
            await returning;
        });
        expect(mockUpdateSubmission).not.toHaveBeenCalled();
        expect(hook.result.current.evalResult).toBeNull();
    });

    test('いまの印を読むときにログインが切れていたら、返さずにログインへ戻す', async () => {
        const { hook, deps } = await setup();
        mockListSubmissions.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }));
        await returnAll(hook);
        expect(mockUpdateSubmission).not.toHaveBeenCalled();
        expect(deps.handleTeacher401).toHaveBeenCalledTimes(1);
    });
});
