/* eslint-env jest */
import {
    currentAssignmentFor,
    currentEmptyReason,
    isAssignmentExpired,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
    nextLessonFor,
    reviewItems,
    undecidedLessonCountFor,
} from '../../../src/lib/classroom-class-list-summary.js';

const DAY = 24 * 60 * 60 * 1000;
// Local noon, so the date keys do not depend on the time zone of the test machine.
const NOW = new Date(2026, 10, 15, 12, 0, 0).getTime();
const at = (days) => new Date(NOW + days * DAY).toISOString();

describe('lessonDateKey in Japan time', () => {
    const TZ = 'Asia/Tokyo';

    test('reads a UTC ISO time as the local date, not its first 10 characters', () => {
        // 2026-11-05 08:00 in Japan is still 2026-11-04 in UTC.
        expect(lessonDateKey({ sortDate: '2026-11-04T23:00:00.000Z' }, TZ)).toBe('2026-11-05');
        expect(lessonDateKey({ createdAt: '2026-11-04T14:59:59.000Z' }, TZ)).toBe('2026-11-04');
        expect(localDateKey(Date.parse('2026-11-04T15:00:00.000Z'), TZ)).toBe('2026-11-05');
    });

    test('keeps a date-only value as it is', () => {
        expect(lessonDateKey({ sortDate: '2026-11-05' }, TZ)).toBe('2026-11-05');
        expect(lessonDateKey({})).toBeNull();
        expect(lessonDateKey({ sortDate: 'not a date' })).toBeNull();
    });

    test('uses the local time zone when none is given', () => {
        const ms = new Date(2026, 10, 5, 8, 0, 0).getTime();
        expect(lessonDateKey({ sortDate: new Date(ms).toISOString() })).toBe('2026-11-05');
    });
});

describe('nextLessonFor', () => {
    test('picks the nearest lesson date from today on', () => {
        const classrooms = [
            { classroomId: 'a', groupId: 'g1', assignmentName: 'past', sortDate: at(-1) },
            { classroomId: 'b', groupId: 'g1', assignmentName: 'later', sortDate: at(5) },
            { classroomId: 'c', groupId: 'g1', assignmentName: 'today', sortDate: at(0) },
            { classroomId: 'd', groupId: 'g2', assignmentName: 'other class', sortDate: at(0) },
        ];
        const next = nextLessonFor(classrooms, 'g1', NOW);
        expect(next.classroom.classroomId).toBe('c');
        expect(next.date).toBe(localDateKey(NOW));
    });

    test('falls back to the creation date and returns null when nothing is ahead', () => {
        expect(
            nextLessonFor([{ classroomId: 'a', groupId: 'g1', createdAt: at(2) }], 'g1', NOW).classroom.classroomId,
        ).toBe('a');
        expect(nextLessonFor([{ classroomId: 'a', groupId: 'g1', sortDate: at(-3) }], 'g1', NOW)).toBeNull();
        expect(nextLessonFor([], 'g1', NOW)).toBeNull();
    });
});

describe('reviewItems', () => {
    const groups = [
        { groupId: 'g1', status: 'active' },
        { groupId: 'g2', status: 'archived' },
    ];

    test('lists the active classes’ assignments with submissions not returned, newest lesson first', () => {
        const classrooms = [
            { classroomId: 'old', groupId: 'g1', sortDate: at(-20), unreturnedCount: 3 },
            { classroomId: 'none', groupId: 'g1', sortDate: at(-1), unreturnedCount: 0 },
            { classroomId: 'new', groupId: 'g1', sortDate: at(-1), unreturnedCount: 12 },
            // Assignments of an archived class are left out (and need no count).
            { classroomId: 'archived-class', groupId: 'g2', sortDate: at(-1) },
            { classroomId: 'archived', groupId: 'g1', status: 'archived', sortDate: at(-1) },
        ];
        const items = reviewItems(classrooms, groups);
        expect(items.map((x) => x.classroom.classroomId)).toEqual(['new', 'old']);
        expect(items[0]).toEqual(expect.objectContaining({ count: 12, group: groups[0] }));
    });

    test('returns an empty list when every count is there and zero', () => {
        expect(reviewItems([{ classroomId: 'a', groupId: 'g1', unreturnedCount: 0 }], groups)).toEqual([]);
    });

    test('leaves out assignments without a count (lessons, older assignments)', () => {
        const items = reviewItems(
            [
                { classroomId: 'a', groupId: 'g1', unreturnedCount: 2 },
                { classroomId: 'lesson', groupId: 'g1' },
            ],
            groups,
        );
        expect(items.map((x) => x.classroom.classroomId)).toEqual(['a']);
    });

    test('returns null when no assignment has a count (older API) or there is no assignment', () => {
        expect(reviewItems([{ classroomId: 'a', groupId: 'g1' }], groups)).toBeNull();
        expect(reviewItems([], groups)).toBeNull();
        expect(reviewItems([{ classroomId: 'a', groupId: 'g2', unreturnedCount: 1 }], groups)).toBeNull();
    });

    test('does not say "none" while some assignments have no count', () => {
        expect(
            reviewItems(
                [
                    { classroomId: 'a', groupId: 'g1', unreturnedCount: 0 },
                    { classroomId: 'lesson', groupId: 'g1' },
                ],
                groups,
            ),
        ).toBeNull();
    });
});

describe('currentAssignmentFor (the stream card, #1960)', () => {
    const c = (id, days, over = {}) => ({
        classroomId: id,
        groupId: 'g1',
        assignmentName: id,
        sortDate: at(days),
        ...over,
    });

    test('a lesson today wins over closer-looking ones', () => {
        const current = currentAssignmentFor([c('past', -1), c('today', 0), c('next', 1)], NOW);
        expect(current.classroom.classroomId).toBe('today');
        expect(current.isToday).toBe(true);
        expect(current.date).toBe(localDateKey(NOW));
    });

    test('without a lesson today, the nearest lesson date (an upcoming one on a tie)', () => {
        expect(currentAssignmentFor([c('past', -3), c('next', 5)], NOW).classroom.classroomId).toBe('past');
        const tie = currentAssignmentFor([c('past', -2), c('next', 2)], NOW);
        expect(tie.classroom.classroomId).toBe('next');
        expect(tie.isToday).toBe(false);
    });

    test('the same day goes by name; archived and dateless assignments are left out', () => {
        expect(currentAssignmentFor([c('b', 0), c('a', 0)], NOW).classroom.classroomId).toBe('a');
        expect(
            currentAssignmentFor([c('gone', 0, { status: 'archived' }), { classroomId: 'x', groupId: 'g1' }], NOW),
        ).toBeNull();
        expect(currentAssignmentFor([], NOW)).toBeNull();
    });

    test('the same day goes by the session number first, then by name (#3920)', () => {
        const numberOf = { b3: 3, a5: 5 };
        // 名前順なら a5 が先だが、第何時の小さい b3 を選ぶ。
        const current = currentAssignmentFor([c('a5', 0), c('b3', 0)], NOW, { numberOf });
        expect(current.classroom.classroomId).toBe('b3');
        expect(current.isToday).toBe(true);
        // 第何時が分からない課題は、番号のある課題の後ろ。分からないもの同士は名前順。
        expect(
            currentAssignmentFor([c('a', 0), c('z4', 0)], NOW, { numberOf: { z4: 4 } }).classroom.classroomId,
        ).toBe('z4');
        expect(currentAssignmentFor([c('y', 0), c('x', 0)], NOW, { numberOf: {} }).classroom.classroomId).toBe('x');
        // 日数の差のほうが先に効く（第何時は同じ日のときだけの決め手）。
        expect(
            currentAssignmentFor([c('near9', 1), c('far1', 3)], NOW, { numberOf: { near9: 9, far1: 1 } }).classroom
                .classroomId,
        ).toBe('near9');
    });

    test('counts the day in Japan time: a morning lesson stored as UTC is still today', () => {
        // Stored as local midnight (the date input) → the day before in UTC.
        const midnight = new Date(2026, 10, 15, 0, 0, 0).toISOString();
        const current = currentAssignmentFor([{ classroomId: 'm', sortDate: midnight }, c('next', 1)], NOW);
        expect(current.classroom.classroomId).toBe('m');
        expect(current.isToday).toBe(true);
    });
});

describe('lesson dates left undecided (#3470)', () => {
    const undecided = (id, over = {}) => ({
        classroomId: id,
        groupId: 'g1',
        assignmentName: id,
        sortDate: at(0),
        lessonDateUndecided: true,
        ...over,
    });

    test('an undecided assignment has no lesson date', () => {
        expect(isLessonDateUndecided(undecided('u'))).toBe(true);
        expect(isLessonDateUndecided({ sortDate: at(0) })).toBe(false);
        expect(isLessonDateUndecided({ lessonDateUndecided: false })).toBe(false);
        expect(isLessonDateUndecided(null)).toBe(false);
        expect(lessonDateKey(undecided('u'))).toBeNull();
    });

    test('is not the next lesson nor the current assignment', () => {
        const dated = { classroomId: 'd', groupId: 'g1', assignmentName: 'd', sortDate: at(3) };
        expect(nextLessonFor([undecided('u'), dated], 'g1', NOW).classroom.classroomId).toBe('d');
        expect(nextLessonFor([undecided('u')], 'g1', NOW)).toBeNull();
        expect(currentAssignmentFor([undecided('u'), dated], NOW).classroom.classroomId).toBe('d');
        expect(currentAssignmentFor([undecided('u')], NOW)).toBeNull();
    });

    test('counts the undecided assignments of the class (active only)', () => {
        expect(
            undecidedLessonCountFor(
                [
                    undecided('a'),
                    undecided('b'),
                    undecided('c', { groupId: 'g2' }),
                    undecided('d', { status: 'archived' }),
                    { classroomId: 'e', groupId: 'g1', sortDate: at(0) },
                ],
                'g1',
            ),
        ).toBe(2);
        expect(undecidedLessonCountFor(null, 'g1')).toBe(0);
    });

    test('does not count an undecided assignment whose keeping time is over (#4139)', () => {
        const list = [undecided('a', { expiresAt: at(-1) }), undecided('b', { expiresAt: at(30) }), undecided('c')];
        expect(undecidedLessonCountFor(list, 'g1', NOW)).toBe(2);
        expect(undecidedLessonCountFor([undecided('a', { expiresAt: at(-1) })], 'g1', NOW)).toBe(0);
    });
});

describe('isAssignmentExpired (#3875)', () => {
    test('is expired when expiresAt is before now, like the server isLiveAssignment', () => {
        expect(isAssignmentExpired({ expiresAt: at(-1) }, NOW)).toBe(true);
        expect(isAssignmentExpired({ expiresAt: new Date(NOW - 1).toISOString() }, NOW)).toBe(true);
    });

    test('is not expired at or after now, without expiresAt, or with a broken value', () => {
        expect(isAssignmentExpired({ expiresAt: new Date(NOW).toISOString() }, NOW)).toBe(false);
        expect(isAssignmentExpired({ expiresAt: at(1) }, NOW)).toBe(false);
        expect(isAssignmentExpired({ expiresAt: null }, NOW)).toBe(false);
        expect(isAssignmentExpired({}, NOW)).toBe(false);
        expect(isAssignmentExpired({ expiresAt: 'not a date' }, NOW)).toBe(false);
        expect(isAssignmentExpired(null, NOW)).toBe(false);
    });
});

describe('currentAssignmentFor skips expired assignments (#3875)', () => {
    const c = (id, days, over = {}) => ({
        classroomId: id,
        groupId: 'g1',
        assignmentName: id,
        sortDate: at(days),
        expiresAt: at(30),
        ...over,
    });

    test('an expired assignment is not chosen even when its lesson date is today', () => {
        const current = currentAssignmentFor([c('cat', 0, { expiresAt: at(-0.25) }), c('second', 2)], NOW);
        expect(current.classroom.classroomId).toBe('second');
        expect(current.isToday).toBe(false);
    });

    test('a live assignment of today is chosen, the same as the student today assignment', () => {
        const current = currentAssignmentFor([c('cat', 0, { expiresAt: at(-1) }), c('live', 0)], NOW);
        expect(current.classroom.classroomId).toBe('live');
        expect(current.isToday).toBe(true);
    });

    test('returns null when every assignment has expired', () => {
        expect(currentAssignmentFor([c('cat', 0, { expiresAt: at(-1) })], NOW)).toBeNull();
    });
});

describe('currentEmptyReason (#3918)', () => {
    const a = (id, over = {}) => ({ classroomId: id, groupId: 'g1', assignmentName: id, sortDate: at(0), ...over });

    test('no assignments at all is "none"', () => {
        expect(currentEmptyReason([], NOW)).toBe('none');
        expect(currentEmptyReason(null, NOW)).toBe('none');
        expect(currentEmptyReason([a('x', { status: 'archived', expiresAt: at(-1) })], NOW)).toBe('none');
    });

    test('only expired assignments is "expired", not "none"', () => {
        expect(currentEmptyReason([a('x', { expiresAt: at(-1) }), a('y', { expiresAt: at(-5) })], NOW)).toBe(
            'expired',
        );
        // An undecided one whose keeping time is over is still expired.
        expect(currentEmptyReason([a('u', { lessonDateUndecided: true, expiresAt: at(-1) })], NOW)).toBe('expired');
    });

    test('an undecided assignment still kept wins over the expired ones', () => {
        expect(
            currentEmptyReason(
                [a('x', { expiresAt: at(-1) }), a('u', { lessonDateUndecided: true, expiresAt: at(30) })],
                NOW,
            ),
        ).toBe('undecided');
        expect(currentEmptyReason([a('u', { lessonDateUndecided: true })], NOW)).toBe('undecided');
    });

    // 日付の読めない課題には［今日にする］が無いので、未定（undecided）と分ける（#4194）。
    test('an assignment still kept without a readable date is "unscheduled", not "none" (#4139・#4194)', () => {
        const noDate = (id, over = {}) => ({ classroomId: id, groupId: 'g1', assignmentName: id, ...over });
        expect(currentEmptyReason([noDate('n')], NOW)).toBe('unscheduled');
        expect(currentEmptyReason([noDate('n', { expiresAt: at(30) })], NOW)).toBe('unscheduled');
        expect(currentEmptyReason([noDate('n', { sortDate: 'not a date' })], NOW)).toBe('unscheduled');
    });

    test('an unreadable assignment mixed with expired ones is "unscheduled", not "expired" (#4139・#4194)', () => {
        const noDate = { classroomId: 'n', groupId: 'g1', assignmentName: 'n', expiresAt: at(30) };
        expect(currentEmptyReason([a('x', { expiresAt: at(-1) }), noDate], NOW)).toBe('unscheduled');
    });

    test('an undecided assignment still kept wins over an unreadable one (#4194)', () => {
        const noDate = { classroomId: 'n', groupId: 'g1', assignmentName: 'n', expiresAt: at(30) };
        expect(currentEmptyReason([noDate, a('u', { lessonDateUndecided: true })], NOW)).toBe('undecided');
        expect(
            currentEmptyReason([a('x', { expiresAt: at(-1) }), noDate, a('u', { lessonDateUndecided: true })], NOW),
        ).toBe('undecided');
        // An expired undecided one does not count: only the unreadable one is left.
        expect(currentEmptyReason([noDate, a('u', { lessonDateUndecided: true, expiresAt: at(-1) })], NOW)).toBe(
            'unscheduled',
        );
    });

    test('an expired assignment without a readable date is still "expired" (#4139)', () => {
        const noDate = { classroomId: 'n', groupId: 'g1', assignmentName: 'n', expiresAt: at(-1) };
        expect(currentEmptyReason([noDate], NOW)).toBe('expired');
    });
});
