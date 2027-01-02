/* eslint-env jest */
import { createdStandardRow, filledStandardRow } from '../../../src/lib/classroom-standard-create.js';

const creation = { standardSource: { id: 'a', version: '1.0.0' }, lesson: { courseId: 'chat' } };

describe('createdStandardRow (#6048)', () => {
    test('nothing is submitted yet: the not-returned count is 0', () => {
        expect(createdStandardRow({ classroomId: 'c1' }, creation)).toMatchObject({
            classroomId: 'c1',
            hasLesson: false,
            unreturnedCount: 0,
        });
    });

    test('keeps the count of the server when its answer has one', () => {
        expect(createdStandardRow({ classroomId: 'c1', unreturnedCount: 2 }, creation).unreturnedCount).toBe(2);
    });
});

describe('filledStandardRow (#6048)', () => {
    test('a lesson has no not-returned count, as in the list of the server', () => {
        const row = filledStandardRow({ classroomId: 'c1', unreturnedCount: 0 }, creation);
        expect(row).toEqual({ classroomId: 'c1', hasAssignment: true, hasLesson: true });
    });

    test('without a lesson the count stays, known or not', () => {
        const noLesson = { ...creation, lesson: null };
        expect(filledStandardRow({ unreturnedCount: 0 }, noLesson).unreturnedCount).toBe(0);
        expect(filledStandardRow({ classroomId: 'old' }, noLesson)).not.toHaveProperty('unreturnedCount');
    });
});
