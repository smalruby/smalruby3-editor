/* eslint-env jest */
// 今日の課題を決めて配信する 1 つの処理（EPIC #5480 の A2・A3・A14・A15・#5488）。
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import useTodayAssignment, { IN_PROGRESS_WAIT_MS } from '../../../src/containers/use-today-assignment.js';
import classroomAPI from '../../../src/lib/classroom-api.js';
import { TODAY_POST } from '../../../src/lib/classroom-today-post.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        makeTodayLesson: jest.fn(),
        postGoogleAssignment: jest.fn(),
        getClassroom: jest.fn(),
        listGroups: jest.fn(),
    },
}));

const TODAY = '2027-04-10T15:00:00.000Z';
const httpError = (status, reason) => Object.assign(new Error('x'), { status, body: reason ? { reason } : {} });
const networkError = () => Object.assign(new Error('Failed to fetch'), { isNetworkError: true });
const deferred = () => {
    const d = {};
    d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
    return d;
};
const flush = () => act(async () => {});

let server;
beforeEach(() => {
    jest.resetAllMocks();
    // サーバーの代わり: 今日の課題と、配信した課題を覚える。
    server = { today: null, posted: new Set() };
    classroomAPI.makeTodayLesson.mockImplementation(async (_token, id) => {
        server.today = id;
        return { classroomId: id, groupId: 'g1', todayAssignmentId: id, sortDate: TODAY, lessonDateUndecided: false };
    });
    classroomAPI.postGoogleAssignment.mockImplementation(async (_t, _a, id) => {
        const alreadyPosted = server.posted.has(id);
        server.posted.add(id);
        return { courseWorkId: `w-${id}`, alternateLink: `https://classroom.google.com/${id}`, alreadyPosted };
    });
    classroomAPI.getClassroom.mockImplementation(async (_t, id) => ({
        classroomId: id,
        googleClassroomCourseWorkId: server.posted.has(id) ? `w-${id}` : null,
        googleClassroomAlternateLink: server.posted.has(id) ? `https://classroom.google.com/${id}` : null,
    }));
    classroomAPI.listGroups.mockImplementation(async () => ({
        groups: [{ groupId: 'g1', googleClassroomCourseId: 'course', todayAssignmentId: server.today }],
    }));
});

const setup = ({ provider = 'google', group: groupOver = {}, classrooms: list, access = null } = {}) => {
    const fns = {
        askGoogleAccess: jest.fn(async () => 'google-token'),
        forgetGoogleAccess: jest.fn(),
        handleTeacher401: jest.fn(async () => null),
        loadClassrooms: jest.fn(async () => {}),
        showError: jest.fn(),
        clearError: jest.fn(),
        setIsLoading: jest.fn(),
    };
    const hook = renderHook(
        ({ idToken }) => {
            const [group, setGroup] = useState({
                groupId: 'g1',
                googleClassroomCourseId: 'course',
                googleClassroomLinkedByMe: true,
                todayAssignmentId: null,
                ...groupOver,
            });
            const [classrooms, setClassrooms] = useState(
                list || [
                    { classroomId: 'a', assignmentName: '第1時', joinCode: 'AAA111', lessonDateUndecided: true },
                    { classroomId: 'b', assignmentName: '第2時', joinCode: 'BBB222', lessonDateUndecided: true },
                ],
            );
            const today = useTodayAssignment({
                idToken,
                authProvider: provider,
                googleCourseAccess: access,
                group,
                patchGroup: (id, changes) =>
                    setGroup((prev) => (prev.groupId === id ? { ...prev, ...changes } : prev)),
                setClassrooms,
                setSelectedClassroom: () => {},
                intl: { formatMessage: (m) => m.defaultMessage },
                ...fns,
            });
            return { ...today, group, classrooms, setClassrooms };
        },
        { initialProps: { idToken: 'token' } },
    );
    const row = (id) => hook.result.current.classrooms.find((c) => c.classroomId === id);
    const status = (id) => (hook.result.current.posts[id] || {}).status;
    const make = (id) => act(async () => void (await hook.result.current.handleMakeToday(row(id))));
    const post = (id) => act(async () => void (await hook.result.current.handlePostToday(row(id))));
    const patchRow = (id, changes) =>
        hook.result.current.setClassrooms((prev) =>
            prev.map((c) => (c.classroomId === id ? { ...c, ...changes } : c)),
        );
    return { ...hook, ...fns, row, status, make, post, patchRow };
};

describe('決めて配信する', () => {
    test('1 回で、今日の課題・授業日・配信まで済み、Classroom のリンクが分かる', async () => {
        const t = setup();
        await t.make('a');
        await flush();
        expect(t.result.current.group.todayAssignmentId).toBe('a');
        expect(t.row('a')).toMatchObject({
            sortDate: TODAY,
            lessonDateUndecided: false,
            googleClassroomAlternateLink: 'https://classroom.google.com/a',
        });
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
        const [, access, id, title, link] = classroomAPI.postGoogleAssignment.mock.calls[0];
        expect([access, id, title]).toEqual(['google-token', 'a', '第1時']);
        expect(link).toMatch(/\?classcode=aaa111$/);
        expect(classroomAPI.makeTodayLesson.mock.invocationCallOrder[0]).toBeLessThan(
            classroomAPI.postGoogleAssignment.mock.invocationCallOrder[0],
        );
    });

    test('今日の課題の保存に失敗したら、配信もしない・授業日も変えない', async () => {
        classroomAPI.makeTodayLesson.mockRejectedValue(networkError());
        const t = setup();
        await t.make('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(t.result.current.group.todayAssignmentId).toBeNull();
        expect(t.row('a').lessonDateUndecided).toBe(true);
        expect(t.showError).toHaveBeenCalled();
        expect(t.status('a')).toBeUndefined();
    });

    test('同じ日に決め直すと、まちがえた課題の授業日が一覧でも元に戻る', async () => {
        const t = setup();
        await t.make('a');
        classroomAPI.makeTodayLesson.mockResolvedValueOnce({
            groupId: 'g1',
            todayAssignmentId: 'b',
            sortDate: TODAY,
            lessonDateUndecided: false,
            restored: { classroomId: 'a', sortDate: '2027-04-01T00:00:00Z', lessonDateUndecided: true },
        });
        await t.make('b');
        expect(t.row('a')).toMatchObject({ sortDate: '2027-04-01T00:00:00Z', lessonDateUndecided: true });
        expect(t.result.current.group.todayAssignmentId).toBe('b');
    });

    test('restored が無ければ（生徒が入ったあと）、前の課題の授業日はそのまま', async () => {
        const t = setup();
        await t.make('a');
        await t.make('b');
        expect(t.row('a')).toMatchObject({ sortDate: TODAY, lessonDateUndecided: false });
    });

    test('もう配信した課題は、もう一度決めても配信し直さない', async () => {
        const t = setup({
            classrooms: [{ classroomId: 'a', joinCode: 'AAA111', googleClassroomCourseWorkId: 'w-a' }],
        });
        await t.make('a');
        await flush();
        expect(t.result.current.group.todayAssignmentId).toBe('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(t.askGoogleAccess).not.toHaveBeenCalled();
    });

    test.each([
        ['つないでいないクラス', { group: { googleClassroomCourseId: null } }],
        ['Microsoft の先生', { provider: 'microsoft' }],
    ])('%s では、決めるだけで Google に何も頼まない', async (_name, options) => {
        const t = setup(options);
        await t.make('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.DECIDED);
        expect(t.askGoogleAccess).not.toHaveBeenCalled();
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
    });

    test('コースの先生と確かめられない共同の先生は、決められるが配信しない', async () => {
        const t = setup({ group: { googleClassroomLinkedByMe: false } });
        await t.make('a');
        await flush();
        expect(t.result.current.group.todayAssignmentId).toBe('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(t.status('a')).toBeUndefined();
    });

    test('続けて 2 回押しても、保存も配信も 1 回', async () => {
        const saving = deferred();
        classroomAPI.makeTodayLesson.mockReturnValueOnce(saving.promise);
        const t = setup();
        await act(async () => {
            t.result.current.handleMakeToday(t.row('a'));
            t.result.current.handleMakeToday(t.row('a'));
        });
        await act(async () =>
            saving.resolve({ todayAssignmentId: 'a', sortDate: TODAY, lessonDateUndecided: false }),
        );
        expect(classroomAPI.makeTodayLesson).toHaveBeenCalledTimes(1);
        expect(classroomAPI.postGoogleAssignment).toHaveBeenCalledTimes(1);
    });
});

describe('配信に失敗したとき', () => {
    test('許可が切れたら、文を出し、次に押すと許可を求め直して配信する', async () => {
        classroomAPI.postGoogleAssignment.mockRejectedValueOnce(httpError(401, 'googleTokenExpired'));
        const t = setup();
        await t.make('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.FAILED);
        expect(t.result.current.posts.a.message).toMatch(/expired/);
        expect(t.forgetGoogleAccess).toHaveBeenCalled();
        expect(t.handleTeacher401).not.toHaveBeenCalled();
        await t.post('a');
        await flush();
        expect(t.askGoogleAccess).toHaveBeenCalledTimes(2);
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
        // 今日の課題はもう決まっているので、授業日を変える口は呼ばない（翌週に配信しても授業日は変えない）。
        expect(classroomAPI.makeTodayLesson).toHaveBeenCalledTimes(1);
    });

    test('続けて失敗しても、失敗のまま', async () => {
        classroomAPI.postGoogleAssignment.mockRejectedValue(httpError(403, 'googlePermissionDenied'));
        const t = setup();
        await t.make('a');
        await flush();
        await t.post('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.FAILED);
        expect(t.row('a').googleClassroomAlternateLink).toBeUndefined();
    });

    test('ポップアップを閉じたときは、理由の文を出さない', async () => {
        const t = setup();
        t.askGoogleAccess.mockRejectedValueOnce(Object.assign(new Error('x'), { googleAuthError: 'popup_closed' }));
        await t.make('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.FAILED);
        expect(t.result.current.posts.a.message).toBe('');
        expect(t.result.current.group.todayAssignmentId).toBe('a');
    });

    test('スモウルビーのログインが切れていたら、入り直して続ける', async () => {
        classroomAPI.postGoogleAssignment.mockRejectedValueOnce(httpError(401));
        const t = setup();
        t.handleTeacher401.mockResolvedValue('new-token');
        await t.make('a');
        await flush();
        expect(classroomAPI.postGoogleAssignment.mock.calls[1][0]).toBe('new-token');
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
    });
});

describe('返事が届かないとき', () => {
    test('届いていたら、一覧で見つけて配信できたと出す（もう 1 回は送らない）', async () => {
        classroomAPI.postGoogleAssignment.mockImplementationOnce(async (_t, _a, id) => {
            server.posted.add(id);
            throw networkError();
        });
        const t = setup();
        await t.make('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
        expect(classroomAPI.postGoogleAssignment).toHaveBeenCalledTimes(1);
        expect(t.row('a').googleClassroomAlternateLink).toBe('https://classroom.google.com/a');
    });

    test('届いていなければ 1 回だけ送り直し、それでもだめなら「通信が切れた」と出す', async () => {
        classroomAPI.postGoogleAssignment.mockRejectedValue(networkError());
        const t = setup();
        await t.make('a');
        await flush();
        expect(classroomAPI.postGoogleAssignment).toHaveBeenCalledTimes(2);
        expect(t.status('a')).toBe(TODAY_POST.FAILED);
        expect(t.result.current.posts.a.message).toMatch(/connection/i);
    });

    test('調べることもできなければ、できたか分からないと出す。［確かめる］は同じ口をもう一度呼ぶ', async () => {
        classroomAPI.postGoogleAssignment.mockRejectedValueOnce(networkError());
        classroomAPI.getClassroom.mockRejectedValueOnce(networkError());
        const t = setup();
        await t.make('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.UNKNOWN);
        await t.post('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
    });

    test('サーバーにも分からないとき（googlePostUnknown）', async () => {
        classroomAPI.postGoogleAssignment.mockRejectedValueOnce(httpError(502, 'googlePostUnknown'));
        const t = setup();
        await t.make('a');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.UNKNOWN);
    });

    test('ほかの画面が配信の途中（googlePostInProgress）なら、終わるまで待って配信できたと出す', async () => {
        jest.useFakeTimers();
        try {
            classroomAPI.postGoogleAssignment
                .mockRejectedValueOnce(httpError(409, 'googlePostInProgress'))
                .mockRejectedValueOnce(httpError(409, 'googlePostInProgress'));
            server.posted.add('a');
            const t = setup();
            await t.make('a');
            expect(t.status('a')).toBe(TODAY_POST.POSTING);
            await act(async () => jest.advanceTimersByTimeAsync(IN_PROGRESS_WAIT_MS * 2 + 10));
            expect(t.status('a')).toBe(TODAY_POST.POSTED);
        } finally {
            jest.useRealTimers();
        }
    });

    test('いつまでも途中なら、分からないにする（待ちつづけない）', async () => {
        jest.useFakeTimers();
        try {
            classroomAPI.postGoogleAssignment.mockRejectedValue(httpError(409, 'googlePostInProgress'));
            const t = setup();
            await t.make('a');
            await act(async () => jest.advanceTimersByTimeAsync(IN_PROGRESS_WAIT_MS * 20));
            expect(t.status('a')).toBe(TODAY_POST.UNKNOWN);
        } finally {
            jest.useRealTimers();
        }
    });
});

describe('待つあいだに替わるとき', () => {
    test('前の課題の返事が、次の課題の失敗のあとに届いても、次の課題は失敗のまま', async () => {
        const slow = deferred();
        classroomAPI.postGoogleAssignment
            .mockReturnValueOnce(slow.promise)
            .mockRejectedValueOnce(httpError(403, 'googlePermissionDenied'));
        const t = setup();
        await t.make('a');
        await t.make('b');
        await flush();
        expect(t.status('a')).toBe(TODAY_POST.POSTING);
        expect(t.status('b')).toBe(TODAY_POST.FAILED);
        await act(async () => slow.resolve({ courseWorkId: 'w', alternateLink: 'https://classroom.google.com/a' }));
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
        expect(t.status('b')).toBe(TODAY_POST.FAILED);
        expect(t.result.current.group.todayAssignmentId).toBe('b');
    });

    test('許可の窓を開いているあいだに決め直したら、前の課題は配信しない', async () => {
        const consent = deferred();
        const t = setup();
        t.askGoogleAccess.mockReturnValueOnce(consent.promise);
        await t.make('a');
        await t.make('b');
        await act(async () => consent.resolve('google-token'));
        expect(classroomAPI.postGoogleAssignment.mock.calls.map((c) => c[2])).toEqual(['b']);
        expect(t.status('a')).toBeUndefined();
    });

    test('先生が替わったら、配信は最後まで行い、次の先生の画面には何も出さない', async () => {
        const slow = deferred();
        classroomAPI.postGoogleAssignment.mockReturnValueOnce(slow.promise);
        const t = setup();
        await t.make('a');
        t.rerender({ idToken: null });
        t.rerender({ idToken: 'next-teacher' });
        expect(t.status('a')).toBeUndefined();
        await act(async () => slow.reject(httpError(401, 'googleTokenExpired')));
        expect(t.status('a')).toBeUndefined();
        expect(t.showError).not.toHaveBeenCalled();
        expect(t.forgetGoogleAccess).not.toHaveBeenCalled();
        expect(t.handleTeacher401).not.toHaveBeenCalled();
    });
});

describe('古いタブ', () => {
    test('ほかのタブで今日の課題が替わっていたら、配信せずに新しい画面にする', async () => {
        const t = setup({ group: { todayAssignmentId: 'a' } });
        server.today = 'b';
        await t.post('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(classroomAPI.makeTodayLesson).not.toHaveBeenCalled();
        expect(t.result.current.group.todayAssignmentId).toBe('b');
        expect(t.loadClassrooms).toHaveBeenCalled();
        expect(t.status('a')).toBeUndefined();
        expect(t.status('b')).toBe(TODAY_POST.STALE);
    });

    test('ほかのタブで外されていたときも、配信しない', async () => {
        const t = setup({ group: { todayAssignmentId: 'a' } });
        await t.post('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(t.result.current.group.todayAssignmentId).toBeNull();
    });

    test('ほかのタブで外されても同じ課題が出たままのときは、配信しなかったことを伝える', async () => {
        const t = setup({ group: { todayAssignmentId: 'a' } });
        await t.post('a');
        expect(t.status('a')).toBe(TODAY_POST.STALE);
    });

    test('配信しなかった知らせは、もう配信した課題に決め直すと消える', async () => {
        const t = setup({ group: { todayAssignmentId: 'a' } });
        server.today = 'b';
        server.posted.add('b');
        await t.post('a');
        expect(t.status('b')).toBe(TODAY_POST.STALE);
        act(() => t.patchRow('b', { googleClassroomCourseWorkId: 'w-b' }));
        await t.make('b');
        expect(t.status('b')).toBeUndefined();
    });

    test('読み直しているあいだにこの画面で決め直したら、前の課題は配信せず、新しい課題は配信する', async () => {
        server.today = 'a';
        const t = setup({ group: { todayAssignmentId: 'a' } });
        const reading = deferred();
        classroomAPI.listGroups.mockReturnValueOnce(reading.promise);
        const consent = deferred();
        t.askGoogleAccess.mockResolvedValueOnce('google-token').mockReturnValueOnce(consent.promise);
        await act(async () => void t.result.current.handlePostToday(t.row('a')));
        await t.make('b');
        await act(async () => reading.resolve({ groups: [{ groupId: 'g1', todayAssignmentId: 'a' }] }));
        await act(async () => consent.resolve('google-token'));
        await flush();
        expect(classroomAPI.postGoogleAssignment.mock.calls.map((c) => c[2])).toEqual(['b']);
        expect(t.result.current.group.todayAssignmentId).toBe('b');
        expect(t.status('a')).toBeUndefined();
        expect(t.status('b')).toBe(TODAY_POST.POSTED);
    });

    test('ほかのタブでもうしまった・消した課題も、配信しない', async () => {
        server.today = 'a';
        classroomAPI.getClassroom.mockRejectedValue(httpError(404));
        const t = setup({ group: { todayAssignmentId: 'a' } });
        await t.post('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(t.loadClassrooms).toHaveBeenCalled();
    });

    test('ほかのタブでもう配信してあれば、送らずに配信できたと出す', async () => {
        server.today = 'a';
        server.posted.add('a');
        const t = setup({ group: { todayAssignmentId: 'a' } });
        await t.post('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
    });

    test('今日の課題を確かめられなければ、配信しない', async () => {
        classroomAPI.listGroups.mockRejectedValue(networkError());
        const t = setup({ group: { todayAssignmentId: 'a' } });
        await t.post('a');
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(t.status('a')).toBe(TODAY_POST.FAILED);
    });

    test('授業日から出ている課題を配信すると、決めたことになる', async () => {
        const t = setup();
        await t.post('a');
        await flush();
        expect(classroomAPI.makeTodayLesson).toHaveBeenCalledTimes(1);
        expect(t.result.current.group.todayAssignmentId).toBe('a');
        expect(t.status('a')).toBe(TODAY_POST.POSTED);
    });
});
