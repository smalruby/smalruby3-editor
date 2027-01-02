/* eslint-env jest */
/**
 * ベルのお知らせの画面の状態（#5981）: いつ取りに行くか・一覧と説明の行き来・既読・［キャンセル］のあとの開き直し。
 * 取得と既読そのものは test/unit/lib/teacher-notifications-store.test.js。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherNotifications from '../../../src/containers/use-teacher-notifications.js';
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';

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

const TOKEN = `h.${btoa(JSON.stringify({ sub: 'sub-1' }))}.s`;
const notice = (id, over = {}) => ({
    notificationId: id,
    title: id,
    body: '本文',
    link: null,
    readAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...over,
});
const handleTeacher401 = jest.fn();

const open = async (initialProps = {}) => {
    const hook = renderHook((props) => useTeacherNotifications({ handleTeacher401, idToken: TOKEN, ...props }), {
        initialProps,
    });
    await act(async () => {});
    return hook;
};
const pass = (ms) => jest.setSystemTime(Date.now() + ms);

beforeEach(() => {
    jest.useFakeTimers();
    clearTeacherSession();
    handleTeacher401.mockReset();
    mockList
        .mockReset()
        .mockResolvedValue({ notifications: [notice('n2'), notice('n1')], unreadCount: 2, broadcasts: [] });
    mockMarkRead.mockReset().mockResolvedValue({ updated: 1 });
    mockMarkBroadcasts.mockReset().mockResolvedValue({ updated: 1 });
});
afterEach(() => jest.useRealTimers());

describe('いつ取りに行くか', () => {
    test('ログインしていなければ取らない。ログインしただけで取る', async () => {
        const { rerender, result } = await open({ idToken: null });
        expect(mockList).not.toHaveBeenCalled();
        rerender({ idToken: TOKEN });
        await act(async () => {});
        expect(mockList).toHaveBeenCalledTimes(1);
        expect(result.current.unreadCount).toBe(2);
    });

    test('ベルを開いたときは取る（1 分以内は前の結果）。閉じるために押したときは取らない', async () => {
        const { result } = await open();
        await act(async () => result.current.handleToggleNotifications());
        expect(mockList).toHaveBeenCalledTimes(1);
        pass(61000);
        await act(async () => result.current.handleToggleNotifications());
        expect(result.current.isOpen).toBe(false);
        expect(mockList).toHaveBeenCalledTimes(1);
        await act(async () => result.current.handleToggleNotifications());
        expect(mockList).toHaveBeenCalledTimes(2);
    });

    test('クラス管理をもう一度出したときと、全件のページを開いたときも取る', async () => {
        const { rerender, result } = await open({ visible: true });
        pass(61000);
        rerender({ visible: false });
        await act(async () => {});
        expect(mockList).toHaveBeenCalledTimes(1);
        rerender({ visible: true });
        await act(async () => {});
        expect(mockList).toHaveBeenCalledTimes(2);
        pass(61000);
        await act(async () => result.current.handleOpenPage());
        expect(mockList).toHaveBeenCalledTimes(3);
    });

    test('ログイン切れ（401）だけは、ログインし直しにつなぐ', async () => {
        mockList.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
        const { result } = await open();
        expect(handleTeacher401).not.toHaveBeenCalled();
        expect(result.current.failed).toBe(true);
        mockList.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }));
        await act(async () => result.current.handleToggleNotifications());
        expect(handleTeacher401).toHaveBeenCalledTimes(1);
    });
});

describe('一覧と説明', () => {
    test('開くだけでは既読にしない。押した 1 件だけ既読になり、説明が開く', async () => {
        const { result } = await open();
        await act(async () => result.current.handleToggleNotifications());
        expect(result.current.unreadCount).toBe(2);
        await act(async () => result.current.handleOpenNotification(result.current.notifications[0]));
        expect(result.current.opened.notificationId).toBe('n2');
        expect(result.current.unreadCount).toBe(1);
        expect(mockMarkRead).toHaveBeenCalledWith(TOKEN, ['n2']);
        act(() => result.current.handleBackToList());
        expect([result.current.isOpen, result.current.opened]).toEqual([true, null]);
    });

    test('読んでいるあいだに取り消されても、開いている本文は消えない', async () => {
        const { result } = await open();
        await act(async () => result.current.handleToggleNotifications());
        await act(async () => result.current.handleOpenNotification(result.current.notifications[0]));
        pass(61000);
        mockList.mockResolvedValue({ notifications: [], unreadCount: 0, broadcasts: [] });
        await act(async () => result.current.handleOpenPage());
        expect(result.current.notifications).toEqual([]);
        expect(result.current.opened).toMatchObject({ notificationId: 'n2', body: '本文' });
    });

    test('ふつうに閉じたら、次は一覧から', async () => {
        const { result } = await open();
        await act(async () => result.current.handleToggleNotifications());
        await act(async () => result.current.handleOpenNotification(result.current.notifications[0]));
        act(() => result.current.handleCloseNotifications());
        await act(async () => result.current.handleToggleNotifications());
        expect([result.current.isOpen, result.current.opened]).toEqual([true, null]);
    });

    test('確認のために閉じたら、次は同じ説明から（1 回だけ）', async () => {
        const { result } = await open({ place: 'a' });
        await act(async () => result.current.handleToggleNotifications());
        await act(async () => result.current.handleOpenNotification(result.current.notifications[0]));
        act(() => result.current.handleCloseNotifications({ resume: true }));
        expect(result.current.isOpen).toBe(false);
        await act(async () => result.current.handleToggleNotifications());
        expect(result.current.opened.notificationId).toBe('n2');
        act(() => result.current.handleCloseNotifications());
        await act(async () => result.current.handleToggleNotifications());
        expect(result.current.opened).toBeNull();
    });

    test('確認のために閉じたあと、ほかの画面へ移ったら忘れる', async () => {
        const { rerender, result } = await open({ place: 'a' });
        await act(async () => result.current.handleToggleNotifications());
        await act(async () => result.current.handleOpenNotification(result.current.notifications[0]));
        act(() => result.current.handleCloseNotifications({ resume: true }));
        rerender({ place: 'b' });
        rerender({ place: 'a' });
        await act(async () => result.current.handleToggleNotifications());
        expect(result.current.opened).toBeNull();
    });

    test('すべて既読は、この端末が受け取っている分だけを送る', async () => {
        const { result } = await open();
        await act(async () => result.current.handleMarkAllRead());
        expect(result.current.unreadCount).toBe(0);
        expect(mockMarkRead).toHaveBeenCalledWith(TOKEN, ['n2', 'n1']);
    });
});

describe('全件のページ', () => {
    test('説明から戻ると同じページ。開き直すと最初のページ', async () => {
        const { result } = await open();
        act(() => result.current.handlePageChange(1));
        await act(async () => result.current.handleOpenOnPage(result.current.notifications[1]));
        expect(result.current.pageOpened.notificationId).toBe('n1');
        expect(mockMarkRead).toHaveBeenCalledWith(TOKEN, ['n1']);
        act(() => result.current.handleBackToPage());
        expect([result.current.page, result.current.pageOpened]).toEqual([1, null]);
        await act(async () => result.current.handleOpenPage());
        expect(result.current.page).toBe(0);
    });

    test('resetNotifications で、開いていたものを忘れる', async () => {
        const { result } = await open();
        await act(async () => result.current.handleToggleNotifications());
        await act(async () => result.current.handleOpenNotification(result.current.notifications[0]));
        await act(async () => result.current.handleOpenOnPage(result.current.notifications[0]));
        act(() => result.current.resetNotifications());
        expect(result.current).toMatchObject({ isOpen: false, opened: null, pageOpened: null, page: 0 });
    });
});

describe('大事なお知らせの帯から (#5982)', () => {
    const important = (id) => ({ ...notice(id), category: 'important', startsAt: notice(id).createdAt });
    beforeEach(() => {
        mockList.mockResolvedValue({
            notifications: [],
            unreadCount: 0,
            broadcasts: [important('b2'), important('b1')],
        });
    });
    const button = document.createElement('button');

    test('［くわしく］は説明を開いて既読にする。閉じた印は付けない', async () => {
        const { result } = await open();
        const [first] = result.current.notifications;
        await act(async () => result.current.handleOpenFromBand(button, first));
        expect(result.current).toMatchObject({ isOpen: true, unreadCount: 1 });
        expect(result.current.opened.notificationId).toBe(first.notificationId);
        expect(result.current.openerRef.current).toBe(button);
        expect(result.current.notifications[0].dismissedAt).toBeFalsy();
        expect(mockMarkBroadcasts).toHaveBeenCalledWith(TOKEN, [first.notificationId], { read: true });
    });

    test('「ほか N 件」は一覧を開き、ベルと同じく取りに行く。開いていても閉じない', async () => {
        const { result } = await open();
        pass(61000);
        await act(async () => result.current.handleOpenFromBand(button));
        expect([result.current.isOpen, result.current.opened]).toEqual([true, null]);
        expect(mockList).toHaveBeenCalledTimes(2);
        await act(async () => result.current.handleOpenFromBand(button));
        expect(result.current.isOpen).toBe(true);
        expect(result.current.unreadCount).toBe(2);
    });

    test('ベルで開くと、帯から開いたことを忘れる', async () => {
        const { result } = await open();
        await act(async () => result.current.handleOpenFromBand(button));
        act(() => result.current.handleCloseNotifications());
        await act(async () => result.current.handleToggleNotifications());
        expect(result.current.openerRef.current).toBeNull();
    });

    test('× は 1 件だけを閉じて既読にし、一覧には残す。すべて既読にしても閉じない', async () => {
        const { result } = await open();
        await act(async () => result.current.handleDismiss('b2'));
        expect(mockMarkBroadcasts).toHaveBeenCalledWith(TOKEN, ['b2'], { read: true, dismissed: true });
        await act(async () => result.current.handleMarkAllRead());
        const states = result.current.notifications.map((n) => [n.notificationId, !!n.readAt, !!n.dismissedAt]);
        expect(states).toEqual([
            ['b2', true, true],
            ['b1', true, false],
        ]);
    });
});
