import { hasReadAssignment, markAssignmentRead, readWaitSeconds } from '../../../src/lib/classroom-read-wait.js';

describe('readWaitSeconds', () => {
    test('a short or empty page waits 2 s', () => {
        expect(readWaitSeconds({ textLength: 0 })).toBe(2);
        expect(readWaitSeconds({ textLength: 49 })).toBe(2);
        expect(readWaitSeconds()).toBe(2);
    });

    test('one more second every 50 characters', () => {
        expect(readWaitSeconds({ textLength: 50 })).toBe(3);
        expect(readWaitSeconds({ textLength: 120 })).toBe(4);
    });

    test('at most 5 s', () => {
        expect(readWaitSeconds({ textLength: 150 })).toBe(5);
        expect(readWaitSeconds({ textLength: 10000 })).toBe(5);
    });

    test('after paging through earlier pages the last page waits about half (1–3 s)', () => {
        expect(readWaitSeconds({ textLength: 0, readEarlierPages: true })).toBe(1);
        expect(readWaitSeconds({ textLength: 60, readEarlierPages: true })).toBe(2);
        expect(readWaitSeconds({ textLength: 500, readEarlierPages: true })).toBe(3);
    });

    test('a bad length counts as empty', () => {
        expect(readWaitSeconds({ textLength: NaN })).toBe(2);
        expect(readWaitSeconds({ textLength: -10 })).toBe(2);
    });
});

describe('hasReadAssignment', () => {
    const FIRST = { classroomId: 'c-first', seatNumber: 3 };

    test('an assignment opened for the first time has not been read', () => {
        expect(hasReadAssignment(FIRST)).toBe(false);
        expect(hasReadAssignment()).toBe(false);
        expect(
            hasReadAssignment({
                ...FIRST,
                continueOptions: { current: null, previous: { assignmentName: '第1回' } },
                submissionStatus: null,
                lessonStatus: { cleared: false },
            }),
        ).toBe(false);
    });

    test.each([
        ['this seat has submitted it', { continueOptions: { current: { submittedAt: null }, previous: null } }],
        ['submitted, the project itself is gone', { submissionStatus: 'submitted' }],
        ['returned', { submissionStatus: 'returned' }],
        ['the lesson assignment is cleared', { lessonStatus: { cleared: true } }],
    ])('read: %s', (_name, input) => {
        expect(hasReadAssignment({ ...FIRST, ...input })).toBe(true);
    });

    test('once read here, the same seat of the same assignment does not wait again', () => {
        markAssignmentRead({ classroomId: 'c-read', seatNumber: 3 });
        expect(hasReadAssignment({ classroomId: 'c-read', seatNumber: 3 })).toBe(true);
        // another student on the same computer, another assignment
        expect(hasReadAssignment({ classroomId: 'c-read', seatNumber: 4 })).toBe(false);
        expect(hasReadAssignment({ classroomId: 'c-other', seatNumber: 3 })).toBe(false);
    });

    test('nothing is remembered without the assignment or the seat', () => {
        markAssignmentRead({ classroomId: null, seatNumber: 3 });
        markAssignmentRead({ classroomId: 'c-noseat', seatNumber: null });
        expect(hasReadAssignment({ classroomId: null, seatNumber: 3 })).toBe(false);
        expect(hasReadAssignment({ classroomId: 'c-noseat', seatNumber: null })).toBe(false);
    });
});
