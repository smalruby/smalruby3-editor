/* eslint-env jest */
/**
 * お知らせの共有の置き場（#5981）: 先生メニューの「!」とベルが同じ取得を使う。1 分以内は前の結果。既読・閉じたの印は、
 * 保存できなければ端末に覚えて送り直す。控えは先生の ID が合うときだけ。
 */
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';
import {
    dismissNotification,
    flushNotificationMarks,
    getTeacherNotifications,
    markNotificationsAsRead,
    refreshTeacherNotifications,
    subscribeTeacherNotifications,
} from '../../../src/lib/teacher-notifications-store.js';

const mockList = jest.fn();
const mockMarkRead = jest.fn();
const mockMarkBroadcasts = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        listNotifications: (...args) => mockList(...args),
        markNotificationsRead: (...args) => mockMarkRead(...args),
        markBroadcasts: (...args) => mockMarkBroadcasts(...args),
    },
}));

const KEY = 'smalruby:classroomNotifications';
const tokenOf = (sub, more = {}) => `h.${btoa(JSON.stringify({ sub, email: 'teacher@example.com', ...more }))}.s`;
const TOKEN = tokenOf('sub-1');
const OTHER = tokenOf('sub-2');
const START = Date.parse('2027-01-10T00:00:00.000Z');

const personal = (id, over = {}) => ({
    notificationId: id,
    title: id,
    readAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...over,
});
const broadcast = (id, over = {}) => ({
    notificationId: id,
    category: 'important',
    title: id,
    startsAt: '2027-01-01T00:00:00.000Z',
    endsAt: '2027-02-01T00:00:00.000Z',
    readAt: null,
    dismissedAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...over,
});
const answer = (notifications, broadcasts) => ({ notifications, unreadCount: 99, broadcasts });
const ids = () => getTeacherNotifications().notifications.map((n) => n.notificationId);
const item = (id) => getTeacherNotifications().notifications.find((n) => n.notificationId === id);
const cache = () => JSON.parse(window.localStorage.getItem(KEY));
const failure = (status) => Object.assign(new Error('failed'), { status });
const later = () => {
    const settle = {};
    const promise = new Promise((resolve, reject) => Object.assign(settle, { resolve, reject }));
    return { promise, ...settle };
};
const settled = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(START);
    clearTeacherSession();
    window.localStorage.clear();
    mockList.mockReset().mockResolvedValue(answer([personal('p')], [broadcast('b')]));
    mockMarkRead.mockReset().mockResolvedValue({ updated: 1 });
    mockMarkBroadcasts.mockReset().mockResolvedValue({ updated: 1 });
});
afterEach(() => jest.useRealTimers());

describe('取得', () => {
    test('全員へと個別を合わせ、未読の数は画面で数える。控えにメールアドレスを残さない', async () => {
        await refreshTeacherNotifications(TOKEN);
        expect(ids()).toEqual(['b', 'p']);
        expect(getTeacherNotifications().unreadCount).toBe(2);
        expect(cache().teacherId).toBe('sub-1');
        expect(window.localStorage.getItem(KEY)).not.toContain('example.com');
    });

    test('ちょうど 1 分までは前の結果。過ぎたら取り直す。時計が戻っていても取り直す', async () => {
        await refreshTeacherNotifications(TOKEN);
        jest.setSystemTime(START + 60000);
        await refreshTeacherNotifications(TOKEN);
        expect(mockList).toHaveBeenCalledTimes(1);
        jest.setSystemTime(START + 60001);
        await refreshTeacherNotifications(TOKEN);
        expect(mockList).toHaveBeenCalledTimes(2);
        jest.setSystemTime(START - 5000);
        await refreshTeacherNotifications(TOKEN);
        expect(mockList).toHaveBeenCalledTimes(3);
    });

    test('同時に頼んでも 1 回だけ取る', async () => {
        await Promise.all([refreshTeacherNotifications(TOKEN), refreshTeacherNotifications(TOKEN)]);
        expect(mockList).toHaveBeenCalledTimes(1);
    });

    test('null の分だけ前の結果を使い、1 分以内でも次は取り直す', async () => {
        await refreshTeacherNotifications(TOKEN);
        jest.setSystemTime(START + 61000);
        mockList.mockResolvedValue({ notifications: null, unreadCount: null, broadcasts: [broadcast('b2')] });
        await refreshTeacherNotifications(TOKEN);
        expect(ids()).toEqual(['b2', 'p']);
        expect(getTeacherNotifications().failed).toBe(false);
        await refreshTeacherNotifications(TOKEN);
        expect(mockList).toHaveBeenCalledTimes(3);
    });

    test('一度も読めていない分があれば、読めなかったと分かる（読めた分は出す）', async () => {
        mockList.mockResolvedValue({ notifications: [personal('p')], unreadCount: 1, broadcasts: null });
        await refreshTeacherNotifications(TOKEN);
        expect(ids()).toEqual(['p']);
        expect(getTeacherNotifications().failed).toBe(true);
    });

    test('取れなければ失敗を返し、前の結果を残す', async () => {
        mockList.mockRejectedValue(failure(401));
        expect((await refreshTeacherNotifications(TOKEN)).status).toBe(401);
        expect(getTeacherNotifications().failed).toBe(true);
    });

    test('broadcasts を返さない古い API でも、個別だけを出す（失敗にしない）', async () => {
        mockList.mockResolvedValue({ notifications: [personal('p')], unreadCount: 1 });
        await refreshTeacherNotifications(TOKEN);
        expect(ids()).toEqual(['p']);
        expect(getTeacherNotifications().failed).toBe(false);
        await refreshTeacherNotifications(TOKEN);
        expect(mockList).toHaveBeenCalledTimes(1);
    });

    test('終わりの日が来たら、取り直さなくても消える', async () => {
        mockList.mockResolvedValue(
            answer([], [broadcast('soon', { endsAt: new Date(START + 90000).toISOString() }), broadcast('b')]),
        );
        await refreshTeacherNotifications(TOKEN);
        const changed = jest.fn();
        const unsubscribe = subscribeTeacherNotifications(changed);
        jest.advanceTimersByTime(89000);
        expect(ids()).toContain('soon');
        jest.advanceTimersByTime(2000);
        expect(ids()).toEqual(['b']);
        expect(changed).toHaveBeenCalled();
        unsubscribe();
        expect(mockList).toHaveBeenCalledTimes(1);
    });
});

describe('控え（共有のパソコン）', () => {
    const keep = (over = {}) =>
        window.localStorage.setItem(
            KEY,
            JSON.stringify({
                version: 2,
                teacherId: 'sub-1',
                at: START - 1000,
                personal: [personal('kept')],
                broadcasts: [],
                marks: [],
                ...over,
            }),
        );

    test('同じ先生の控えは、1 分以内なら取りに行かずに使う', async () => {
        keep();
        await refreshTeacherNotifications(TOKEN);
        expect(ids()).toEqual(['kept']);
        expect(mockList).not.toHaveBeenCalled();
    });

    test.each([
        ['ほかの先生の', { teacherId: 'sub-2' }],
        ['前の形の', { version: undefined, notifications: [personal('kept')] }],
    ])('%s控えは、返事を待たずに捨てる', async (_name, over) => {
        keep(over);
        const slow = later();
        mockList.mockReturnValue(slow.promise);
        refreshTeacherNotifications(TOKEN);
        expect(window.localStorage.getItem(KEY)).toBeNull();
        expect(ids()).toEqual([]);
        slow.resolve(answer([], []));
        await settled();
    });

    test('ほかの先生に入れ替わったら、前の先生の分を出さない。前の先生への返事も捨てる', async () => {
        await refreshTeacherNotifications(TOKEN);
        jest.setSystemTime(START + 61000);
        const slow = later();
        mockList.mockReturnValueOnce(slow.promise);
        refreshTeacherNotifications(TOKEN);
        mockList.mockResolvedValue(answer([personal('of-2')], []));
        await refreshTeacherNotifications(OTHER);
        slow.resolve(answer([personal('of-1')], []));
        await settled();
        expect(ids()).toEqual(['of-2']);
        expect(cache().teacherId).toBe('sub-2');
    });

    test('ログインが終わると、出しているものも控えも消え、あとから来た返事で戻らない', async () => {
        await refreshTeacherNotifications(TOKEN);
        jest.setSystemTime(START + 61000);
        const slow = later();
        mockList.mockReturnValue(slow.promise);
        refreshTeacherNotifications(TOKEN);
        const changed = jest.fn();
        const unsubscribe = subscribeTeacherNotifications(changed);
        clearTeacherSession();
        expect(changed).toHaveBeenCalled();
        expect(getTeacherNotifications()).toMatchObject({ notifications: [], unreadCount: 0 });
        slow.resolve(answer([personal('late')], []));
        await settled();
        expect(ids()).toEqual([]);
        expect(window.localStorage.getItem(KEY)).toBeNull();
        unsubscribe();
    });

    test('だれのものか分からないトークンなら、端末に何も書かない', async () => {
        await refreshTeacherNotifications('dev');
        markNotificationsAsRead('dev', ['p']);
        await settled();
        expect(ids()).toEqual(['b', 'p']);
        expect(window.localStorage.getItem(KEY)).toBeNull();
    });
});

describe('既読・閉じたの印', () => {
    test('押したらすぐ既読になり、種類ごとの API へ送る。送れたら端末に残さない', async () => {
        await refreshTeacherNotifications(TOKEN);
        markNotificationsAsRead(TOKEN, ['p', 'b']);
        expect(getTeacherNotifications().unreadCount).toBe(0);
        expect(cache().marks).toHaveLength(2);
        await settled();
        expect(mockMarkRead).toHaveBeenCalledWith(TOKEN, ['p']);
        expect(mockMarkBroadcasts).toHaveBeenCalledWith(TOKEN, ['b'], { read: true });
        expect(cache().marks).toEqual([]);
    });

    test('送れた既読・閉じたは、1 分以内にエディタを開き直しても戻らない', async () => {
        await refreshTeacherNotifications(TOKEN);
        markNotificationsAsRead(TOKEN, ['p']);
        dismissNotification(TOKEN, 'b');
        await settled();
        expect(cache().marks).toEqual([]);

        // 開き直し: メモリーの置き場は新しく、端末の控えだけが残っている。
        let reopened = null;
        jest.isolateModules(() => {
            reopened = require('../../../src/lib/teacher-notifications-store.js');
        });
        await reopened.refreshTeacherNotifications(TOKEN);
        expect(mockList).toHaveBeenCalledTimes(1);
        const { notifications, unreadCount } = reopened.getTeacherNotifications();
        expect(unreadCount).toBe(0);
        expect(notifications.find((n) => n.notificationId === 'b').dismissedAt).toBeTruthy();
    });

    test('もう既読のもの・無いものは送らない', async () => {
        mockList.mockResolvedValue(answer([personal('p', { readAt: '2027-01-02T00:00:00.000Z' })], []));
        await refreshTeacherNotifications(TOKEN);
        markNotificationsAsRead(TOKEN, ['p', 'nothing']);
        await settled();
        expect(mockMarkRead).not.toHaveBeenCalled();
    });

    test('閉じたの印は、大事なお知らせを既読にもする', async () => {
        await refreshTeacherNotifications(TOKEN);
        dismissNotification(TOKEN, 'b');
        await settled();
        expect(item('b')).toMatchObject({ readAt: expect.any(String), dismissedAt: expect.any(String) });
        expect(mockMarkBroadcasts).toHaveBeenCalledWith(TOKEN, ['b'], { read: true, dismissed: true });
    });

    test('送れなければ端末に覚え、次に取るときに送り直す。返事が未読でも既読のまま', async () => {
        await refreshTeacherNotifications(TOKEN);
        mockMarkRead.mockRejectedValue(failure(500));
        markNotificationsAsRead(TOKEN, ['p']);
        await settled();
        expect(cache().marks).toHaveLength(1);
        jest.setSystemTime(START + 61000);
        mockMarkRead.mockResolvedValue({ updated: 1 });
        await refreshTeacherNotifications(TOKEN);
        await settled();
        expect(mockMarkRead).toHaveBeenCalledTimes(2);
        expect(item('p').readAt).toBeTruthy();
        expect(cache().marks).toEqual([]);
    });

    test('読み直しても、端末に覚えた印は残っていて送られる', async () => {
        window.localStorage.setItem(
            KEY,
            JSON.stringify({
                version: 2,
                teacherId: 'sub-1',
                at: null,
                personal: null,
                broadcasts: null,
                marks: [{ id: 'p', broadcast: false, read: '2027-01-09T00:00:00.000Z' }],
            }),
        );
        await refreshTeacherNotifications(TOKEN);
        await settled();
        expect(mockMarkRead).toHaveBeenCalledWith(TOKEN, ['p']);
        expect(item('p').readAt).toBeTruthy();
    });

    test('印より前に頼んだ返事が遅れて来ても、未読に戻らない', async () => {
        await refreshTeacherNotifications(TOKEN);
        jest.setSystemTime(START + 61000);
        const slow = later();
        mockList.mockReturnValue(slow.promise);
        refreshTeacherNotifications(TOKEN);
        markNotificationsAsRead(TOKEN, ['p']);
        await settled();
        expect(cache().marks).toEqual([]);
        slow.resolve(answer([personal('p')], [broadcast('b')]));
        await settled();
        expect(item('p').readAt).toBeTruthy();
    });

    test('50 件を超えたら分けて送る', async () => {
        const list = Array.from({ length: 51 }, (_, i) => personal(`p${i}`));
        mockList.mockResolvedValue(answer(list, []));
        await refreshTeacherNotifications(TOKEN);
        markNotificationsAsRead(
            TOKEN,
            list.map((n) => n.notificationId),
        );
        await settled();
        expect(mockMarkRead.mock.calls.map((call) => call[1].length)).toEqual([50, 1]);
    });

    test('受け付けられない印（400）は、送り続けない', async () => {
        await refreshTeacherNotifications(TOKEN);
        mockMarkBroadcasts.mockRejectedValue(failure(400));
        markNotificationsAsRead(TOKEN, ['b']);
        await settled();
        expect(cache().marks).toEqual([]);
    });

    test('ログアウトの前に、残った印を 1 回送る。送っている途中のものは重ねない', async () => {
        await refreshTeacherNotifications(TOKEN);
        mockMarkRead.mockRejectedValue(failure(500));
        markNotificationsAsRead(TOKEN, ['p']);
        flushNotificationMarks(TOKEN);
        expect(mockMarkRead).toHaveBeenCalledTimes(1);
        await settled();
        flushNotificationMarks(TOKEN);
        clearTeacherSession();
        await settled();
        expect(mockMarkRead).toHaveBeenCalledTimes(2);
        expect(window.localStorage.getItem(KEY)).toBeNull();
    });

    test('ほかの先生のトークンでは、覚えた印を送らない', async () => {
        await refreshTeacherNotifications(TOKEN);
        mockMarkRead.mockRejectedValue(failure(500));
        markNotificationsAsRead(TOKEN, ['p']);
        await settled();
        flushNotificationMarks(OTHER);
        expect(mockMarkRead).toHaveBeenCalledTimes(1);
    });
});
