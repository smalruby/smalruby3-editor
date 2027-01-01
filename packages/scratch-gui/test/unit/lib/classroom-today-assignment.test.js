/* eslint-env jest */
import { todayAssignmentOf } from '../../../src/lib/classroom-class-assignments.js';
import {
    BOARD_SUMMARY_MAX,
    PRESENCE_COLOR_COUNT,
    DEFAULT_NEXT_LESSON_DAYS,
    boardSummaryTargets,
    nextLessonDays,
    nextLessonFrom,
    nowCountsByAssignment,
    pinnedTodayAssignment,
    presenceGrid,
    presenceLegend,
    previousLessonDate,
    shownBoardAssignment,
    streamTodayAssignment,
    suggestFirstAssignment,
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

// 1 回の授業のあいだ・翌週・年末に、今日の課題がどれになるか（EPIC #5480 の A4・A5・A11）。
describe('今日の課題の決め方 (#5487)', () => {
    // 時刻は利用者の時間帯の昼。日付だけの授業日と同じ日に数える。
    const noon = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
    const idOf = (group, classrooms, now) => {
        const today = streamTodayAssignment(group, classrooms, now);
        return today ? today.classroom.classroomId : null;
    };
    const pinnedA = { groupId: 'g1', todayAssignmentId: 'a', topics: [] };
    const unpinned = { groupId: 'g1', todayAssignmentId: null, topics: [] };

    test('決めた課題は、次の課題の授業日が来ても、3 週あとも変わらない', () => {
        const classrooms = [
            c('a', { sortDate: '2026-11-14' }),
            c('b', { sortDate: '2026-11-21' }),
            c('d', { lessonDateUndecided: true }),
        ];
        for (const day of [14, 15, 21, 28]) expect(idOf(pinnedA, classrooms, noon(2026, 11, day))).toBe('a');
        expect(idOf(pinnedA, classrooms, noon(2026, 12, 5))).toBe('a');
    });

    test('決めたあとに、ほかの授業日を今日にしても、決めた課題の授業日を未定にしても変わらない', () => {
        const now = noon(2026, 11, 14);
        expect(idOf(pinnedA, [c('a', { sortDate: '2026-11-01' }), c('b', { sortDate: '2026-11-14' })], now)).toBe(
            'a',
        );
        expect(idOf(pinnedA, [c('a', { lessonDateUndecided: true }), c('b', { sortDate: '2026-11-14' })], now)).toBe(
            'a',
        );
    });

    test('ほかの課題をしまっても変わらない', () => {
        const classrooms = [
            c('a', { sortDate: '2026-11-01' }),
            c('b', { sortDate: '2026-11-14', status: 'archived' }),
        ];
        expect(idOf(pinnedA, classrooms, noon(2026, 11, 14))).toBe('a');
    });

    test('決めた課題をしまう・消す・期限が切れると、決めていないときに戻る', () => {
        const now = noon(2026, 11, 14);
        const b = c('b', { sortDate: '2026-11-21' });
        expect(idOf(pinnedA, [c('a', { status: 'archived' }), b], now)).toBe('b');
        expect(idOf(pinnedA, [c('a', { expiresAt: '2026-11-01T00:00:00.000Z' }), b], now)).toBe('b');
        expect(idOf(pinnedA, [b], now)).toBe('b');
        expect(idOf(pinnedA, [], now)).toBeNull();
    });

    test('決めていないときは授業日がいちばん近い課題。同じ近さならこれからの授業', () => {
        const near = [c('a', { sortDate: '2026-11-13' }), c('b', { sortDate: '2026-11-21' })];
        expect(idOf(unpinned, near, noon(2026, 11, 14))).toBe('a');
        // 日とともに替わる。
        expect(idOf(unpinned, near, noon(2026, 11, 17))).toBe('b');
        expect(idOf(unpinned, near, noon(2026, 11, 18))).toBe('b');
    });

    test('年末は、年明けの授業のほうが近ければそれ', () => {
        const classrooms = [c('a', { sortDate: '2026-12-18' }), c('b', { sortDate: '2027-01-08' })];
        expect(idOf(unpinned, classrooms, noon(2026, 12, 30))).toBe('b');
    });

    test('全部の授業日を未定に戻すと、今日の課題は無い', () => {
        const classrooms = [c('a', { lessonDateUndecided: true }), c('b', { lessonDateUndecided: true })];
        expect(idOf(unpinned, classrooms, noon(2026, 11, 14))).toBeNull();
    });

    test('同じ日に同じ名前の課題が 2 つあっても、先生と生徒で同じ課題になる', () => {
        const now = noon(2026, 11, 14);
        const group = { groupId: 'g1', topics: ['T1', 'T2'] };
        const same = (id, over) => c(id, { assignmentName: '同じ名前', ...over });
        // 生徒の一覧はサーバーの順（トピック → 授業日 → id）で届く。先生の一覧の順は決まっていない。
        const byTopic = [
            same('x', { topic: 'T2', sortDate: new Date(2026, 10, 14, 8).toISOString() }),
            same('y', { topic: 'T1', sortDate: new Date(2026, 10, 14, 9).toISOString() }),
        ];
        const byTime = [
            same('x', { sortDate: new Date(2026, 10, 14, 9).toISOString() }),
            same('y', { sortDate: new Date(2026, 10, 14, 8).toISOString() }),
        ];
        const byId = [same('y', { sortDate: '2026-11-14' }), same('x', { sortDate: '2026-11-14' })];
        const student = (list) =>
            todayAssignmentOf(
                { groupId: 'g1', assignments: list.map((a) => ({ ...a, name: a.assignmentName })) },
                now,
            ).assignment.classroomId;
        expect(idOf(group, byTopic, now)).toBe(student([byTopic[1], byTopic[0]]));
        expect(idOf(group, byTime, now)).toBe(student([byTime[1], byTime[0]]));
        expect(idOf(group, byId, now)).toBe(student([byId[1], byId[0]]));
    });

    test('前回の印は授業日の翌日から。授業日の無い課題・これからの課題には無い', () => {
        const today = streamTodayAssignment(pinnedA, [c('a', { sortDate: '2026-11-14' })], noon(2026, 11, 14));
        expect(previousLessonDate(today, noon(2026, 11, 13))).toBeNull();
        expect(previousLessonDate(today, new Date(2026, 10, 14, 23, 59).getTime())).toBeNull();
        expect(previousLessonDate(today, new Date(2026, 10, 15, 0, 1).getTime())).toBe('2026-11-14');
        const undecided = streamTodayAssignment(pinnedA, [c('a', { lessonDateUndecided: true })], noon(2026, 11, 14));
        expect(previousLessonDate(undecided, noon(2026, 11, 21))).toBeNull();
        expect(previousLessonDate(null, noon(2026, 11, 21))).toBeNull();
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

describe('suggestFirstAssignment: 決まっていないときに提案する課題 (#5488)', () => {
    const NOW = Date.parse('2027-04-10T01:00:00Z');
    const undecided = (classroomId, over = {}) => ({
        classroomId,
        groupId: 'g1',
        lessonDateUndecided: true,
        sortDate: `2027-04-01T00:00:0${classroomId.slice(-1)}.000Z`,
        ...over,
    });
    const numberOf = { a1: 1, a2: 2, b1: 1, b2: 2 };
    const group = { groupId: 'g1', topics: ['単元A', '単元B'] };
    const suggest = (list) => (suggestFirstAssignment(group, list, NOW, { numberOf }) || {}).classroomId;
    const A = [undecided('a2', { topic: '単元A' }), undecided('a1', { topic: '単元A' })];
    const B = [undecided('b1', { topic: '単元B' }), undecided('b2', { topic: '単元B' })];

    test('単元のいちばん前の時間', () => {
        expect(suggest([...B, ...A])).toBe('a1');
    });
    test('いちばん前の課題をしまってあれば、同じ単元の次の時間', () => {
        expect(suggest([...B, { ...A[0] }, { ...A[1], status: 'archived' }])).toBe('a2');
    });
    test('保存期限の切れた課題は提案しない', () => {
        expect(suggest([{ ...A[1], expiresAt: '2027-04-01T00:00:00Z' }, A[0]])).toBe('a2');
    });
    test('標準課題でないものは後ろ、作った順', () => {
        expect(suggest([undecided('x2'), undecided('x1')])).toBe('x1');
        expect(suggest([undecided('x1'), ...A])).toBe('a1');
    });
    test('課題が無ければ null', () => {
        expect(suggest([])).toBeUndefined();
    });
});

describe('nextLessonDays: 次の時間を提案するまでの日数 (#5489)', () => {
    const env = process.env.NEXT_LESSON_DAYS;
    afterEach(() => {
        if (env === undefined) delete process.env.NEXT_LESSON_DAYS;
        else process.env.NEXT_LESSON_DAYS = env;
    });

    test('ビルドの値を読む。無い・読めないときは 5', () => {
        delete process.env.NEXT_LESSON_DAYS;
        expect(DEFAULT_NEXT_LESSON_DAYS).toBe(5);
        expect(nextLessonDays()).toBe(5);
        process.env.NEXT_LESSON_DAYS = '3';
        expect(nextLessonDays()).toBe(3);
        process.env.NEXT_LESSON_DAYS = '0';
        expect(nextLessonDays()).toBe(0);
        for (const bad of ['', 'abc', '-1', '2.5']) {
            process.env.NEXT_LESSON_DAYS = bad;
            expect(nextLessonDays()).toBe(5);
        }
    });
});

// 続きの週（EPIC #5480 の A6）。検査の名前は EPIC の「検査の一覧」と同じ。
describe('nextLessonFrom: 続きの週に提案する次の時間 (#5489)', () => {
    const noon = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
    const numberOf = { a: 1, b: 2, d: 3, z: 1 };
    const group = { groupId: 'g1', todayAssignmentId: 'a', topics: ['単元A', '単元B'] };
    const lesson = (id, over = {}) => c(id, { topic: '単元A', ...over });
    const undecided = (id, over = {}) => lesson(id, { lessonDateUndecided: true, ...over });
    const a = lesson('a', { sortDate: '2026-11-14' });
    const next = (classrooms, now = noon(2026, 11, 21), over = {}) => {
        const g = { ...group, ...over };
        const today = streamTodayAssignment(g, classrooms, now, { numberOf });
        const found = nextLessonFrom(g, classrooms, today, now, { numberOf });
        if (!found) return null;
        return found.classroom ? found.classroom.classroomId : 'end';
    };

    test('4 日では提案しない・ちょうど 5 日で提案する', () => {
        const classrooms = [a, undecided('b')];
        expect(next(classrooms, noon(2026, 11, 14))).toBeNull();
        expect(next(classrooms, noon(2026, 11, 18))).toBeNull();
        // 日の数で決め、時刻では決めない。
        expect(next(classrooms, new Date(2026, 10, 18, 23, 59).getTime())).toBeNull();
        expect(next(classrooms, new Date(2026, 10, 19, 0, 1).getTime())).toBe('b');
        expect(next(classrooms, noon(2026, 11, 19))).toBe('b');
    });

    test('年をまたいで 4 日と 5 日', () => {
        const classrooms = [lesson('a', { sortDate: '2026-12-29' }), undecided('b')];
        expect(next(classrooms, noon(2027, 1, 2))).toBeNull();
        expect(next(classrooms, noon(2027, 1, 3))).toBe('b');
    });

    test('次の時間の授業日がこれから・今日なら提案する', () => {
        expect(next([a, lesson('b', { sortDate: '2026-11-28' }), undecided('d')])).toBe('b');
        expect(next([a, lesson('b', { sortDate: '2026-11-21' }), undecided('d')])).toBe('b');
    });

    test('次の時間の授業日が過ぎていれば飛ばし、その次を提案する', () => {
        expect(next([a, lesson('b', { sortDate: '2026-11-20' }), undecided('d')])).toBe('d');
        // 過去に変えたとき
        expect(next([a, lesson('b', { sortDate: '2026-10-01' }), undecided('d')])).toBe('d');
        expect(next([a, lesson('b', { sortDate: '2026-10-01' })])).toBe('end');
    });

    test('今日の課題の授業日を後ろへずらした・未定にしたら、提案しない', () => {
        expect(next([lesson('a', { sortDate: '2026-11-17' }), undecided('b')])).toBeNull();
        expect(next([lesson('a', { sortDate: '2026-11-28' }), undecided('b')])).toBeNull();
        expect(next([undecided('a'), undecided('b')])).toBeNull();
    });

    test('単元の最後は次を提案せず、最後だと分かる。ほかの単元へは進まない', () => {
        expect(next([a])).toBe('end');
        const classrooms = [a, undecided('z', { topic: '単元B' })];
        expect(next(classrooms)).toBe('end');
        const now = noon(2026, 11, 21);
        const today = streamTodayAssignment(group, classrooms, now, { numberOf });
        expect(nextLessonFrom(group, classrooms, today, now, { numberOf }).hasOthers).toBe(true);
        expect(nextLessonFrom(group, [a], today, now, { numberOf }).hasOthers).toBe(false);
        // 5 日たつまでは、最後だとも言わない。
        expect(next([a], noon(2026, 11, 18))).toBeNull();
    });

    test('最後の課題のあとに 1 つ足すと、それを提案する（トピックなしで作ったものも）', () => {
        expect(next([a, undecided('x')])).toBe('x');
        expect(next([a, c('x', { sortDate: '2026-11-21' })])).toBe('x');
        // 単元に残りがあるあいだは、トピックなしの課題より単元の時間が先。
        expect(next([a, c('x', { sortDate: '2026-11-21' }), undecided('d')])).toBe('d');
    });

    test('トピックの無い今日の課題は、単元の最後だと言わない', () => {
        const own = c('a', { sortDate: '2026-11-14' });
        expect(next([own])).toBeNull();
        expect(next([own, c('x', { lessonDateUndecided: true }), undecided('b')])).toBe('x');
        expect(next([own, undecided('b')])).toBe('b');
    });

    test('次の時間を消した・しまった・期限が切れたら、その次を提案する', () => {
        expect(next([a, undecided('d')])).toBe('d');
        expect(next([a, undecided('b', { status: 'archived' }), undecided('d')])).toBe('d');
        expect(next([a, undecided('b', { expiresAt: '2026-11-01T00:00:00.000Z' }), undecided('d')])).toBe('d');
    });

    test('先に配信してあった次の時間も提案する', () => {
        expect(next([a, undecided('b', { googleClassroomCourseWorkId: 'w1' }), undecided('d')])).toBe('b');
    });

    test('同じ日の決め直しで授業日が未定に戻った課題を、次として提案する', () => {
        // b をまちがえて決め、a に決め直した（サーバーが b の授業日を戻す）。
        expect(next([a, undecided('b'), undecided('d')])).toBe('b');
    });

    test('単元の順（第何時）で選ぶ。一覧の順では選ばない', () => {
        expect(next([undecided('d'), undecided('b'), a])).toBe('b');
    });

    test('📌 が無くても、授業日から出ている今日の課題で同じに数える', () => {
        expect(next([a, undecided('b')], noon(2026, 11, 19), { todayAssignmentId: null })).toBe('b');
        expect(next([a, undecided('b')], noon(2026, 11, 18), { todayAssignmentId: null })).toBeNull();
    });

    test('今日の課題が無ければ何も提案しない', () => {
        expect(nextLessonFrom(group, [undecided('b')], null, noon(2026, 11, 21), { numberOf })).toBeNull();
    });

    test('次の時間へ進む・前の課題へ戻すと、先生も生徒も同じ課題になり、提案は消える', () => {
        const now = noon(2026, 11, 21);
        const list = (dates) =>
            ['a', 'b', 'd'].map((id) => (dates[id] ? lesson(id, { sortDate: dates[id] }) : undecided(id)));
        const both = (todayAssignmentId, classrooms) => {
            const g = { ...group, todayAssignmentId };
            const teacher = streamTodayAssignment(g, classrooms, now, { numberOf }).classroom.classroomId;
            const student = todayAssignmentOf({ ...g, assignments: classrooms }, now, { numberOf });
            expect(student.assignment.classroomId).toBe(teacher);
            return teacher;
        };
        const moved = list({ a: '2026-11-14', b: '2026-11-21' });
        expect(both('b', moved)).toBe('b');
        expect(next(moved, now, { todayAssignmentId: 'b' })).toBeNull();
        const back = list({ a: '2026-11-21', b: '2026-11-21' });
        expect(both('a', back)).toBe('a');
        expect(next(back, now)).toBeNull();
    });
});

describe('shownBoardAssignment: the assignment on the right of［授業］(#6002)', () => {
    const now = Date.parse('2026-12-10T03:00:00Z');
    const group = { groupId: 'g1', topics: [] };
    const shown = (rows, options, over) => shownBoardAssignment({ ...group, ...over }, rows, now, options);
    const undecided = { lessonDateUndecided: true };
    const expired = { expiresAt: '2026-12-01T00:00:00Z' };

    test('the chosen one comes before today’s', () => {
        const rows = [c('a', { sortDate: '2026-12-10' }), c('b')];
        expect(shown(rows, { chosenId: 'b' })).toBe(rows[1]);
    });

    test('a chosen one that is not in the list any more is today’s', () => {
        const rows = [c('b'), c('a', { sortDate: '2026-12-10' })];
        expect(shown(rows, { chosenId: 'gone' })).toBe(rows[1]);
        expect(shown(rows, { chosenId: null })).toBe(rows[1]);
    });

    test('📌 comes before the lesson date of today', () => {
        const rows = [c('a', { sortDate: '2026-12-10' }), c('b')];
        expect(shown(rows, {}, { todayAssignmentId: 'b' })).toBe(rows[1]);
    });

    test('no lesson date: the first session of the unit', () => {
        const rows = [c('a', undecided), c('b', undecided)];
        expect(shown(rows, { numberOf: { a: 2, b: 1 } })).toBe(rows[1]);
    });

    test('only expired ones: the top of the list; none: null', () => {
        const rows = [c('b', expired), c('a', expired)];
        expect(shown(rows, {})).toBe(rows[0]);
        expect(shown([], {})).toBeNull();
    });
});
