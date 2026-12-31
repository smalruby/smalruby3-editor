/* eslint-env jest */
import { COURSES, findCourse } from '../../../../src/lib/lessons/courses';
import {
    HIGH_SCHOOL_COURSE_ID,
    isJuniorHighCourse,
    showHighSchoolInvite,
} from '../../../../src/lib/lessons/high-school-invite';
import { COMPLETED_ACTIONS } from '../../../../src/lib/lessons/lesson-progress';

const course = (from, to) => ({ id: 'c', audience: { grades: [from, to] } });

describe('isJuniorHighCourse', () => {
    test.each([
        [3, 9, true],
        [8, 8, true],
        [6, 7, true],
        [9, 12, true],
        [5, 12, true],
        [5, 6, false],
        [10, 10, false],
    ])('grades %i to %i: %s', (from, to, expected) => {
        expect(isJuniorHighCourse(course(from, to))).toBe(expected);
    });

    test('a course without an audience is not for junior high', () => {
        expect(isJuniorHighCourse({ id: 'c', audience: null })).toBe(false);
    });

    test('of the published courses, the high school ones are out and the technology ones are in', () => {
        const ids = COURSES.filter(isJuniorHighCourse).map((c) => c.id);
        expect(ids).toEqual(
            expect.arrayContaining(['kyou-kara-programmer', 'chat-wo-tsukurou', 'jidou-sensor-motor']),
        );
        expect(ids).not.toContain('trace-table');
        expect(ids).not.toContain('array-index');
        expect(ids).not.toContain('catch-game-wo-tsukurou');
    });
});

describe('showHighSchoolInvite', () => {
    const shown = {
        action: COMPLETED_ACTIONS.LIBRARY,
        course: course(7, 9),
        courseCompleted: true,
        inAssignment: false,
        locale: 'ja',
    };

    test('is shown when a junior high course is all done, in ja and ja-Hira', () => {
        expect(showHighSchoolInvite(shown)).toBe(true);
        expect(showHighSchoolInvite({ ...shown, locale: 'ja-Hira' })).toBe(true);
    });

    test.each([
        ['in the middle of a lesson', { action: COMPLETED_ACTIONS.NEXT }],
        ['when another lesson is left', { action: COMPLETED_ACTIONS.OTHER_LESSONS }],
        ['when an earlier lesson was skipped', { courseCompleted: false }],
        ['for an elementary school course', { course: course(5, 6) }],
        ['for a high school course', { course: course(10, 10) }],
        ['in an assignment of a class', { inAssignment: true }],
        ['in a language without the Japanese tab', { locale: 'en' }],
    ])('is not shown %s', (_name, change) => {
        expect(showHighSchoolInvite({ ...shown, ...change })).toBe(false);
    });
});

test('the invited course is a published one for high school', () => {
    expect(findCourse(HIGH_SCHOOL_COURSE_ID).audience.grades[0]).toBeGreaterThanOrEqual(10);
});
