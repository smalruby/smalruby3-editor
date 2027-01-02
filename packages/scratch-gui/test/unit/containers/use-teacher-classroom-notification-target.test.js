/* eslint-env jest */
/**
 * お知らせの説明の青いボタンと、行き先が無い理由（#5981・#3860・#5842）。
 *
 * 無くなった課題の API は 401 を返すことがあり、ログイン切れに見える（#3860）。そのため、移る前に一覧で確かめ、
 * 無ければ説明の中で理由を出す。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassroom from '../../../src/containers/use-teacher-classroom.js';
import classroomAPI from '../../../src/lib/classroom-api.js';
import { clearTeacherSession } from '../../../src/lib/classroom-teacher-session.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: Object.fromEntries(
        [
            'getClassroom',
            'getSharedAssignment',
            'listClassrooms',
            'listGroups',
            'listKickRequests',
            'listMembers',
            'listNotifications',
            'listSharedAssignments',
            'listSubmissions',
            'markBroadcasts',
            'markNotificationsRead',
            'migrateGroups',
        ].map((name) => [name, jest.fn()]),
    ),
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const g1 = { groupId: 'g1', name: '技術 1組', schemaVersion: 2 };
const c1 = { classroomId: 'c1', groupId: 'g1', assignmentName: '迷路', status: 'active' };
const toClassroom = (classroomId, type = 'admin_message') => ({
    notificationId: `to-${classroomId}`,
    type,
    title: 't',
    link: { kind: 'classroom', classroomId },
});
const toPost = (sharedId) => ({ notificationId: 'post', title: 't', link: { kind: 'shared-mine', sharedId } });
const failure = (status) => Object.assign(new Error('failed'), { status });
const later = () => {
    const settle = {};
    const promise = new Promise((resolve, reject) => Object.assign(settle, { resolve, reject }));
    return { promise, ...settle };
};

const render = async (phase = 'teacher-class-list') => {
    const props = {
        clearError: jest.fn(),
        dispatch: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        mode: 'teacher',
        phase,
        setIsLoading: jest.fn(),
        showError: jest.fn(),
        showSessionExpiredError: jest.fn(),
        visible: true,
        vm: {},
    };
    props.setPhase = jest.fn((next) => {
        props.phase = next;
    });
    const hook = renderHook(() => useTeacherClassroom(props));
    await act(async () => hook.result.current.setIdToken(`h.${btoa(JSON.stringify({ sub: 'teacher' }))}.s`));
    hook.rerender();
    const center = () => hook.result.current.notificationsCenter;
    return {
        ...hook,
        props,
        center,
        show: async (notification) => {
            await act(async () => center().handleToggleNotifications());
            await act(async () => center().handleOpenNotification(notification));
        },
        go: (notification, leave) => act(async () => center().handleGo(notification, 'panel', leave)),
    };
};

beforeEach(() => {
    clearTeacherSession();
    for (const mock of Object.values(classroomAPI)) mock.mockReset().mockResolvedValue({});
    classroomAPI.listGroups.mockResolvedValue({ groups: [g1] });
    classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [c1] });
    classroomAPI.getClassroom.mockResolvedValue(c1);
    classroomAPI.listMembers.mockResolvedValue({ members: [] });
    classroomAPI.listSubmissions.mockResolvedValue({ submissions: [] });
});

describe('課題への青いボタン', () => {
    test('クラスを選んでから課題を開き、パネルが閉じる', async () => {
        const { center, go, props, result, show } = await render();
        const item = toClassroom('c1');
        await show(item);
        expect(center().target).toEqual({ kind: 'classroom', classroomId: 'c1', state: 'ok' });
        await go(item);
        expect(center().isOpen).toBe(false);
        expect(result.current.selectedGroup).toEqual(g1);
        expect(result.current.selectedClassroom.classroomId).toBe('c1');
        expect(props.phase).toBe('teacher-class-detail');
    });

    test('帯の［くわしく］で開いても、行き先を先に確かめておく (#5982)', async () => {
        const { center } = await render();
        const button = document.createElement('button');
        await act(async () => center().band.handleOpenDetail(toClassroom('gone'), button));
        expect(center().isOpen).toBe(true);
        expect(center().target.state).toBe('notFound');
        await act(async () => center().band.handleOpenList(button));
        expect([center().isOpen, center().opened]).toEqual([true, null]);
    });

    test('課題だけの共同の先生（クラスは一覧に無い）も開ける。ほかのクラスの中には見せない', async () => {
        const joined = { classroomId: 'c9', groupId: 'others', assignmentName: '共同の課題', status: 'active' };
        classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [c1, joined] });
        classroomAPI.getClassroom.mockResolvedValue(joined);
        const { center, go, result, show } = await render();
        await act(async () => result.current.handleSelectGroup(g1));
        const item = toClassroom('c9');
        await show(item);
        expect(center().target.state).toBe('ok');
        await go(item);
        expect(result.current.selectedClassroom.classroomId).toBe('c9');
        expect(result.current.selectedGroup).toBeNull();
    });

    test.each([
        ['見つからない課題', 'gone', [c1], [g1], 'notFound'],
        ['アーカイブした課題', 'old', [{ classroomId: 'old', groupId: 'g1', status: 'archived' }], [g1], 'archived'],
        ['クラスがアーカイブ済み', 'c1', [c1], [{ ...g1, status: 'archived' }], 'classArchived'],
    ])('%sなら、ボタンの代わりに理由', async (_name, id, classrooms, groups, state) => {
        classroomAPI.listClassrooms.mockResolvedValue({ classrooms });
        classroomAPI.listGroups.mockResolvedValue({ groups });
        const { center, show } = await render();
        await show(toClassroom(id));
        expect(center().target.state).toBe(state);
    });

    test('開いたあとで無くなっていたら、押したときに理由へ変わる。聞かない・移らない', async () => {
        const { center, go, props, show } = await render();
        const item = toClassroom('c1');
        await show(item);
        classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [] });
        const leave = jest.fn();
        await go(item, leave);
        expect(center().target.state).toBe('notFound');
        expect(center().isOpen).toBe(true);
        expect(leave).not.toHaveBeenCalled();
        expect(classroomAPI.getClassroom).not.toHaveBeenCalled();
        expect(props.showError).not.toHaveBeenCalled();
    });

    test('一覧を読むまでは確かめ中。読めなければボタンを出し、押したら移る', async () => {
        const slow = later();
        classroomAPI.listClassrooms.mockReturnValue(slow.promise);
        const { center, go, props, show } = await render('teacher-notifications');
        const item = toClassroom('c1');
        await show(item);
        expect(center().target.state).toBe('checking');
        classroomAPI.listClassrooms.mockRejectedValue(failure(500));
        await act(async () => slow.reject(failure(500)));
        expect(center().target.state).toBe('unknown');
        expect(props.showError).not.toHaveBeenCalled();
        await go(item);
        expect(classroomAPI.getClassroom).toHaveBeenCalledWith(expect.any(String), 'c1');
    });

    test.each([
        ['課題', 'admin_message', (current) => current.selectedClassroom.classroomId],
        ['共有のすすめ', 'share_suggestion', (current) => current.shared.shareTarget.classroomId],
    ])('一覧を読めないまま開いても、押したときに読めた一覧で移る（%s）', async (_name, type, opened) => {
        classroomAPI.listClassrooms.mockRejectedValue(failure(500));
        classroomAPI.listGroups.mockRejectedValue(failure(500));
        const { center, go, result, show } = await render('teacher-notifications');
        const item = toClassroom('c1', type);
        await show(item);
        expect(center().target.state).toBe('unknown');
        classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [c1] });
        classroomAPI.listGroups.mockResolvedValue({ groups: [g1] });
        await go(item);
        expect(result.current.selectedGroup).toEqual(g1);
        expect(opened(result.current)).toBe('c1');
    });

    test('離れる確認は、移る先があるときだけ。答えるまで移らない', async () => {
        const { go, result, show } = await render();
        const item = toClassroom('c1');
        await show(item);
        const leave = jest.fn();
        await go(item, leave);
        expect(leave).toHaveBeenCalledTimes(1);
        expect(result.current.selectedClassroom).toBeNull();
        await act(async () => leave.mock.calls[0][0]());
        expect(result.current.selectedClassroom.classroomId).toBe('c1');
    });

    test('いま開いている課題なら、聞かずにパネルだけ閉じる', async () => {
        const { center, go, result, show } = await render();
        await act(async () => result.current.handleSelectClassroom('c1'));
        classroomAPI.getClassroom.mockClear();
        const item = toClassroom('c1');
        await show(item);
        const leave = jest.fn();
        await go(item, leave);
        expect(leave).not.toHaveBeenCalled();
        expect(center().isOpen).toBe(false);
        expect(classroomAPI.getClassroom).not.toHaveBeenCalled();
    });

    test('確かめているあいだに閉じたら、移らない', async () => {
        const { center, result, show } = await render();
        const item = toClassroom('c1');
        await show(item);
        const slow = later();
        classroomAPI.listClassrooms.mockReturnValue(slow.promise);
        let going = null;
        await act(async () => {
            going = center().handleGo(item, 'panel');
        });
        expect(center().going).toBe(true);
        act(() => center().handleCloseNotifications());
        await act(async () => {
            slow.resolve({ classrooms: [c1] });
            await going;
        });
        expect(center().going).toBe(false);
        expect(result.current.selectedClassroom).toBeNull();
    });

    test('行き先が無い・知らないお知らせは、ボタンも理由も無い', async () => {
        const { center, show } = await render();
        await show({ notificationId: 'x', title: 't', link: null });
        expect(center().target).toBeNull();
        await act(async () =>
            center().handleOpenNotification({ notificationId: 'y', title: 't', link: { kind: 'later-kind' } }),
        );
        expect(center().target).toBeNull();
    });
});

describe('共有のすすめ', () => {
    test('青いボタンで、課題ではなく共有の画面が開く', async () => {
        const { go, props, result, show } = await render();
        const item = toClassroom('c1', 'share_suggestion');
        await show(item);
        await go(item);
        expect(result.current.selectedGroup).toEqual(g1);
        expect(result.current.shared.shareTarget.classroomId).toBe('c1');
        expect(result.current.selectedClassroom).toBeNull();
        expect(props.phase).toBe('teacher-dashboard');
    });
});

describe('みんなの課題の投稿', () => {
    test.each([
        ['自分の投稿', { isMine: true }, null, 'ok'],
        ['ほかの先生の投稿', { isMine: false }, null, 'postNotMine'],
        ['無い投稿', null, 404, 'postNotFound'],
        ['確かめられない', null, 500, 'unknown'],
    ])('%s', async (_name, data, status, state) => {
        if (data) classroomAPI.getSharedAssignment.mockResolvedValue(data);
        else classroomAPI.getSharedAssignment.mockRejectedValue(failure(status));
        const { center, show } = await render();
        await show(toPost('s1'));
        expect(center().target.state).toBe(state);
    });

    test('投稿の id が無い前のお知らせは、確かめずに自分の投稿を開く', async () => {
        const { go, result, show } = await render();
        await show(toPost(undefined));
        await go(toPost(undefined));
        expect(classroomAPI.getSharedAssignment).not.toHaveBeenCalled();
        expect(result.current.shared.showCatalog).toBe(true);
        expect(result.current.shared.catalogTab).toBe('mine');
    });
});
