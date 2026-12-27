/* eslint-env jest */
import {
    BOARD_SUMMARY_MAX,
    PRESENCE_COLOR_COUNT,
    boardSummaryTargets,
    nowCountsByAssignment,
    pinnedTodayAssignment,
    presenceGrid,
    presenceLegend,
    streamTodayAssignment,
} from '../../../src/lib/classroom-today-assignment.js';

const c = (id, over = {}) => ({
    classroomId: id,
    assignmentName: `課題${id}`,
    groupId: 'g1',
    status: 'active',
    sortDate: '2026-12-01',
    ...over,
});

describe('pinnedTodayAssignment', () => {
    test('returns the pinned active assignment of the class', () => {
        const classrooms = [c('a'), c('b')];
        expect(pinnedTodayAssignment({ groupId: 'g1', todayAssignmentId: 'b' }, classrooms)).toBe(classrooms[1]);
    });

    test('returns null when nothing is pinned', () => {
        expect(pinnedTodayAssignment({ groupId: 'g1', todayAssignmentId: null }, [c('a')])).toBeNull();
        expect(pinnedTodayAssignment({ groupId: 'g1' }, [c('a')])).toBeNull();
        expect(pinnedTodayAssignment(null, [c('a')])).toBeNull();
    });

    test('treats an archived, moved or missing assignment as not pinned', () => {
        const group = { groupId: 'g1', todayAssignmentId: 'a' };
        expect(pinnedTodayAssignment(group, [c('a', { status: 'archived' })])).toBeNull();
        expect(pinnedTodayAssignment(group, [c('a', { groupId: 'g2' })])).toBeNull();
        expect(pinnedTodayAssignment(group, [c('b')])).toBeNull();
    });
});

describe('streamTodayAssignment', () => {
    const now = Date.parse('2026-12-10T03:00:00Z');

    test('the pinned assignment comes first, marked as pinned', () => {
        const classrooms = [c('a', { sortDate: '2026-12-10' }), c('b', { sortDate: '2026-11-01' })];
        const result = streamTodayAssignment({ groupId: 'g1', todayAssignmentId: 'b' }, classrooms, now);
        expect(result.classroom.classroomId).toBe('b');
        expect(result.pinned).toBe(true);
        expect(result.date).toBe('2026-11-01');
    });

    test('without a pin, it falls back to the current assignment (not pinned)', () => {
        const classrooms = [c('a', { sortDate: '2026-12-10' }), c('b', { sortDate: '2026-11-01' })];
        const result = streamTodayAssignment({ groupId: 'g1' }, classrooms, now);
        expect(result.classroom.classroomId).toBe('a');
        expect(result.pinned).toBe(false);
    });

    test('without a pin, two lessons today go by the session number (#3920)', () => {
        const classrooms = [
            c('a', { assignmentName: 'あ', sortDate: '2026-12-10' }),
            c('b', { assignmentName: 'い', sortDate: '2026-12-10' }),
        ];
        const result = streamTodayAssignment({ groupId: 'g1' }, classrooms, now, { numberOf: { a: 5, b: 3 } });
        expect(result.classroom.classroomId).toBe('b');
        expect(result.pinned).toBe(false);
        // 📌 があれば、第何時より 📌 を先にする。
        const pinned = streamTodayAssignment({ groupId: 'g1', todayAssignmentId: 'a' }, classrooms, now, {
            numberOf: { a: 5, b: 3 },
        });
        expect(pinned.classroom.classroomId).toBe('a');
    });

    test('returns null when the class has no assignment', () => {
        expect(streamTodayAssignment({ groupId: 'g1' }, [], now)).toBeNull();
    });
});

describe('nowCountsByAssignment', () => {
    test('counts each seat once, in the assignment it opened last', () => {
        const seats = [
            { seatNumber: 1, classroomId: 'a', lastActiveAt: '2026-12-10T03:00:00Z' },
            { seatNumber: 2, classroomId: 'a', lastActiveAt: '2026-12-10T03:00:00Z' },
            { seatNumber: 3, classroomId: 'b', lastActiveAt: '2026-12-10T03:00:00Z' },
        ];
        expect(nowCountsByAssignment(seats)).toEqual({ a: 2, b: 1 });
    });

    test('is empty without seats', () => {
        expect(nowCountsByAssignment(null)).toEqual({});
        expect(nowCountsByAssignment([])).toEqual({});
    });
});

describe('presenceGrid', () => {
    const classrooms = [c('a'), c('b')];

    test('lists every seat of the class, with the assignment open there', () => {
        const grid = presenceGrid([{ seatNumber: 2, classroomId: 'b' }], classrooms, 3);
        expect(grid).toEqual([
            { seatNumber: 1, classroom: null },
            { seatNumber: 2, classroom: classrooms[1] },
            { seatNumber: 3, classroom: null },
        ]);
    });

    test('also shows a seat beyond the student count and ignores unknown assignments', () => {
        const grid = presenceGrid(
            [
                { seatNumber: 4, classroomId: 'a' },
                { seatNumber: 1, classroomId: 'zzz' },
            ],
            classrooms,
            2,
        );
        expect(grid.map((s) => s.seatNumber)).toEqual([1, 2, 4]);
        expect(grid[0].classroom).toBeNull();
        expect(grid[2].classroom).toBe(classrooms[0]);
    });

    test('without a student count, shows only the seats that were read', () => {
        const grid = presenceGrid([{ seatNumber: 5, classroomId: 'a' }], classrooms, null);
        expect(grid).toEqual([{ seatNumber: 5, classroom: classrooms[0] }]);
    });
});

describe('presenceLegend', () => {
    test('one entry per open assignment in the board order, with a stable color', () => {
        const classrooms = [c('a'), c('b'), c('c')];
        const legend = presenceLegend(
            [
                { seatNumber: 1, classroomId: 'c' },
                { seatNumber: 2, classroomId: 'a' },
                { seatNumber: 3, classroomId: 'c' },
            ],
            classrooms,
        );
        expect(legend).toEqual([
            { classroom: classrooms[0], count: 1, colorIndex: 0 },
            { classroom: classrooms[2], count: 2, colorIndex: 2 },
        ]);
    });

    test('the color index wraps around the palette', () => {
        const classrooms = Array.from({ length: PRESENCE_COLOR_COUNT + 1 }, (_, i) => c(`x${i}`));
        const legend = presenceLegend([{ seatNumber: 1, classroomId: `x${PRESENCE_COLOR_COUNT}` }], classrooms);
        expect(legend[0].colorIndex).toBe(0);
    });
});

describe('boardSummaryTargets (#3849)', () => {
    const seat = (seatNumber, classroomId) => ({ seatNumber, classroomId });

    test('the assignments students have open now, most first, then the list order', () => {
        const classrooms = [c('a'), c('b'), c('c')];
        const targets = boardSummaryTargets(classrooms, [seat(1, 'c'), seat(2, 'b'), seat(3, 'c')], null);
        expect(targets).toEqual([classrooms[2], classrooms[1]]);
    });

    test("today's assignment comes first even when nobody has it open (a moved student)", () => {
        const classrooms = [c('a'), c('b')];
        const targets = boardSummaryTargets(classrooms, [seat(1, 'a')], classrooms[1]);
        expect(targets).toEqual([classrooms[1], classrooms[0]]);
    });

    test("today's assignment is not counted twice", () => {
        const classrooms = [c('a'), c('b')];
        expect(boardSummaryTargets(classrooms, [seat(1, 'a')], classrooms[0])).toEqual([classrooms[0]]);
    });

    test('ids that are not active assignments of the list are skipped', () => {
        const classrooms = [c('a'), c('b', { status: 'archived' })];
        expect(boardSummaryTargets(classrooms, [seat(1, 'b'), seat(2, 'zzz')], c('other'))).toEqual([]);
    });

    test(`at most BOARD_SUMMARY_MAX (${BOARD_SUMMARY_MAX}) rows`, () => {
        const classrooms = Array.from({ length: BOARD_SUMMARY_MAX + 2 }, (_, i) => c(`x${i}`));
        const seats = classrooms.map((cl, i) => seat(i + 1, cl.classroomId));
        expect(boardSummaryTargets(classrooms, seats, null)).toHaveLength(BOARD_SUMMARY_MAX);
    });

    test('nothing to read without seats or today', () => {
        expect(boardSummaryTargets([c('a')], null, null)).toEqual([]);
    });
});

describe('expired assignments and 📌 (#3875)', () => {
    const now = Date.parse('2026-12-16T03:00:00Z');
    const expired = { expiresAt: '2026-12-16T00:00:00.000Z' };
    const live = { expiresAt: '2027-03-31T00:00:00.000Z' };

    test('a pin on an expired assignment counts as no pin', () => {
        const group = { groupId: 'g1', todayAssignmentId: 'a' };
        expect(pinnedTodayAssignment(group, [c('a', expired)], now)).toBeNull();
        expect(pinnedTodayAssignment(group, [c('a', live)], now).classroomId).toBe('a');
    });

    test('the stream skips an expired pin and an expired lesson of today', () => {
        const classrooms = [
            c('cat', { sortDate: '2026-12-16', ...expired }),
            c('second', { sortDate: '2026-12-18', ...live }),
        ];
        const result = streamTodayAssignment({ groupId: 'g1', todayAssignmentId: 'cat' }, classrooms, now);
        expect(result.classroom.classroomId).toBe('second');
        expect(result.pinned).toBe(false);
    });
});
