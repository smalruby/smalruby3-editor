/* eslint-env jest */
/**
 * 前の先生 B が頼んだ返事が、次の先生 A のログインのあとに届いたとき（EPIC #5413 の S1）。
 */
import { act, renderHook } from '@testing-library/react';
import useGoogleClassroom from '../../../src/containers/use-google-classroom.js';
import useSharedAssignments from '../../../src/containers/use-shared-assignments.js';
import useTeacherAssignment from '../../../src/containers/use-teacher-assignment.js';
import useTeacherClassrooms from '../../../src/containers/use-teacher-classrooms.js';
import useTeacherGroups from '../../../src/containers/use-teacher-groups.js';
import useTeacherSubmissions from '../../../src/containers/use-teacher-submissions.js';
import classroomAPI from '../../../src/lib/classroom-api.js';
import { clearClassroomAccessToken, requestClassroomAccessToken } from '../../../src/lib/google-classroom-auth.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: Object.fromEntries(
        [
            'addCoTeacher',
            'approveKickRequest',
            'createGroup',
            'deleteClassroom',
            'deleteMember',
            'getAssignment',
            'getClassroom',
            'getGoogleCourseAccess',
            'getSharedAssignment',
            'importSharedAssignment',
            'importSharedByPasscode',
            'listClassrooms',
            'listGoogleCourses',
            'listGroups',
            'listKickRequests',
            'listMembers',
            'listSharedAssignments',
            'listSubmissions',
            'migrateGroups',
            'postGoogleAssignment',
            'removeCoTeacher',
            'reportSharedAssignment',
            'shareAssignment',
            'unlistSharedAssignment',
            'updateClassroom',
        ].map((name) => [name, jest.fn()]),
    ),
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));
jest.mock('../../../src/lib/google-classroom-auth.js', () => ({
    requestClassroomAccessToken: jest.fn(),
    clearClassroomAccessToken: jest.fn(),
    getCachedClassroomAccessToken: jest.fn(() => null),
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
const apiError = (status) => Object.assign(new Error('x'), { status });

const renderFor = (useHook, idToken, over = {}) => {
    const props = {
        clearError: jest.fn(),
        handleTeacher401: jest.fn(async () => null),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        loadClassrooms: jest.fn(async () => {}),
        loadGroups: jest.fn(async () => []),
        mode: 'teacher',
        phase: 'teacher-class-list',
        selectedClassroom: null,
        setClassrooms: jest.fn(),
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        setSelectedClassroom: jest.fn(),
        showError: jest.fn(),
        vm: {},
        ...over,
    };
    const hook = renderHook((p) => useHook(p), { initialProps: { ...props, idToken } });
    const logIn = (next) => act(async () => hook.rerender({ ...props, idToken: next }));
    const switchToA = async () => {
        await logIn(null);
        await logIn(A);
    };
    return { ...hook, props, logIn, switchToA };
};

beforeEach(() => {
    for (const mock of Object.values(classroomAPI)) mock.mockReset().mockResolvedValue({});
    requestClassroomAccessToken.mockReset().mockResolvedValue('google-token');
    clearClassroomAccessToken.mockReset();
});

describe('the class list', () => {
    const ofA = { groupId: 'a1', schemaVersion: 2 };
    const ofB = { groupId: 'b1', schemaVersion: 2 };

    test.each([
        ['answer', (d) => d.resolve({ groups: [ofB] })],
        ['empty answer', (d) => d.resolve({ groups: [] })],
        ['failure', (d) => d.reject(apiError(500))],
    ])('stays when the %s of the reading right after the login of B comes late', async (_name, settle) => {
        const slow = later();
        classroomAPI.listGroups.mockImplementation((t) =>
            t === B ? slow.promise : Promise.resolve({ groups: [ofA] }),
        );
        const { result, switchToA } = renderFor(useTeacherGroups, B);
        await switchToA();
        await act(async () => settle(slow));
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groupsKnown).toBe(true);
        expect(result.current.groups).toEqual([ofA]);
        expect(classroomAPI.migrateGroups).not.toHaveBeenCalled();
    });

    test('stays when the reading asked for by the import screen of B comes late', async () => {
        const slow = later();
        classroomAPI.listGroups.mockImplementation(async (t) => ({ groups: [t === B ? ofB : ofA] }));
        const { result, switchToA } = renderFor(useTeacherGroups, B);
        await act(async () => {});
        classroomAPI.listGroups.mockImplementationOnce(() => slow.promise);
        act(() => {
            result.current.loadGroups();
        });
        await switchToA();
        await act(async () => slow.resolve({ groups: [ofB] }));
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groups).toEqual([ofA]);
    });

    test('stays when the login of the same teacher is renewed in the middle', async () => {
        const slow = later();
        classroomAPI.listGroups.mockImplementation((t) =>
            t === B ? slow.promise : Promise.resolve({ groups: [ofB] }),
        );
        const { result, logIn } = renderFor(useTeacherGroups, B);
        await logIn(B2);
        await act(async () => slow.resolve({ groups: [ofB] }));
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groupsKnown).toBe(true);
        expect(result.current.groups).toEqual([ofB]);
    });

    test('is not taken for read (no classes) while it is read again after an expired login is renewed', async () => {
        const slow = later();
        classroomAPI.listGroups.mockImplementation((t) => (t === B ? Promise.reject(apiError(401)) : slow.promise));
        const { result, logIn } = renderFor(useTeacherGroups, B);
        await logIn(B2);
        expect(result.current.groupsLoaded).toBe(false);
        await act(async () => slow.resolve({ groups: [ofB] }));
        expect(result.current.groupsLoaded).toBe(true);
    });

    test('is not waited for when both readings of a renewed login fail, the older one last', async () => {
        const slow = later();
        classroomAPI.listGroups.mockImplementation((t) => (t === B ? slow.promise : Promise.reject(apiError(500))));
        const { result, logIn } = renderFor(useTeacherGroups, B);
        await logIn(B2);
        await act(async () => slow.reject(apiError(500)));
        expect(result.current.groupsLoaded).toBe(true);
        expect(result.current.groupsKnown).toBe(false);
    });

    test('does not show the classes of B when those of A cannot be read', async () => {
        classroomAPI.listGroups.mockResolvedValueOnce({ groups: [ofB] }).mockRejectedValue(apiError(500));
        const { result, logIn } = renderFor(useTeacherGroups, B);
        await act(async () => {});
        act(() => result.current.handleSelectGroup(ofB));
        await logIn(null);
        act(() => result.current.resetGroups());
        await logIn(A);
        expect(result.current.groups).toEqual([]);
        expect(result.current.selectedGroup).toBeNull();
    });

    test('a class B made does not open for A', async () => {
        const slow = later();
        classroomAPI.listGroups.mockResolvedValue({ groups: [ofA] });
        classroomAPI.createGroup.mockReturnValue(slow.promise);
        const { result, props, switchToA } = renderFor(useTeacherGroups, B);
        await act(async () => {});
        act(() => {
            result.current.handleCreateClassWithAssignment({ name: '技術', year: 2026 });
        });
        await switchToA();
        await act(async () => slow.resolve(ofB));
        expect(result.current.selectedGroup).toBeNull();
        expect(props.setPhase).not.toHaveBeenCalled();
    });
});

describe('the assignments', () => {
    const ofA = { classroomId: 'a1' };
    const ofB = { classroomId: 'b1' };

    test.each([
        ['answer', (d) => d.resolve({ classrooms: [ofB, { classroomId: 'b2', status: 'archived' }] })],
        ['failure', (d) => d.reject(apiError(500))],
    ])('stay when the %s of B comes late', async (_name, settle) => {
        const slow = later();
        classroomAPI.listClassrooms.mockImplementation((t) =>
            t === B ? slow.promise : Promise.resolve({ classrooms: [ofA] }),
        );
        const { result, props, switchToA } = renderFor(useTeacherClassrooms, B);
        await switchToA();
        await act(async () => settle(slow));
        expect(result.current.classroomsLoaded).toBe(true);
        expect(result.current.classroomsListed).toBe(true);
        expect(result.current.classrooms).toEqual([ofA]);
        expect(result.current.archivedClassrooms).toEqual([]);
        expect(props.showError).not.toHaveBeenCalled();
    });

    test('stay when the login of the same teacher is renewed in the middle', async () => {
        const slow = later();
        classroomAPI.listClassrooms.mockImplementation((t) =>
            t === B ? slow.promise : Promise.resolve({ classrooms: [ofB] }),
        );
        const { result, logIn } = renderFor(useTeacherClassrooms, B);
        await logIn(B2);
        await act(async () => slow.resolve({ classrooms: [ofB] }));
        expect(result.current.classroomsLoaded).toBe(true);
        expect(result.current.classroomsListed).toBe(true);
    });

    test('an assignment B pressed does not open for A, but opens when only the login was renewed', async () => {
        for (const next of [A, B2]) {
            const slow = later();
            classroomAPI.getClassroom.mockReturnValue(slow.promise);
            const { result, props, logIn, switchToA } = renderFor(useTeacherClassrooms, B);
            await act(async () => {});
            act(() => {
                result.current.handleSelectClassroom('b1');
            });
            await (next === A ? switchToA() : logIn(next));
            await act(async () => slow.resolve(ofB));
            expect(result.current.selectedClassroom).toEqual(next === A ? null : ofB);
            expect(props.setPhase.mock.calls).toEqual(next === A ? [] : [['teacher-class-detail']]);
        }
    });

    test('the description B opened does not come into the editor of A', async () => {
        const slow = later();
        classroomAPI.getAssignment.mockImplementation((t) => (t === B ? slow.promise : Promise.resolve({})));
        const over = { phase: 'teacher-class-detail', selectedClassroom: ofB };
        const { result, props, switchToA } = renderFor(useTeacherAssignment, B, over);
        await switchToA();
        await act(async () => slow.resolve({ assignment: { pages: [{ text: 'B の説明' }] } }));
        expect(result.current.editorPages).not.toEqual([expect.objectContaining({ text: 'B の説明' })]);
        expect(props.showError).not.toHaveBeenCalled();
    });
});

describe('what B did to an assignment', () => {
    // Both teachers manage the assignment, so its id does not tell whose answer it is.
    const shared = { classroomId: 'c1', assignmentName: '課題', coTeacherEmails: [], studentCount: 40 };

    test.each([
        ['archiving it', 'deleteClassroom', (r) => r.handleDeleteClassroom('c1')],
        ['its new name', 'updateClassroom', (r) => r.handleUpdateAssignmentName('B の名前')],
        ['its topic', 'updateClassroom', (r) => r.handleUpdateAssignmentMeta('c1', { topic: 'B' })],
        ['its seats', 'updateClassroom', (r) => r.handleUpdateStudentCount(1)],
        ['a teacher added', 'addCoTeacher', (r) => r.handleAddCoTeacher('b@example.com')],
        ['a teacher removed', 'removeCoTeacher', (r) => r.handleRemoveCoTeacher('b@example.com')],
        ['a member removed', 'deleteMember', (r) => r.handleDeleteMember('seat-04')],
        ['a request approved', 'approveKickRequest', (r) => r.handleApproveKickRequest('r1')],
    ])('does not change the screen of A when the answer comes late: %s', async (_name, api, press) => {
        const slow = later();
        classroomAPI[api].mockReturnValue(slow.promise);
        classroomAPI.listClassrooms.mockResolvedValue({ classrooms: [shared] });
        const { result, switchToA } = renderFor(useTeacherClassrooms, B);
        await act(async () => {});
        act(() => result.current.setSelectedClassroom(shared));
        act(() => {
            press(result.current);
        });
        await switchToA();
        const members = [{ memberId: 'seat-04' }];
        act(() => {
            result.current.setSelectedClassroom(shared);
            result.current.setMembers(members);
            result.current.handleSelectMember('seat-04');
        });
        await act(async () => slow.resolve({ coTeacherEmails: ['b@example.com'] }));
        expect(result.current.selectedClassroom).toBe(shared);
        expect(result.current.classrooms).toEqual([shared]);
        expect(result.current.members).toBe(members);
        expect(result.current.selectedMember).toBe('seat-04');
    });
});

describe('opening a work of a student', () => {
    test('a work B pressed does not come into the editor of A', async () => {
        const slow = later();
        const fetchBefore = global.fetch;
        global.fetch = jest.fn(() => slow.promise);
        const over = { dispatch: jest.fn(), members: [], vm: { loadProject: jest.fn(async () => {}) } };
        const { result, props, switchToA } = renderFor(useTeacherSubmissions, B, over);
        act(() => {
            result.current.handleOpenSubmission('https://example.com/work.sb3');
        });
        await switchToA();
        await act(async () => slow.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
        global.fetch = fetchBefore;
        expect(props.vm.loadProject).not.toHaveBeenCalled();
        expect(props.dispatch).not.toHaveBeenCalled();
        expect(props.showError).not.toHaveBeenCalled();
    });
});

describe('the import from Google Classroom', () => {
    const course = { courseId: 'c1' };

    test.each([
        ['answer', (d) => d.resolve({ courses: [course] })],
        ['failure', (d) => d.reject(apiError(500))],
    ])('does not show the %s of B to A', async (_name, settle) => {
        const slow = later();
        classroomAPI.listGoogleCourses.mockReturnValue(slow.promise);
        const { result, props, switchToA } = renderFor(useGoogleClassroom, B);
        await act(async () => {
            result.current.handleLoadGoogleCourses();
        });
        await switchToA();
        act(() => result.current.handleShowGoogleCourses());
        await act(async () => settle(slow));
        expect(result.current.googleCourses).toEqual([]);
        expect(result.current.googleCoursesStatus).toBe('idle');
        expect(props.showError).not.toHaveBeenCalled();
        expect(props.loadGroups).not.toHaveBeenCalled();
    });

    test('a permission B gives after A logged in is not used', async () => {
        const slow = later();
        requestClassroomAccessToken.mockReturnValue(slow.promise);
        const { result, switchToA } = renderFor(useGoogleClassroom, B);
        act(() => {
            result.current.handleLoadGoogleCourses();
        });
        await switchToA();
        await act(async () => slow.resolve('google-token-of-b'));
        expect(classroomAPI.listGoogleCourses).not.toHaveBeenCalled();
        expect(clearClassroomAccessToken).toHaveBeenCalled();
    });

    test.each([
        [
            'checking the course',
            (r) => r.handleVerifyGoogleCourseAccess({ groupId: 'g1', googleClassroomCourseId: 'c1' }),
        ],
        ['posting an assignment', (r) => r.handlePostAssignment('題', '')],
    ])('a permission B gives for %s after A logged in is not used', async (_name, press) => {
        const slow = later();
        requestClassroomAccessToken.mockReturnValue(slow.promise);
        const over = { selectedClassroom: { classroomId: 'b1', joinCode: 'ABC' } };
        const { result, props, switchToA } = renderFor(useGoogleClassroom, B, over);
        act(() => {
            press(result.current);
        });
        await switchToA();
        await act(async () => slow.resolve('google-token-of-b'));
        expect(classroomAPI.getGoogleCourseAccess).not.toHaveBeenCalled();
        expect(classroomAPI.postGoogleAssignment).not.toHaveBeenCalled();
        expect(clearClassroomAccessToken).toHaveBeenCalled();
        expect(result.current.googleCourseAccess).toBeNull();
        expect(props.showError).not.toHaveBeenCalled();
    });

    test('forgets the Google permission and the classes of B', async () => {
        classroomAPI.listGoogleCourses.mockResolvedValue({ courses: [course] });
        const { result } = renderFor(useGoogleClassroom, B);
        await act(async () => {
            await result.current.handleLoadGoogleCourses();
        });
        expect(result.current.googleCourses).toEqual([course]);
        act(() => result.current.resetGoogle());
        expect(result.current.googleCourses).toEqual([]);
        expect(result.current.googleCoursesStatus).toBe('idle');
        expect(clearClassroomAccessToken).toHaveBeenCalled();
    });
});

describe('the shared assignments', () => {
    test('what B opened or failed to open does not come out for A', async () => {
        const slow = later();
        const slowList = later();
        classroomAPI.getSharedAssignment.mockReturnValue(slow.promise);
        classroomAPI.listSharedAssignments.mockReturnValue(slowList.promise);
        const { result, props, switchToA } = renderFor(useSharedAssignments, B);
        act(() => {
            result.current.handleOpenCatalogMine();
            result.current.handleOpenSharedDetail('s1');
        });
        await switchToA();
        await act(async () => {
            slow.resolve({ sharedId: 's1' });
            slowList.reject(apiError(500));
        });
        expect(result.current.sharedDetail).toBeNull();
        expect(props.showError).not.toHaveBeenCalled();
    });

    test.each([
        ['the 合言葉 of what B shared', 'shareAssignment', (r) => r.handleShareAssignment({}), 'lastShared', null],
        ['an import of B', 'importSharedAssignment', (r) => r.handleImportShared('s1', 'g1'), 'lastImported', null],
        [
            'an import of B by 合言葉',
            'importSharedByPasscode',
            (r) => r.handleImportByPasscode('pass', 'g1'),
            'lastImported',
            null,
        ],
        [
            'a post B took back',
            'unlistSharedAssignment',
            (r) => r.handleSetSharedStatus('s1', 'unlisted', 'B'),
            'sharedStatusChanged',
            null,
        ],
        ['a report of B', 'reportSharedAssignment', (r) => r.handleReportShared('s1', 'x'), 'reportSent', false],
    ])('%s does not come out for A', async (_name, api, press, key, none) => {
        const slow = later();
        classroomAPI[api].mockReturnValue(slow.promise);
        const { result, switchToA } = renderFor(useSharedAssignments, B);
        act(() => {
            press(result.current);
        });
        await switchToA();
        await act(async () => slow.resolve({ passcode: 'pass-of-b' }));
        expect(result.current[key]).toEqual(none);
    });
});
