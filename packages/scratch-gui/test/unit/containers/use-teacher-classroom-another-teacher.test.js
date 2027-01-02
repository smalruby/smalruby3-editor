/* eslint-env jest */
/**
 * 先生が入れかわったとき、まとめ役の hook が前の先生のものを全部忘れ、前の先生が頼んだことの続きを
 * 次の先生の画面でしない（EPIC #5413 の S1）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassroom from '../../../src/containers/use-teacher-classroom.js';
import classroomAPI from '../../../src/lib/classroom-api.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: Object.fromEntries(
        [
            'createClassroom',
            'duplicateClassroom',
            'getClassroom',
            'listClassrooms',
            'listGroups',
            'listKickRequests',
            'listMembers',
            'listNotifications',
            'listSharedAssignments',
            'listSubmissions',
            'migrateGroups',
            'shareAssignment',
        ].map((name) => [name, jest.fn()]),
    ),
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const token = (sub) => `h.${btoa(JSON.stringify({ sub }))}.s`;
const A = token('teacher-a');
const B = token('teacher-b');
const group = { groupId: 'g1', name: '技術', schemaVersion: 2 };
const ofB = { classroomId: 'b1', groupId: 'g1' };

const later = () => {
    const settle = {};
    const promise = new Promise((resolve, reject) => Object.assign(settle, { resolve, reject }));
    return { promise, ...settle };
};

const renderTeacher = async () => {
    const props = {
        clearError: jest.fn(),
        dispatch: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        mode: 'teacher',
        phase: 'teacher-class-list',
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        showError: jest.fn(),
        showSessionExpiredError: jest.fn(),
        vm: {},
    };
    const hook = renderHook(() => useTeacherClassroom(props));
    await act(async () => hook.result.current.setIdToken(B));
    return { ...hook, props };
};

beforeEach(() => {
    window.localStorage.clear();
    for (const mock of Object.values(classroomAPI)) mock.mockReset().mockResolvedValue({});
    classroomAPI.listGroups.mockResolvedValue({ groups: [group] });
});

describe('useTeacherClassroom — another teacher logs in', () => {
    test.each([
        ['made', 'createClassroom', (r) => r.handleCreateAssignmentInClass(group, 'B の課題')],
        ['reused', 'duplicateClassroom', (r) => r.handleReuseAssignment(ofB, group)],
    ])('an assignment B %s does not come into the list of A, nor why it could not be', async (_n, api, press) => {
        for (const settle of [(d) => d.resolve(ofB), (d) => d.reject(new Error('x'))]) {
            const slow = later();
            classroomAPI[api].mockReturnValue(slow.promise);
            const { result, props, unmount } = await renderTeacher();
            act(() => {
                press(result.current);
            });
            await act(async () => result.current.handleTeacherLogout());
            await act(async () => result.current.setIdToken(A));
            await act(async () => settle(slow));
            expect(result.current.classrooms).toEqual([]);
            expect(props.showError).not.toHaveBeenCalled();
            unmount();
        }
    });

    test.each([
        ['logs out', (r) => r.handleTeacherLogout()],
        [
            'is followed by another one after the login expired',
            (r) => {
                r.setIdToken(A);
                r.forgetTeacher();
            },
        ],
    ])('everything B had on the screen is forgotten when B %s', async (_name, leave) => {
        classroomAPI.listClassrooms.mockResolvedValue({
            classrooms: [ofB, { classroomId: 'b2', status: 'archived' }],
        });
        classroomAPI.listNotifications.mockResolvedValue({ notifications: [{ id: 'n1' }], unreadCount: 1 });
        classroomAPI.shareAssignment.mockResolvedValue({ passcode: 'pass-of-b' });
        classroomAPI.getClassroom.mockResolvedValue(ofB);
        const { result } = await renderTeacher();
        act(() => {
            result.current.handleSelectGroup(group);
            result.current.shared.handleOpenShareFor(ofB);
        });
        await act(async () => result.current.handleSelectClassroom('b1'));
        await act(async () => result.current.shared.handleShareAssignment({}));
        const shown = () => ({
            archived: result.current.archivedClassrooms.length,
            assignments: result.current.classrooms.length,
            groups: result.current.groups.length,
            notifications: result.current.notificationsCenter.notifications.length,
            opened: !!result.current.selectedClassroom,
            openedGroup: !!result.current.selectedGroup,
            passcode: result.current.shared.lastShared?.passcode,
            sharing: !!result.current.shared.shareTarget,
        });
        expect(shown()).toEqual({
            archived: 1,
            assignments: 1,
            groups: 1,
            notifications: 1,
            opened: true,
            openedGroup: true,
            passcode: 'pass-of-b',
            sharing: true,
        });
        act(() => leave(result.current));
        expect(shown()).toEqual({
            archived: 0,
            assignments: 0,
            groups: 0,
            notifications: 0,
            opened: false,
            openedGroup: false,
            passcode: undefined,
            sharing: false,
        });
    });

    test('nothing that tells who B is stays on this PC after the logout, nor comes later (#5461)', async () => {
        const slow = later();
        classroomAPI.listNotifications.mockReturnValue(slow.promise);
        window.localStorage.setItem('smalruby:sharedAuthorProfile', '{"authorName":"B 先生"}');
        window.localStorage.setItem('smalruby:classroomTeacher', '{"provider":"google"}');
        const { result } = await renderTeacher();
        await act(async () => result.current.handleTeacherLogout());
        await act(async () => slow.resolve({ notifications: [{ id: 'n1' }], unreadCount: 1 }));
        expect({ ...window.localStorage }).toEqual({});
        expect({ ...window.sessionStorage }).toEqual({});
    });
});
