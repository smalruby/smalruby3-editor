/* eslint-env jest */
import {
    forgetStudentView,
    peekStudentView,
    rememberReflectionIndex,
    rememberStudentView,
    studentViewToRemember,
} from '../../../src/lib/classroom-student-view-memory.js';

const session = { sessionToken: 'tok1', classroomId: 'a1' };

const view = (extra = {}) => ({
    sessionToken: 'tok1',
    classroomId: 'a1',
    phase: 'student-class-assignments',
    assignmentReopened: false,
    classAssignments: { assignments: [] },
    classAssignmentsBackPhase: 'student-status',
    reflection: { data: { assignments: [] }, isLoading: false, error: null },
    reflectionIndex: 2,
    ...extra,
});

describe('classroom student view memory (#4271)', () => {
    beforeEach(() => forgetStudentView());

    test('keeps the list with the reflection open, for the same session', () => {
        expect(studentViewToRemember(view())).toEqual(view());
    });

    test('keeps nothing on the other screens (the welcome back screen and the rest start as before)', () => {
        expect(studentViewToRemember(view({ phase: 'student-status' }))).toBeNull();
        expect(studentViewToRemember(view({ phase: 'student-submit-confirm' }))).toBeNull();
        expect(studentViewToRemember(view({ sessionToken: null }))).toBeNull();
    });

    test('peek gives back what was kept for the same session and assignment, without dropping it', () => {
        rememberStudentView(view());
        expect(peekStudentView(session)).toEqual(view());
        // 描画を 2 回呼ぶ（StrictMode）ことがあるので、読んでも消さない
        expect(peekStudentView(session)).toEqual(view());
    });

    test('peek gives nothing for another session or another assignment', () => {
        rememberStudentView(view());
        expect(peekStudentView({ sessionToken: 'tok2', classroomId: 'a1' })).toBeNull();
        expect(peekStudentView({ sessionToken: 'tok1', classroomId: 'a2' })).toBeNull();
        expect(peekStudentView(null)).toBeNull();
    });

    test('the slide seen is changed in what was kept, and nothing is kept by it alone', () => {
        rememberReflectionIndex(1);
        expect(peekStudentView(session)).toBeNull();
        rememberStudentView(view());
        rememberReflectionIndex(0);
        expect(peekStudentView(session).reflectionIndex).toBe(0);
    });

    test('remembering nothing or forgetting drops what was kept', () => {
        rememberStudentView(view());
        rememberStudentView(null);
        expect(peekStudentView(session)).toBeNull();
        rememberStudentView(view());
        forgetStudentView();
        expect(peekStudentView(session)).toBeNull();
    });
});
