/* eslint-env jest */
/**
 * クラスの一覧を読み終わる前・読めなかったときに、推薦のお知らせ（みんなの課題の自分の投稿）を押しても、
 * 「先にクラスを作成してください」と言わない（#5483）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassroom from '../../../src/containers/use-teacher-classroom.js';
import classroomAPI from '../../../src/lib/classroom-api.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: Object.fromEntries(
        [
            'listClassrooms',
            'listGroups',
            'listKickRequests',
            'listNotifications',
            'listSharedAssignments',
            'markNotificationsRead',
            'migrateGroups',
        ].map((name) => [name, jest.fn()]),
    ),
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const g1 = { groupId: 'g1', name: '技術 1組', schemaVersion: 2 };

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
        vm: {},
    };
    let rerender = null;
    // The real screen follows setPhase.
    props.setPhase = jest.fn((next) => {
        props.phase = next;
    });
    const hook = renderHook(() => useTeacherClassroom(props));
    rerender = hook.rerender;
    await act(async () => hook.result.current.setIdToken(`h.${btoa(JSON.stringify({ sub: 'teacher' }))}.s`));
    return { result: hook.result, props, rerender };
};

// お知らせの説明を開いて、青いボタン［自分の投稿を開く］を押す。
const pressMine = async (result) => {
    const mine = { notificationId: 'mine', title: 't', link: { kind: 'shared-mine' } };
    await act(async () => result.current.notificationsCenter.handleToggleNotifications());
    await act(async () => result.current.notificationsCenter.handleOpenNotification(mine));
    await act(async () => result.current.notificationsCenter.handleGo(mine, 'panel'));
};

beforeEach(() => {
    window.localStorage.clear();
    for (const mock of Object.values(classroomAPI)) mock.mockReset().mockResolvedValue({});
    classroomAPI.listGroups.mockResolvedValue({ groups: [g1] });
    classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [] });
});

describe('useTeacherClassroom — a notification that needs the classes (#5483)', () => {
    test.each(['teacher-class-list', 'teacher-notifications'])(
        'waits for the classes on the class list, then opens my posts (pressed on %s)',
        async (phase) => {
            const slow = later();
            classroomAPI.listGroups.mockReturnValue(slow.promise);
            const { result, props } = await render(phase);
            await pressMine(result);
            expect(props.showError).not.toHaveBeenCalled();
            expect(props.phase).toBe('teacher-class-list');
            expect(result.current.shared.showCatalog).toBe(false);
            await act(async () => slow.resolve({ groups: [g1] }));
            expect(result.current.selectedGroup).toEqual(g1);
            expect(result.current.shared.showCatalog).toBe(true);
            expect(result.current.shared.catalogTab).toBe('mine');
        },
    );

    test('says to create a class only when the classes were read and there are none', async () => {
        const slow = later();
        classroomAPI.listGroups.mockReturnValue(slow.promise);
        const { result, props } = await render();
        await pressMine(result);
        expect(props.showError).not.toHaveBeenCalled();
        await act(async () => slow.resolve({ groups: [] }));
        expect(props.showError).toHaveBeenCalledWith(expect.stringContaining('Create a class first'));
        expect(result.current.shared.showCatalog).toBe(false);
    });

    test('reads the classes again when they could not be read, then opens my posts', async () => {
        classroomAPI.listGroups.mockRejectedValue(new Error('network'));
        const { result, props } = await render();
        expect(result.current.groupsKnown).toBe(false);
        classroomAPI.listGroups.mockResolvedValue({ groups: [g1] });
        await pressMine(result);
        expect(props.showError).not.toHaveBeenCalled();
        expect(result.current.shared.showCatalog).toBe(true);
    });

    test('leaves the class list with its failure when the classes cannot be read', async () => {
        classroomAPI.listGroups.mockRejectedValue(new Error('network'));
        const { result, props } = await render();
        await pressMine(result);
        expect(props.showError).not.toHaveBeenCalled();
        expect(props.phase).toBe('teacher-class-list');
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groupsKnown).toBe(false);
        // The request ended with the failure: reading again later does not jump.
        classroomAPI.listGroups.mockResolvedValue({ groups: [g1] });
        await act(async () => result.current.handleReloadGroups());
        expect(result.current.groupsKnown).toBe(true);
        expect(result.current.shared.showCatalog).toBe(false);
    });

    test.each([
        ['went to another screen', (result) => result.current.handleShowGoogleCourses()],
        [
            'opened another notification',
            (result) =>
                result.current.notificationsCenter.handleOpenNotification({ notificationId: 'x', title: 't' }),
        ],
        ['opened every notification', (result) => result.current.notificationsCenter.handleShowAll()],
        ['logged out', (result) => result.current.handleTeacherLogout()],
    ])('does not jump when the teacher %s meanwhile', async (_name, leave) => {
        const slow = later();
        classroomAPI.listGroups.mockReturnValue(slow.promise);
        const { result, rerender } = await render();
        await pressMine(result);
        await act(async () => leave(result));
        rerender();
        await act(async () => slow.resolve({ groups: [g1] }));
        expect(result.current.selectedGroup).toBeNull();
        expect(result.current.shared.showCatalog).toBe(false);
    });
});

describe('useTeacherClassroom — reading the classes again (#5483)', () => {
    test('reads the assignments again too when they were not read either', async () => {
        classroomAPI.listGroups.mockRejectedValue(new Error('network'));
        classroomAPI.listClassrooms.mockRejectedValue(new Error('network'));
        const { result, props } = await render();
        classroomAPI.listGroups.mockResolvedValue({ groups: [g1] });
        classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [{ classroomId: 'c1', groupId: 'g1' }] });
        props.clearError.mockClear();
        await act(async () => result.current.handleReloadGroups());
        expect(props.clearError).toHaveBeenCalled();
        expect(result.current.groups).toEqual([g1]);
        expect(result.current.classrooms).toHaveLength(1);
    });

    test('reads only the classes when the assignments are there', async () => {
        classroomAPI.listGroups.mockRejectedValue(new Error('network'));
        classroomAPI.migrateGroups.mockRejectedValue(new Error('network'));
        const { result } = await render();
        classroomAPI.listGroups.mockResolvedValue({ groups: [g1] });
        classroomAPI.listClassrooms.mockClear();
        await act(async () => result.current.handleReloadGroups());
        expect(result.current.groups).toEqual([g1]);
        expect(classroomAPI.listClassrooms).not.toHaveBeenCalled();
    });
});
