/* eslint-env jest */
/**
 * 提出物の一括ダウンロードは、ログアウトで止まる（#5461・#5438）。共用の PC に、前の先生の生徒の作品を残さない。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherSubmissions from '../../../src/containers/use-teacher-submissions.js';
import classroomAPI from '../../../src/lib/classroom-api.js';
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';

const mockGenerate = jest.fn();
const mockFiles = [];
jest.mock('jszip', () => {
    const folder = (path) => ({
        file: (name) => mockFiles.push(`${path}${name}`),
        folder: (name) => folder(`${path}${name}/`),
        generateAsync: (...args) => mockGenerate(...args),
    });
    return { __esModule: true, default: jest.fn(() => folder('')) };
});
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: { listMembers: jest.fn(), listSubmissions: jest.fn(), getLessonProgress: jest.fn() },
}));

const token = (sub, iat = 1) => `h.${btoa(JSON.stringify({ sub, iat }))}.s`;
const A = token('teacher-a');
const B = token('teacher-b');
const B2 = token('teacher-b', 2);

const later = () => {
    const settle = {};
    const promise = new Promise((resolve, reject) => Object.assign(settle, { resolve, reject }));
    return { promise, ...settle };
};
const work = { ok: true, blob: async () => 'data' };
const member = (seat) => ({
    memberId: `seat-0${seat}`,
    displayName: `N${seat}`,
    hasSubmission: true,
    projectName: 'w',
    projectUrl: `https://example.com/${seat}.sb3`,
});
const classroom = { classroomId: 'c1', className: 'K', assignmentName: 'a1' };
const lesson = { ...classroom, hasLesson: true };
const group = { groupId: 'g1', name: 'K' };

// 種類ごとの、始め方。
const one = (r) => r.handleDownloadAll();
const all = (r) => r.handleDownloadClassAll(group, [classroom, { ...classroom, classroomId: 'c2' }]);

const renderDownloads = (over = {}) => {
    const props = {
        clearError: jest.fn(),
        dispatch: jest.fn(),
        handleTeacher401: jest.fn(async () => null),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        loadClassroomDetail: jest.fn(),
        members: [member(1), member(2)],
        selectedClassroom: classroom,
        setIsLoading: jest.fn(),
        showError: jest.fn(),
        vm: {},
        ...over,
    };
    const hook = renderHook((p) => useTeacherSubmissions(p), { initialProps: { ...props, idToken: B } });
    const logIn = (idToken) => act(async () => hook.rerender({ ...props, idToken }));
    return { ...hook, props, logIn };
};

// 終わり方。
const endings = [
    ['logged out', async ({ logIn }) => logIn(null)],
    ['followed by another teacher', async ({ logIn }) => (await logIn(null), logIn(A))],
    ['followed by the same teacher', async ({ logIn }) => (await logIn(null), logIn(B2))],
    ['thrown away by the logout of the menu bar', async ({ unmount }) => unmount()],
    ['logged out a moment ago, not drawn yet', async () => clearTeacherSession()],
];

describe('useTeacherSubmissions — downloading and logging out', () => {
    const fetchBefore = global.fetch;
    const createBefore = URL.createObjectURL;
    const revokeBefore = URL.revokeObjectURL;
    let click;

    beforeEach(() => {
        mockFiles.length = 0;
        mockGenerate.mockReset().mockResolvedValue('zip');
        global.fetch = jest.fn(async () => work);
        URL.createObjectURL = jest.fn(() => 'blob:zip');
        URL.revokeObjectURL = jest.fn();
        click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        classroomAPI.listMembers.mockReset().mockResolvedValue({
            members: [{ memberId: 'seat-01', seatNumber: 1, displayName: 'N1' }],
        });
        classroomAPI.listSubmissions.mockReset().mockResolvedValue({
            submissions: [{ memberId: 'seat-01', projectName: 'w', projectUrl: 'https://example.com/1.sb3' }],
        });
        classroomAPI.getLessonProgress.mockReset().mockResolvedValue({});
    });
    afterEach(() => {
        global.fetch = fetchBefore;
        URL.createObjectURL = createBefore;
        URL.revokeObjectURL = revokeBefore;
        click.mockRestore();
    });

    test('one assignment: 「/」 in a name does not make another folder (#5722)', async () => {
        const { result } = renderDownloads({
            members: [{ ...member(1), displayName: 'A/B', projectName: '父/母のためのチャット' }],
        });
        await act(async () => one(result.current));
        expect(mockFiles).toEqual(['01_A_B/父_母のためのチャット.sb3']);
    });

    describe.each(endings)('%s', (_ending, end) => {
        test.each([
            ['one assignment', one],
            ['the whole class', all],
        ])('%s: stops while reading the works, and saves nothing', async (_kind, start) => {
            const slow = later();
            global.fetch.mockReturnValueOnce(slow.promise);
            const hook = renderDownloads();
            await act(async () => {
                start(hook.result.current);
            });
            expect(global.fetch).toHaveBeenCalledTimes(1);
            const listed = classroomAPI.listMembers.mock.calls.length;
            await end(hook);
            await act(async () => slow.resolve(work));
            expect(global.fetch).toHaveBeenCalledTimes(1);
            expect(classroomAPI.listMembers).toHaveBeenCalledTimes(listed);
            expect(mockFiles).toEqual([]);
            expect(mockGenerate).not.toHaveBeenCalled();
            expect(click).not.toHaveBeenCalled();
        });

        test.each([
            ['one assignment', one],
            ['the whole class', all],
        ])('%s: a ZIP made just before is not saved', async (_kind, start) => {
            const slow = later();
            mockGenerate.mockReturnValueOnce(slow.promise);
            const hook = renderDownloads();
            await act(async () => {
                start(hook.result.current);
            });
            expect(mockGenerate).toHaveBeenCalledTimes(1);
            await end(hook);
            await act(async () => slow.resolve('zip'));
            expect(URL.createObjectURL).not.toHaveBeenCalled();
            expect(click).not.toHaveBeenCalled();
        });

        test.each([
            ['answer', (d) => d.resolve({ members: [{ memberId: 'seat-01', seatNumber: 1 }] })],
            ['failure', (d) => d.reject(new Error('x'))],
            ['401', (d) => d.reject(Object.assign(new Error('x'), { status: 401 }))],
        ])('the whole class: stops at the %s of the list', async (_name, settle) => {
            const slow = later();
            classroomAPI.listMembers.mockReturnValueOnce(slow.promise);
            const hook = renderDownloads();
            await act(async () => {
                all(hook.result.current);
            });
            await end(hook);
            await act(async () => settle(slow));
            expect(classroomAPI.listMembers).toHaveBeenCalledTimes(1);
            expect(classroomAPI.getLessonProgress).not.toHaveBeenCalled();
            expect(global.fetch).not.toHaveBeenCalled();
            expect(hook.props.handleTeacher401).not.toHaveBeenCalled();
            expect(click).not.toHaveBeenCalled();
        });

        test('a lesson with no works (only the CSV): stops at the progress', async () => {
            const slow = later();
            classroomAPI.getLessonProgress.mockReturnValueOnce(slow.promise);
            const hook = renderDownloads({ selectedClassroom: lesson, members: [] });
            await act(async () => {
                one(hook.result.current);
            });
            expect(classroomAPI.getLessonProgress).toHaveBeenCalledTimes(1);
            await end(hook);
            await act(async () => slow.resolve({}));
            expect(mockGenerate).not.toHaveBeenCalled();
            expect(click).not.toHaveBeenCalled();
        });
    });

    test.each([
        ['one assignment', one],
        ['the whole class', all],
    ])('%s: the next teacher sees no progress nor error, and can start at once', async (_kind, start) => {
        const ofB = later();
        mockGenerate.mockReturnValueOnce(ofB.promise);
        const { result, props, logIn } = renderDownloads();
        await act(async () => {
            start(result.current);
        });
        expect(result.current.downloadProgress).toEqual(expect.objectContaining({ total: 2 }));
        await logIn(null);
        expect(result.current.downloadProgress).toBeNull();
        await logIn(A);
        expect(result.current.downloadProgress).toBeNull();

        const ofA = later();
        mockGenerate.mockReturnValueOnce(ofA.promise);
        await act(async () => {
            start(result.current);
        });
        // The end of the download of B does not clear the progress of A.
        await act(async () => ofB.reject(new Error('x')));
        expect(props.showError).not.toHaveBeenCalled();
        expect(result.current.downloadProgress).toEqual(expect.objectContaining({ total: 2 }));
        await act(async () => ofA.resolve('zip'));
        expect(click).toHaveBeenCalledTimes(1);
        expect(result.current.downloadProgress).toBeNull();
    });

    test.each([
        ['one assignment', one, ['01_N1/w.sb3', '02_N2/w.sb3']],
        ['the whole class', all, expect.arrayContaining(['提出状況.csv'])],
    ])('%s: goes on to the end when the login of the same teacher is renewed', async (_kind, start, files) => {
        const slow = later();
        global.fetch.mockReturnValueOnce(slow.promise);
        const { result, logIn } = renderDownloads();
        await act(async () => {
            start(result.current);
        });
        await logIn(B2);
        await act(async () => slow.resolve(work));
        expect(global.fetch).toHaveBeenCalledTimes(2);
        // What is still to be listed is asked for with the new token.
        expect(classroomAPI.listMembers.mock.calls).toEqual(
            start === all
                ? [
                      [B, 'c1'],
                      [B2, 'c2'],
                  ]
                : [],
        );
        expect(mockFiles).toEqual(files);
        expect(click).toHaveBeenCalledTimes(1);
        expect(result.current.downloadProgress).toBeNull();
    });
});
