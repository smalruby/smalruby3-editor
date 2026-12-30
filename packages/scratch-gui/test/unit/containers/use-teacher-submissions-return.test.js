/* eslint-env jest */
/**
 * 課題の詳細からの返却（EPIC #5514 S3・#5554）。
 *
 * - 「見ました」か「もう一度出してもらう」を選んで返す。
 * - 返す前に生徒が出し直していたら（409 `submissionReplaced`）、その提出を「新しい提出がある」として知らせる。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherSubmissions from '../../../src/containers/use-teacher-submissions.js';

const mockUpdateSubmission = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: { updateSubmission: (...args) => mockUpdateSubmission(...args) },
}));

const apiError = (status, body) => Object.assign(new Error(body.error), { status, body });
const replaced = () => apiError(409, { error: 'Submission not found', reason: 'submissionReplaced' });

const setup = () => {
    const deps = {
        idToken: 'id-token',
        selectedClassroom: { classroomId: 'c1' },
        members: [],
        handleTeacher401: jest.fn(),
        loadClassroomDetail: jest.fn(() => Promise.resolve(true)),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || m.id },
        setIsLoading: jest.fn(),
        vm: {},
        dispatch: jest.fn(),
    };
    return { hook: renderHook(() => useTeacherSubmissions(deps)), deps };
};

const giveBack = async (hook, ...args) => {
    let ok;
    await act(async () => {
        ok = await hook.result.current.handleReturnSubmission(...args);
    });
    return ok;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockUpdateSubmission.mockResolvedValue({});
});

describe('useTeacherSubmissions — 返却 (#5554)', () => {
    test('「もう一度」を選んで返すと、その印を送る', async () => {
        const { hook } = setup();
        expect(await giveBack(hook, 'sub-1', '直そう', true)).toBe(true);
        expect(mockUpdateSubmission).toHaveBeenCalledWith('id-token', 'c1', 'sub-1', {
            status: 'returned',
            teacherComment: '直そう',
            resubmitRequested: true,
        });
    });

    test('何も選ばずに返すと「見ました」（印は false）', async () => {
        const { hook } = setup();
        await giveBack(hook, 'sub-1', '');
        expect(mockUpdateSubmission.mock.calls[0][3]).toEqual({
            status: 'returned',
            teacherComment: '',
            resubmitRequested: false,
        });
    });

    test('出し直しと重なったら、返却できず、その提出を置きかわったものとして覚える（赤いエラーは出さない）', async () => {
        const { hook, deps } = setup();
        mockUpdateSubmission.mockRejectedValue(replaced());
        expect(hook.result.current.replacedSubmissionIds).toEqual([]);
        expect(await giveBack(hook, 'sub-1', 'よい', true)).toBe(false);
        expect(hook.result.current.replacedSubmissionIds).toEqual(['sub-1']);
        expect(deps.showError).not.toHaveBeenCalled();
        expect(deps.loadClassroomDetail).not.toHaveBeenCalled();
    });

    test('ほかの 409 と通信の失敗は、いままでどおりエラーを出す', async () => {
        const { hook, deps } = setup();
        for (const err of [apiError(409, { error: 'Submission not found' }), new Error('offline')]) {
            mockUpdateSubmission.mockRejectedValueOnce(err);
            expect(await giveBack(hook, 'sub-1', 'よい')).toBe(false);
        }
        expect(deps.showError).toHaveBeenCalledTimes(2);
        expect(hook.result.current.replacedSubmissionIds).toEqual([]);
    });

    test('「他の生徒に見せない」が出し直しと重なったときも、新しい提出があると分かる', async () => {
        const { hook, deps } = setup();
        mockUpdateSubmission.mockRejectedValue(replaced());
        await act(async () => {
            await hook.result.current.handleSetHiddenFromPeers('sub-1', true);
        });
        expect(hook.result.current.replacedSubmissionIds).toEqual(['sub-1']);
        expect(deps.showError).not.toHaveBeenCalled();
    });
});
