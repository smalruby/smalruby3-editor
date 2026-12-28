/* eslint-env jest */
/**
 * お知らせセンター hook (EPIC #1111) — 1 日 1 回取得（コスト削減）、
 * localStorage キャッシュ、開封で既読化、リセット。
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import useTeacherNotifications, {
    loadDailyNotifications,
} from '../../../src/containers/use-teacher-notifications.js';
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';

const mockListNotifications = jest.fn();
const mockMarkNotificationsRead = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        listNotifications: (...args) => mockListNotifications(...args),
        markNotificationsRead: (...args) => mockMarkNotificationsRead(...args),
    },
}));

const TEACHER_EMAIL = 'teacher@example.com';
const TEACHER_ID = 'sub-1';
const TOKEN = `h.${btoa(JSON.stringify({ sub: TEACHER_ID, email: TEACHER_EMAIL }))}.s`;
// dev-bypass のトークンは JWT ではなく、だれのものか分からない。
const OPAQUE_TOKEN = 'tok';
const STORAGE_KEY = 'smalruby:classroomNotifications';
const todayStr = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const notice = (id, over = {}) => ({
    notificationId: id,
    type: 'admin_message',
    title: 'お知らせ',
    body: '本文',
    link: null,
    readAt: null,
    createdAt: '2026-07-26T00:00:00.000Z',
    ...over,
});

const handleTeacher401 = jest.fn();

describe('useTeacherNotifications (EPIC #1111 / 日次取得)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        mockListNotifications.mockReset().mockResolvedValue({ notifications: [], unreadCount: 0 });
        mockMarkNotificationsRead.mockReset().mockResolvedValue({ updated: 0 });
    });

    test('idToken が無ければ取得しない', () => {
        renderHook(() => useTeacherNotifications({ idToken: null, handleTeacher401 }));
        expect(mockListNotifications).not.toHaveBeenCalled();
    });

    test('その日はじめてのオープンで 1 回だけ取得しキャッシュする', async () => {
        mockListNotifications.mockResolvedValue({ notifications: [notice('n1')], unreadCount: 1 });
        const { result } = renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
        await waitFor(() => expect(result.current.unreadCount).toBe(1));
        expect(mockListNotifications).toHaveBeenCalledTimes(1);
        const cache = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
        expect(cache.date).toBe(todayStr());
        expect(cache.teacherId).toBe(TEACHER_ID);
        expect(cache.unreadCount).toBe(1);
        expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain(TEACHER_EMAIL);
    });

    test('同じ日の再オープンは API を叩かずキャッシュから復元する（コスト削減）', async () => {
        window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                date: todayStr(),
                teacherId: TEACHER_ID,
                notifications: [notice('n1')],
                unreadCount: 1,
            }),
        );
        const { result } = renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
        await waitFor(() => expect(result.current.unreadCount).toBe(1));
        expect(mockListNotifications).not.toHaveBeenCalled();
        expect(result.current.notifications).toHaveLength(1);
    });

    test('別日のキャッシュなら取り直す', async () => {
        window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
                date: '2000-01-01',
                teacherId: TEACHER_ID,
                notifications: [],
                unreadCount: 0,
            }),
        );
        mockListNotifications.mockResolvedValue({ notifications: [notice('n1')], unreadCount: 1 });
        renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
        await waitFor(() => expect(mockListNotifications).toHaveBeenCalledTimes(1));
    });

    test('だれのものか分からないトークンならキャッシュを使わず毎回取得する（共有PC取り違え防止）', async () => {
        window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ date: todayStr(), teacherId: null, notifications: [notice('x')], unreadCount: 9 }),
        );
        mockListNotifications.mockResolvedValue({ notifications: [notice('n1')], unreadCount: 1 });
        const { result } = renderHook(() => useTeacherNotifications({ idToken: OPAQUE_TOKEN, handleTeacher401 }));
        // API 呼び出しは state 反映より先に観測できるので、呼び出し回数ではなく
        // 反映後の state を待つ（呼び出しで待つと CI で state 反映前に進んで落ちる）。
        await waitFor(() => expect(result.current.unreadCount).toBe(1));
        expect(mockListNotifications).toHaveBeenCalledTimes(1);
        // キャッシュを書かない（ほかの、分からない先生と共有されないように）。前のものも残さない。
        expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    test('ポーリングしない（時間が経っても再取得されない）', async () => {
        jest.useFakeTimers();
        try {
            mockListNotifications.mockResolvedValue({ notifications: [], unreadCount: 0 });
            renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
            await waitFor(() => expect(mockListNotifications).toHaveBeenCalledTimes(1));
            await act(async () => {
                jest.advanceTimersByTime(10 * 60 * 1000);
            });
            expect(mockListNotifications).toHaveBeenCalledTimes(1);
        } finally {
            jest.useRealTimers();
        }
    });

    test('開くだけでは既読にしない（自動既読を廃止・レビュー指摘）', async () => {
        mockListNotifications.mockResolvedValue({ notifications: [notice('n1')], unreadCount: 1 });
        const { result } = renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
        await waitFor(() => expect(result.current.unreadCount).toBe(1));

        act(() => result.current.handleToggleNotifications());
        expect(result.current.isOpen).toBe(true);
        // バッジは残る。API も呼ばない。
        expect(result.current.unreadCount).toBe(1);
        expect(mockMarkNotificationsRead).not.toHaveBeenCalled();
    });

    test('handleMarkAllRead でバッジを消し既読を永続化。キャッシュとドットも既読に', async () => {
        mockListNotifications.mockResolvedValue({ notifications: [notice('n1')], unreadCount: 1 });
        const { result } = renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
        await waitFor(() => expect(result.current.unreadCount).toBe(1));

        act(() => result.current.handleMarkAllRead());
        expect(result.current.unreadCount).toBe(0);
        expect(result.current.notifications[0].readAt).toBeTruthy();
        expect(mockMarkNotificationsRead).toHaveBeenCalledWith(TOKEN);
        const cache = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
        expect(cache.unreadCount).toBe(0);
        expect(cache.notifications[0].readAt).toBeTruthy();

        // 既読 0 件で再度呼んでも API を再送しない。
        act(() => result.current.handleMarkAllRead());
        expect(mockMarkNotificationsRead).toHaveBeenCalledTimes(1);
    });

    test('取得時 401 はサイレント再認証へ', async () => {
        const err = new Error('expired');
        err.status = 401;
        mockListNotifications.mockRejectedValue(err);
        const on401 = jest.fn();
        renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401: on401 }));
        await waitFor(() => expect(on401).toHaveBeenCalled());
    });

    test('resetNotifications は in-memory を消すがキャッシュは残す', async () => {
        mockListNotifications.mockResolvedValue({ notifications: [notice('n1')], unreadCount: 1 });
        const { result } = renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
        await waitFor(() => expect(result.current.unreadCount).toBe(1));
        act(() => result.current.resetNotifications());
        expect(result.current.notifications).toEqual([]);
        expect(result.current.unreadCount).toBe(0);
        expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    });

    describe('端末に、前の先生のものを残さない（#5461）', () => {
        const ofToday = (over) =>
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ date: todayStr(), notifications: [notice('old')], unreadCount: 9, ...over }),
            );
        const pending = () => {
            let answer;
            mockListNotifications.mockReturnValueOnce(
                new Promise((resolve) => {
                    answer = resolve;
                }),
            );
            return (data) => answer(data);
        };

        test.each([
            ['メールアドレス入りの前の形', { teacher: TEACHER_EMAIL }],
            ['別の先生の', { teacherId: 'sub-2' }],
        ])('%s控えは、返事を待たずに消し、取り直す', async (_name, over) => {
            ofToday(over);
            const answer = pending();
            const loading = loadDailyNotifications(TOKEN);
            expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
            answer({ notifications: [notice('n1')], unreadCount: 1 });
            expect((await loading).unreadCount).toBe(1);
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).teacherId).toBe(TEACHER_ID);
        });

        test('ログアウトの前に頼んだ返事があとから届いても、控えを書かない', async () => {
            const answer = pending();
            const loading = loadDailyNotifications(TOKEN);
            clearTeacherSession();
            answer({ notifications: [notice('n1')], unreadCount: 1 });
            await loading;
            expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
        });

        test('［すべて既読にする］のあとにログアウトすると、控えは消え、返事が来ても戻らない', async () => {
            mockListNotifications.mockResolvedValue({ notifications: [notice('n1')], unreadCount: 1 });
            const { result } = renderHook(() => useTeacherNotifications({ idToken: TOKEN, handleTeacher401 }));
            await waitFor(() => expect(result.current.unreadCount).toBe(1));
            act(() => result.current.handleMarkAllRead());
            expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull();
            clearTeacherSession();
            await act(async () => {});
            expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
        });
    });
});
