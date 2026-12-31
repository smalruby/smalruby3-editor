import {
    menuLessonsProps,
    mergeMenuLessonsProps,
    openLessonsLibraryAtCourse,
    openMenuLessonsLibrary,
} from '../../../../src/lib/lessons/open-lessons-library';
import { focusLessonsLibrary, lessonModeInitialState } from '../../../../src/reducers/lesson-mode';
import { openLessonsLibrary } from '../../../../src/reducers/modals';

const lesson = { courseId: 'kyou-kara-programmer', challengeIds: ['l1-c1', 'l1-c2'] };

const stateWith = ({ classroom = null, challengeId = null } = {}) => ({
    scratchGui: {
        classroom,
        lessonMode: { ...lessonModeInitialState, challengeId },
    },
});

const studentInLesson = { role: 'student', sessionToken: 'dummy-session', studentLesson: lesson };

const types = (dispatch) => dispatch.mock.calls.map(([action]) => action.type);

describe('menuLessonsProps (#3311)', () => {
    test('is assignment only while a student is in an assignment with a lesson', () => {
        expect(menuLessonsProps(stateWith({ classroom: studentInLesson, challengeId: 'l1-c1' }))).toEqual({
            lessonsAssignmentOnly: true,
            lessonsChallengeId: 'l1-c1',
        });
    });

    test('is assignment only after a reload (no challenge open)', () => {
        expect(menuLessonsProps(stateWith({ classroom: studentInLesson }))).toEqual({
            lessonsAssignmentOnly: true,
            lessonsChallengeId: null,
        });
    });

    test('is the whole course when not in a classroom', () => {
        expect(menuLessonsProps(stateWith({ challengeId: 'l1-c1' }))).toEqual({
            lessonsAssignmentOnly: false,
            lessonsChallengeId: 'l1-c1',
        });
    });

    test('is the whole course when the assignment has no lesson', () => {
        const classroom = { role: 'student', sessionToken: 'dummy-session', studentLesson: null };
        expect(menuLessonsProps(stateWith({ classroom })).lessonsAssignmentOnly).toBe(false);
    });

    test('is the whole course for a teacher', () => {
        const classroom = { role: 'teacher', sessionToken: 'dummy-session', studentLesson: lesson };
        expect(menuLessonsProps(stateWith({ classroom })).lessonsAssignmentOnly).toBe(false);
    });
});

describe('openMenuLessonsLibrary (#3311)', () => {
    test('opens only the assignment challenges while in an assignment with a lesson', () => {
        const dispatch = jest.fn();
        openMenuLessonsLibrary(dispatch, { assignmentOnly: true, challengeId: 'l1-c1' });
        const actions = dispatch.mock.calls.map(([action]) => action);
        expect(actions).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ type: 'scratch-gui/tutorial-onboarding/MARK_TUTORIAL_SEEN' }),
                expect.objectContaining({
                    type: 'scratch-gui/lesson-mode/SET_LIBRARY_ASSIGNMENT_ONLY',
                    assignmentOnly: true,
                }),
                expect.objectContaining({
                    type: 'scratch-gui/lesson-mode/FOCUS_LESSONS_LIBRARY',
                    challengeId: 'l1-c1',
                }),
                expect.objectContaining({ type: 'scratch-gui/modals/OPEN_MODAL', modal: 'lessonsLibrary' }),
            ]),
        );
    });

    test('opens only the assignment challenges without focus after a reload', () => {
        const dispatch = jest.fn();
        openMenuLessonsLibrary(dispatch, { assignmentOnly: true, challengeId: null });
        expect(types(dispatch)).toContain('scratch-gui/lesson-mode/SET_LIBRARY_ASSIGNMENT_ONLY');
        expect(types(dispatch)).not.toContain('scratch-gui/lesson-mode/FOCUS_LESSONS_LIBRARY');
        expect(types(dispatch)).toContain('scratch-gui/modals/OPEN_MODAL');
    });

    test('opens the whole course otherwise (as before)', () => {
        const dispatch = jest.fn();
        openMenuLessonsLibrary(dispatch, { assignmentOnly: false, challengeId: 'l1-c1' });
        expect(types(dispatch)).toEqual([
            'scratch-gui/tutorial-onboarding/MARK_TUTORIAL_SEEN',
            'scratch-gui/modals/OPEN_MODAL',
        ]);
    });
});

describe('mergeMenuLessonsProps (#3311)', () => {
    test('binds the lessons opener to the state and does not pass the state props on', () => {
        const onOpenLessonsLibrary = jest.fn();
        const merged = mergeMenuLessonsProps(
            { lessonsAssignmentOnly: true, lessonsChallengeId: 'l1-c1', other: 1 },
            { onOpenLessonsLibrary, onOther: 'x' },
            { own: 2 },
        );
        expect(merged).not.toHaveProperty('lessonsAssignmentOnly');
        expect(merged).not.toHaveProperty('lessonsChallengeId');
        expect(merged).toEqual(expect.objectContaining({ other: 1, onOther: 'x', own: 2 }));
        merged.onOpenLessonsLibrary({ type: 'click' });
        expect(onOpenLessonsLibrary).toHaveBeenCalledWith({ assignmentOnly: true, challengeId: 'l1-c1' });
    });

    test('lets own props override (used to mock in tests)', () => {
        const own = jest.fn();
        const merged = mergeMenuLessonsProps(
            { lessonsAssignmentOnly: false, lessonsChallengeId: null },
            { onOpenLessonsLibrary: jest.fn() },
            { onOpenLessonsLibrary: own },
        );
        expect(merged.onOpenLessonsLibrary).toBe(own);
    });
});

describe('openLessonsLibraryAtCourse', () => {
    test('opens the library at the heading of the course', () => {
        const dispatch = jest.fn();
        openLessonsLibraryAtCourse(dispatch, 'trace-table');
        const actions = dispatch.mock.calls.map(([action]) => action);
        expect(actions[0]).toEqual(focusLessonsLibrary('trace-table-l1-table', 'course'));
        expect(actions[1]).toEqual(openLessonsLibrary());
    });

    test('an unknown course just opens the library', () => {
        const dispatch = jest.fn();
        openLessonsLibraryAtCourse(dispatch, 'no-such-course');
        expect(dispatch.mock.calls.map(([action]) => action)).toEqual([openLessonsLibrary()]);
    });
});
