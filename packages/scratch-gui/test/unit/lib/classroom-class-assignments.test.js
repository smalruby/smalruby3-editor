import {
    classAssignmentGroups,
    classAssignmentsBackPhaseOf,
    classAssignmentSections,
    classStreamOf,
    evaluateSwitchKickPoll,
    forgetClassSeatIdIn,
    isClassAssignmentDateUndecided,
    isClassAssignmentsAvailable,
    isClassStreamPhase,
    isJoinedOn,
    lessonDateLabel,
    parseClassSeatIds,
    recallClassSeatIdFrom,
    rememberClassSeatIdIn,
    switchConfirmNeeded,
    switchFromSubmitted,
    todayAssignmentOf,
} from '../../../src/lib/classroom-class-assignments.js';
import { buildAssignmentSections } from '../../../src/lib/classroom-group-utils.js';
import { streamTodayAssignment } from '../../../src/lib/classroom-today-assignment.js';

const list = {
    groupId: 'g1',
    className: '6年1組',
    topics: ['ゲーム', 'アニメ'],
    todayAssignmentId: null,
    assignments: [
        { classroomId: 'a0', name: 'はじめに', topic: null, sortDate: '2026-10-01', status: 'submitted' },
        { classroomId: 'a1', name: 'ねこ', topic: 'アニメ', sortDate: '2026-10-20', status: 'todo' },
        { classroomId: 'a2', name: 'めいろ', topic: 'ゲーム', sortDate: '2026-10-27', status: 'inProgress' },
        { classroomId: 'a3', name: 'シューティング', topic: 'ゲーム', sortDate: '2026-11-03', status: 'returned' },
    ],
};

describe('classAssignmentSections', () => {
    test('groups by the class topic order, no topic first, keeping the server order inside', () => {
        const sections = classAssignmentSections(list);
        expect(sections.map((s) => s.topic)).toEqual([null, 'ゲーム', 'アニメ']);
        expect(sections[1].assignments.map((a) => a.classroomId)).toEqual(['a2', 'a3']);
    });

    test('a topic not in the class list comes after the known topics', () => {
        const sections = classAssignmentSections({
            ...list,
            assignments: [...list.assignments, { classroomId: 'a4', name: 'x', topic: '消えた', status: 'todo' }],
        });
        expect(sections.map((s) => s.topic)).toEqual([null, 'ゲーム', 'アニメ', '消えた']);
    });

    test('empty without assignments', () => {
        expect(classAssignmentSections(null)).toEqual([]);
        expect(classAssignmentSections({ assignments: [] })).toEqual([]);
    });
});

describe('classAssignmentGroups', () => {
    // 2026-12-14 12:00（日本時間）。どの時間帯でも 12/14 になるよう UTC の 3 時にする。
    const now = Date.UTC(2026, 11, 14, 3, 0);
    const tz = 'Asia/Tokyo';
    const item = (classroomId, sortDate, extra = {}) => ({
        classroomId,
        name: classroomId,
        topic: null,
        sortDate,
        status: 'todo',
        ...extra,
    });
    const ids = (sections) => sections.map((s) => [s.topic, s.assignments.map((a) => a.classroomId)]);

    test('today band, then past newest first, then upcoming (later dates and undecided) at the bottom', () => {
        const data = {
            groupId: 'g1',
            topics: [],
            todayAssignmentId: null,
            assignments: [
                item('d1207', '2026-12-07'),
                item('d1214', '2026-12-14'),
                item('d1221', '2026-12-21'),
                item('undecided', '2026-12-01T00:00:00.000Z', { lessonDateUndecided: true }),
            ],
        };
        const groups = classAssignmentGroups(data, now, tz);
        expect(groups.today.assignment.classroomId).toBe('d1214');
        expect(ids(groups.past)).toEqual([[null, ['d1207']]]);
        expect(ids(groups.later)).toEqual([[null, ['d1221', 'undecided']]]);
        expect(groups.laterCount).toBe(2);
    });

    test('past assignments are newest first inside each topic, topics keep the class order', () => {
        const data = {
            groupId: 'g1',
            topics: ['ゲーム', 'アニメ'],
            todayAssignmentId: 'a2',
            assignments: [
                item('a1', '2026-11-02', { topic: 'アニメ' }),
                item('a2', '2026-11-30', { topic: 'アニメ' }),
                item('g1', '2026-11-09', { topic: 'ゲーム' }),
                item('g2', '2026-11-16', { topic: 'ゲーム' }),
                item('g3', '2026-12-21', { topic: 'ゲーム' }),
                item('n1', '2026-10-26'),
                item('a3', '2027-01-11', { topic: 'アニメ' }),
            ],
        };
        const groups = classAssignmentGroups(data, now, tz);
        expect(groups.today.assignment.classroomId).toBe('a2');
        expect(ids(groups.past)).toEqual([
            [null, ['n1']],
            ['ゲーム', ['g2', 'g1']],
            ['アニメ', ['a1']],
        ]);
        expect(ids(groups.later)).toEqual([
            ['ゲーム', ['g3']],
            ['アニメ', ['a3']],
        ]);
        expect(groups.laterCount).toBe(2);
    });

    test('a pinned assignment goes to the band; a lesson dated today that is not pinned tops the past', () => {
        const data = {
            groupId: 'g1',
            topics: [],
            todayAssignmentId: 'd1221',
            assignments: [
                item('d1207', '2026-12-07'),
                item('d1214', '2026-12-14'),
                item('d1221', '2026-12-21'),
                item('undecided', '2026-12-01T00:00:00.000Z', { lessonDateUndecided: true }),
            ],
        };
        const groups = classAssignmentGroups(data, now, tz);
        // 📌 の課題の授業日は今日でないので、帯に授業日を添える（#4364）。
        expect(groups.today).toEqual({ assignment: data.assignments[2], pinned: true, dateLabel: '12/21' });
        expect(ids(groups.past)).toEqual([[null, ['d1214', 'd1207']]]);
        expect(ids(groups.later)).toEqual([[null, ['undecided']]]);
        expect(groups.laterCount).toBe(1);
    });

    test('upcoming: nearest lesson date first, undecided last in the server order', () => {
        const data = {
            groupId: 'g1',
            topics: [],
            todayAssignmentId: null,
            assignments: [
                item('u1', '2026-11-01T00:00:00.000Z', { lessonDateUndecided: true }),
                item('d0111', '2027-01-11'),
                item('u2', '2026-11-02T00:00:00.000Z', { lessonDateUndecided: true }),
                item('d1221', '2026-12-21'),
            ],
        };
        const groups = classAssignmentGroups(data, now, tz);
        // 今日も過去も無いので、帯はいちばん近い先の授業日の課題
        expect(groups.today.assignment.classroomId).toBe('d1221');
        expect(groups.past).toEqual([]);
        expect(ids(groups.later)).toEqual([[null, ['d0111', 'u1', 'u2']]]);
    });

    test('empty without assignments', () => {
        expect(classAssignmentGroups(null, now, tz)).toEqual({ today: null, past: [], later: [], laterCount: 0 });
    });

    // 同じ授業日の課題は、先生の［授業］（buildAssignmentSections）と同じく第何時で並べる（#3874）。
    describe('sessions on the same lesson date go by the session number like the teacher board', () => {
        const base = (assignments) => ({ groupId: 'g1', topics: [], todayAssignmentId: 'pin', assignments });
        const pin = item('pin', '2026-12-14');

        test('past: same day goes by the larger session number first, not by the server order', () => {
            // サーバーは作った順（第 3 時 → 第 5 時）で返す。
            const data = base([pin, item('s3', '2026-12-10'), item('s5', '2026-12-10'), item('s1', '2026-12-07')]);
            const groups = classAssignmentGroups(data, now, tz, { numberOf: { s3: 3, s5: 5, s1: 1 } });
            expect(ids(groups.past)).toEqual([[null, ['s5', 's3', 's1']]]);
            // 第 5 時を先に作っていても同じ。
            const reversed = base([pin, item('s5', '2026-12-10'), item('s3', '2026-12-10')]);
            expect(ids(classAssignmentGroups(reversed, now, tz, { numberOf: { s3: 3, s5: 5 } }).past)).toEqual([
                [null, ['s5', 's3']],
            ]);
        });

        test('without session numbers, same-day lessons read alike for the teacher and the students (#4912)', () => {
            // 授業日の時刻はどれも 0:00 なので sortDate は同じ値。classroomId の順は、クラスごとに名前の順と合ったり逆だったりする。
            const orderOf = (idA, idB, reverse) => {
                const lessons = [
                    item(idA, '2026-12-10', { name: '課題A' }),
                    item(idB, '2026-12-10', { name: '課題B' }),
                    item(`${idA}-next`, '2026-12-21', { name: '課題A' }),
                    item(`${idB}-next`, '2026-12-21', { name: '課題B' }),
                ];
                if (reverse) lessons.reverse();
                const student = classAssignmentGroups(base([pin, ...lessons]), now, tz);
                // 先生の画面の課題は、名前を assignmentName に持つ。
                const [board] = buildAssignmentSections(
                    [pin, ...lessons].map(({ name, ...a }) => ({ ...a, assignmentName: name })),
                    [],
                    { now, todayId: 'pin' },
                );
                const names = (list) => list.map((a) => a.name || a.assignmentName);
                return {
                    student: [names(student.past[0].assignments), names(student.later[0].assignments)],
                    teacher: [names(board.current).slice(1), names(board.later)],
                };
            };
            // 過ぎた課題は名前の逆の順、これからの課題は名前の順。
            const expected = [
                ['課題B', '課題A'],
                ['課題A', '課題B'],
            ];
            for (const [idA, idB] of [
                ['c1', 'c2'],
                ['c2', 'c1'],
            ]) {
                for (const reverse of [false, true]) {
                    expect(orderOf(idA, idB, reverse)).toEqual({ student: expected, teacher: expected });
                }
            }
        });

        test('lessons with the same name on the same day go by the classroomId on both sides (#4912)', () => {
            // サーバーは同じ日なら classroomId の順で返す。/classrooms の順は決まっていない。
            const lessons = [item('c1', '2026-12-10', { name: '同じ' }), item('c2', '2026-12-10', { name: '同じ' })];
            const student = classAssignmentGroups(base([pin, ...lessons]), now, tz);
            expect(ids(student.past)).toEqual([[null, ['c2', 'c1']]]);
            for (const list of [lessons, lessons.slice().reverse()]) {
                const [board] = buildAssignmentSections(
                    list.map(({ name, ...a }) => ({ ...a, assignmentName: name })),
                    [],
                    { now },
                );
                expect(board.current.map((c) => c.classroomId)).toEqual(['c2', 'c1']);
            }
        });

        test('today: lessons dated today go by the smaller session number first, like the teacher board (#3908)', () => {
            // 📌 で別の課題を今日にしたとき、授業日が今日の課題は過ぎた課題のいちばん上に、第何時の小さい順で並ぶ。
            const data = base([
                pin,
                item('t5', '2026-12-14'),
                item('t2', '2026-12-14'),
                item('s4', '2026-12-10'),
                item('s1', '2026-12-10'),
                item('t3', '2026-12-14'),
            ]);
            const groups = classAssignmentGroups(data, now, tz, { numberOf: { t5: 5, t2: 2, t3: 3, s4: 4, s1: 1 } });
            expect(ids(groups.past)).toEqual([[null, ['t2', 't3', 't5', 's4', 's1']]]);
            // 第何時が分からない今日の課題は、番号のある課題の後ろに作った順（先生の［授業］と同じ）。
            const mixed = base([pin, item('x1', '2026-12-14'), item('t4', '2026-12-14'), item('x2', '2026-12-14')]);
            expect(ids(classAssignmentGroups(mixed, now, tz, { numberOf: { t4: 4 } }).past)).toEqual([
                [null, ['t4', 'x1', 'x2']],
            ]);
            // 📌 が無くても、授業日が今日の課題は第何時の小さい順。帯はそのいちばん小さい第何時（#3920）、
            // 一覧には帯に出なかった残りが並ぶ。
            const unpinned = {
                ...base([
                    item('t5', '2026-12-14', { name: 'あ' }),
                    item('t3', '2026-12-14', { name: 'う' }),
                    item('t2', '2026-12-14', { name: 'い' }),
                    item('s1', '2026-12-10'),
                ]),
                todayAssignmentId: null,
            };
            const unpinnedGroups = classAssignmentGroups(unpinned, now, tz, {
                numberOf: { t5: 5, t3: 3, t2: 2, s1: 1 },
            });
            expect(unpinnedGroups.today.assignment.classroomId).toBe('t2');
            expect(ids(unpinnedGroups.past)).toEqual([[null, ['t3', 't5', 's1']]]);
        });

        test('no lesson today: the band and the rows keep the same order as the teacher board (#4364)', () => {
            // 今日の授業日の課題が無い日。いちばん近い 12/10 の第 1 時がいまの課題（生徒の帯）。先生の［授業］も
            // いまの課題をいちばん上に置くので、同じ日の第 1 時と第 2 時の上下が先生と生徒で同じになる。
            const noon = Date.UTC(2026, 11, 14, 12, 0);
            const assignments = [
                item('s2', '2026-12-10'),
                item('s1', '2026-12-10'),
                item('s0', '2026-12-07'),
                item('u3', '2026-12-21'),
            ];
            const numberOf = { s0: 3, s1: 1, s2: 2, u3: 3 };
            const group = { groupId: 'g1', todayAssignmentId: null };
            // 先生の課題の status はアーカイブの印（生徒の一覧の status は自分の状態）。
            const teacherList = assignments.map((a) => ({
                ...a,
                assignmentName: a.name,
                groupId: 'g1',
                status: 'active',
            }));
            const current = streamTodayAssignment(group, teacherList, noon, { numberOf });
            const [teacher] = buildAssignmentSections(teacherList, [], {
                numberOf,
                now: noon,
                currentId: current.classroom.classroomId,
            });
            const student = classAssignmentGroups({ ...base(assignments), todayAssignmentId: null }, noon, tz, {
                numberOf,
            });
            expect(student.today.assignment.classroomId).toBe('s1');
            expect(teacher.current.map((c) => c.classroomId)).toEqual(['s1', 's2', 's0']);
            expect([student.today.assignment.classroomId, ...ids(student.past)[0][1]]).toEqual(
                teacher.current.map((c) => c.classroomId),
            );
        });

        test('today and past: the student list keeps the same order as the teacher board (#3908)', () => {
            // 先生の［授業］（buildAssignmentSections）の「今日の課題」と「過ぎた課題」から 📌 を除いた並びと、
            // 生徒の一覧の行の並びが同じになる。先生の画面は利用者の時間帯で今日を決めるので、
            // UTC−11〜UTC+11 の時間帯で 12/14 になる UTC の正午にする（CI は UTC、手元は日本時間）。
            const noon = Date.UTC(2026, 11, 14, 12, 0);
            const assignments = [
                pin,
                item('t5', '2026-12-14'),
                item('x1', '2026-12-14'),
                item('t2', '2026-12-14'),
                item('s4', '2026-12-10'),
                item('s1', '2026-12-10'),
                item('t3', '2026-12-14'),
                item('u2', '2026-12-20'),
            ];
            const numberOf = { t5: 5, t2: 2, t3: 3, s4: 4, s1: 1, u2: 2 };
            const [teacher] = buildAssignmentSections(assignments, [], { numberOf, now: noon, todayId: 'pin' });
            const student = classAssignmentGroups(base(assignments), noon, tz, { numberOf });
            expect(teacher.current.map((c) => c.classroomId)).toEqual(['pin', 't2', 't3', 't5', 'x1', 's4', 's1']);
            expect(ids(student.past)).toEqual([
                [
                    null,
                    teacher.current
                        .map((c) => c.classroomId)
                        .filter((id) => id !== student.today.assignment.classroomId),
                ],
            ]);
        });

        test('without a pin, the teacher and the student pick the same session as today (#3920)', () => {
            const noon = Date.UTC(2026, 11, 14, 12, 0);
            // 名前順（あ → い → う）と第何時の順（第 2 時 → 第 3 時 → 第 5 時）が食い違う。
            const assignments = [
                item('t5', '2026-12-14', { name: 'あ' }),
                item('t3', '2026-12-14', { name: 'い' }),
                item('t2', '2026-12-14', { name: 'う' }),
                item('s1', '2026-12-10'),
            ];
            const numberOf = { t5: 5, t3: 3, t2: 2, s1: 1 };
            // 先生の画面の課題は名前を assignmentName に持ち、status はアーカイブの印（生徒の状態ではない）。
            const teacherClassrooms = assignments.map((a) => ({
                ...a,
                groupId: 'g1',
                assignmentName: a.name,
                status: 'active',
            }));
            const teacherToday = streamTodayAssignment({ groupId: 'g1' }, teacherClassrooms, noon, { numberOf });
            const [board] = buildAssignmentSections(teacherClassrooms, [], { numberOf, now: noon });
            const student = classAssignmentGroups({ ...base(assignments), todayAssignmentId: null }, noon, tz, {
                numberOf,
            });
            expect(teacherToday.classroom.classroomId).toBe('t2');
            expect(student.today.assignment.classroomId).toBe('t2');
            // 先生の［授業］の今日のまとまりのいちばん上とも同じ。
            expect(board.current[0].classroomId).toBe('t2');
        });

        test('without session numbers, same-day lessons go by the name, then the id, on both sides (#4140)', () => {
            const noon = Date.UTC(2026, 11, 14, 12, 0);
            // サーバーの順（sortClassAssignments）は同じ日なら classroomId の順。名前の順とは食い違う。
            const assignments = [
                item('c1', '2026-12-14', { name: 'け' }),
                item('c2', '2026-12-14', { name: 'あ' }),
                item('c3', '2026-12-14', { name: 'い' }),
                item('c4', '2026-12-14', { name: 'さ' }),
                item('p1', '2026-12-10', { name: 'お' }),
                item('p2', '2026-12-10', { name: 'か' }),
                item('p3', '2026-12-10', { name: 'き' }),
                item('q1', '2026-12-07', { name: 'く' }),
                item('q2', '2026-12-07', { name: 'く' }),
            ];
            // 先生の画面の課題は名前を assignmentName に持つ。/classrooms の応答の順はサーバーの順と違ってよい。
            const teacherClassrooms = assignments
                .map((a) => ({ ...a, groupId: 'g1', assignmentName: a.name, status: 'active' }))
                .reverse();
            const teacherToday = streamTodayAssignment({ groupId: 'g1' }, teacherClassrooms, noon, { numberOf: {} });
            const [board] = buildAssignmentSections(teacherClassrooms, [], { numberOf: {}, now: noon });
            const student = classAssignmentGroups({ ...base(assignments), todayAssignmentId: null }, noon, tz, {
                numberOf: {},
            });
            // 今日の課題は名前の順（いまの課題の決め方と同じ）、過ぎた日は名前の逆の順、名前も同じなら classroomId の逆の順。
            expect(board.current.map((c) => c.classroomId)).toEqual([
                'c2',
                'c3',
                'c1',
                'c4',
                'p3',
                'p2',
                'p1',
                'q2',
                'q1',
            ]);
            // 先生の［授業］の今日のまとまりの先頭は、いまの課題（生徒の帯）と同じ。
            expect(teacherToday.classroom.classroomId).toBe('c2');
            expect(student.today.assignment.classroomId).toBe('c2');
            expect(ids(student.past)).toEqual([
                [null, board.current.map((c) => c.classroomId).filter((id) => id !== 'c2')],
            ]);
            // 📌 で別の課題を今日にしても、授業日が今日の課題は先生と生徒で同じ順。
            const pinned = [item('pin', '2026-12-14', { name: 'ん' }), ...assignments];
            const [pinnedBoard] = buildAssignmentSections(
                pinned.map((a) => ({ ...a, groupId: 'g1', assignmentName: a.name, status: 'active' })).reverse(),
                [],
                { numberOf: {}, now: noon, todayId: 'pin' },
            );
            const pinnedStudent = classAssignmentGroups(base(pinned), noon, tz, { numberOf: {} });
            expect(pinnedBoard.current.map((c) => c.classroomId)).toEqual([
                'pin',
                'c2',
                'c3',
                'c1',
                'c4',
                'p3',
                'p2',
                'p1',
                'q2',
                'q1',
            ]);
            expect(ids(pinnedStudent.past)).toEqual([
                [null, pinnedBoard.current.map((c) => c.classroomId).filter((id) => id !== 'pin')],
            ]);
        });

        test('upcoming: same day goes by the smaller session number first; undecided by the session number', () => {
            const data = base([
                pin,
                item('u4', '2026-11-01T00:00:00.000Z', { lessonDateUndecided: true }),
                item('d5', '2026-12-21'),
                item('u2', '2026-11-02T00:00:00.000Z', { lessonDateUndecided: true }),
                item('d3', '2026-12-21'),
                item('d0111', '2027-01-11'),
            ]);
            const groups = classAssignmentGroups(data, now, tz, { numberOf: { u4: 4, d5: 5, u2: 2, d3: 3 } });
            expect(ids(groups.later)).toEqual([[null, ['d3', 'd5', 'd0111', 'u2', 'u4']]]);
        });

        test('assignments without a session number fall back to the server order and do not break', () => {
            const data = base([
                pin,
                item('x1', '2026-12-10'),
                item('s4', '2026-12-10'),
                item('x2', '2026-12-10'),
                item('s2', '2026-12-10'),
                item('y1', '2026-12-21'),
                item('t3', '2026-12-21'),
                item('y2', '2026-12-21'),
                item('v1', '2026-11-01T00:00:00.000Z', { lessonDateUndecided: true }),
                item('w1', '2026-11-02T00:00:00.000Z', { lessonDateUndecided: true }),
                item('v2', '2026-11-03T00:00:00.000Z', { lessonDateUndecided: true }),
            ]);
            const groups = classAssignmentGroups(data, now, tz, { numberOf: { s4: 4, s2: 2, t3: 3, w1: 1 } });
            // 先生と同じ: 番号の無いものは番号のあるものの後ろ（過ぎた課題は向きが逆なので前）、その中は作った順。
            expect(ids(groups.past)).toEqual([[null, ['x2', 'x1', 's4', 's2']]]);
            expect(ids(groups.later)).toEqual([[null, ['t3', 'y1', 'y2', 'w1', 'v1', 'v2']]]);
            // 目録が読めない（番号が 1 つも無い）ときは、同じ日は名前の順（過ぎた課題は逆の順・先生の［授業］と同じ・#4140）。
            // 授業日が未定の課題は作った順のまま。
            const noIndex = classAssignmentGroups(data, now, tz);
            expect(ids(noIndex.past)).toEqual([[null, ['x2', 'x1', 's4', 's2']]]);
            expect(ids(noIndex.later)).toEqual([[null, ['t3', 'y1', 'y2', 'v1', 'w1', 'v2']]]);
        });
    });
});

describe('classAssignmentGroups — the lesson date of the band (#4364)', () => {
    const now = Date.UTC(2026, 11, 14, 3, 0);
    const tz = 'Asia/Tokyo';
    const item = (classroomId, sortDate) => ({
        classroomId,
        name: classroomId,
        topic: null,
        sortDate,
        status: 'todo',
    });

    test('the band has the lesson date when it is not today', () => {
        const data = { groupId: 'g1', topics: [], todayAssignmentId: null, assignments: [item('a', '2026-12-10')] };
        expect(classAssignmentGroups(data, now, tz).today.dateLabel).toBe('12/10');
    });

    test('a pinned assignment of another day also has its lesson date', () => {
        const data = {
            groupId: 'g1',
            topics: [],
            todayAssignmentId: 'b',
            assignments: [item('a', '2026-12-14'), item('b', '2026-12-21')],
        };
        expect(classAssignmentGroups(data, now, tz).today.dateLabel).toBe('12/21');
    });

    test('no lesson date when the band is a lesson of today', () => {
        const data = { groupId: 'g1', topics: [], todayAssignmentId: null, assignments: [item('a', '2026-12-14')] };
        expect(classAssignmentGroups(data, now, tz).today.dateLabel).toBeNull();
    });
});

describe('todayAssignmentOf', () => {
    const now = Date.parse('2026-10-27T03:00:00Z');

    test('the teacher pinned one', () => {
        const today = todayAssignmentOf({ ...list, todayAssignmentId: 'a1' }, now);
        expect(today).toEqual({ assignment: list.assignments[1], pinned: true });
    });

    test('falls back to the lesson date of today or the nearest one', () => {
        expect(todayAssignmentOf(list, now)).toEqual({ assignment: list.assignments[2], pinned: false });
    });

    test('a pinned id not in the list falls back', () => {
        expect(todayAssignmentOf({ ...list, todayAssignmentId: 'gone' }, now).assignment.classroomId).toBe('a2');
    });

    test('an assignment whose lesson date is undecided is not chosen (#3604)', () => {
        // 未定の課題の sortDate は作った時刻（今日）で、名前の順でも先。先生の「いまの課題」と同じく外す。
        const withUndecided = {
            ...list,
            assignments: [
                ...list.assignments,
                {
                    classroomId: 'u1',
                    name: 'あ 第1時',
                    topic: 'ゲーム',
                    sortDate: '2026-10-27T01:00:00.000Z',
                    lessonDateUndecided: true,
                    status: 'todo',
                },
            ],
        };
        expect(todayAssignmentOf(withUndecided, now).assignment.classroomId).toBe('a2');
    });

    test('null when every assignment is undecided and none is pinned', () => {
        const undecided = {
            assignments: [{ classroomId: 'u1', name: 'x', sortDate: '2026-10-27', lessonDateUndecided: true }],
        };
        expect(todayAssignmentOf(undecided, now)).toBeNull();
        expect(todayAssignmentOf({ ...undecided, todayAssignmentId: 'u1' }, now).pinned).toBe(true);
    });

    test('two lessons on the same day go by the session number, not by the name (#3920)', () => {
        const twoToday = {
            ...list,
            assignments: [
                ...list.assignments,
                { classroomId: 'b5', name: 'あ', topic: null, sortDate: '2026-10-27', status: 'todo' },
            ],
        };
        // 名前順なら「あ」（b5）だが、第 3 時（a2）を選ぶ。
        expect(todayAssignmentOf(twoToday, now, { numberOf: { a2: 3, b5: 5 } }).assignment.classroomId).toBe('a2');
        // 第何時が分からないとき（目録が読めない）は、いままでどおり名前順。
        expect(todayAssignmentOf(twoToday, now).assignment.classroomId).toBe('b5');
    });

    test('null without assignments', () => {
        expect(todayAssignmentOf({ assignments: [] }, now)).toBeNull();
        expect(todayAssignmentOf(null, now)).toBeNull();
    });
});

describe('isClassAssignmentsAvailable', () => {
    test('only for an assignment in a class with another assignment', () => {
        expect(isClassAssignmentsAvailable(list)).toBe(true);
        expect(isClassAssignmentsAvailable({ groupId: null, assignments: [] })).toBe(false);
        expect(isClassAssignmentsAvailable(null)).toBe(false);
    });
});

describe('lessonDateLabel', () => {
    test('month/day of the lesson date', () => {
        expect(lessonDateLabel('2026-10-27')).toBe('10/27');
        expect(lessonDateLabel('2026-11-03T00:30:00.000Z', 'Asia/Tokyo')).toBe('11/3');
        expect(lessonDateLabel(null)).toBeNull();
    });
});

describe('isClassAssignmentDateUndecided', () => {
    test('only when the server marks the lesson date undecided', () => {
        expect(isClassAssignmentDateUndecided({ lessonDateUndecided: true })).toBe(true);
        expect(isClassAssignmentDateUndecided({ lessonDateUndecided: false })).toBe(false);
        expect(isClassAssignmentDateUndecided({})).toBe(false);
        expect(isClassAssignmentDateUndecided(null)).toBe(false);
    });
});

describe('switchConfirmNeeded', () => {
    test('asks only when the work changed and is not submitted', () => {
        expect(switchConfirmNeeded({ projectChanged: true, submissionStatus: null })).toBe(true);
        expect(switchConfirmNeeded({ projectChanged: true, submissionStatus: 'submitted' })).toBe(true);
        expect(switchConfirmNeeded({ projectChanged: false, submissionStatus: null })).toBe(false);
    });

    test('does not ask when nothing changed since submitting (#5301)', () => {
        expect(switchConfirmNeeded({ projectChanged: true, unchangedSinceSubmit: true })).toBe(false);
        expect(switchConfirmNeeded({ projectChanged: true, unchangedSinceSubmit: false })).toBe(true);
    });
});

describe('switchFromSubmitted', () => {
    test('is true when the current assignment is submitted or returned', () => {
        expect(switchFromSubmitted({ submissionStatus: 'submitted' })).toBe(true);
        expect(switchFromSubmitted({ submissionStatus: 'returned' })).toBe(true);
    });

    test('is false when the current assignment is not submitted yet', () => {
        expect(switchFromSubmitted({ submissionStatus: null })).toBe(false);
        expect(switchFromSubmitted({ submissionStatus: null, classAssignments: list, classroomId: 'a2' })).toBe(
            false,
        );
        expect(switchFromSubmitted({})).toBe(false);
    });

    test("falls back to the list's status while the submission status is not read yet", () => {
        expect(switchFromSubmitted({ submissionStatus: null, classAssignments: list, classroomId: 'a0' })).toBe(true);
        expect(
            switchFromSubmitted({
                submissionStatus: null,
                classAssignments: { assignments: [{ classroomId: 'r1', status: 'returned' }] },
                classroomId: 'r1',
            }),
        ).toBe(true);
    });
});

describe('class seat ids', () => {
    test('remembers per class with the seat number', () => {
        const ids = rememberClassSeatIdIn({}, 'g1', 3, 'abc');
        expect(ids).toEqual({ 'group:g1': { seatNumber: 3, classSeatId: 'abc' } });
        expect(recallClassSeatIdFrom(ids, 'g1', 3)).toBe('abc');
    });

    test('does not hand the mark to another seat number', () => {
        const ids = rememberClassSeatIdIn({}, 'g1', 3, 'abc');
        expect(recallClassSeatIdFrom(ids, 'g1', 4)).toBeNull();
        expect(recallClassSeatIdFrom(ids, 'g2', 3)).toBeNull();
    });

    test('forgets the mark of a freed seat only', () => {
        const ids = rememberClassSeatIdIn({}, 'g1', 3, 'abc');
        expect(forgetClassSeatIdIn(ids, 'g1', 4)).toEqual(ids);
        expect(forgetClassSeatIdIn(ids, 'g1', 3)).toEqual({});
    });

    test('ignores bad input', () => {
        expect(rememberClassSeatIdIn({}, null, 3, 'abc')).toEqual({});
        expect(rememberClassSeatIdIn({}, 'g1', 3, null)).toEqual({});
        expect(parseClassSeatIds('{bad')).toEqual({});
        expect(parseClassSeatIds('[]')).toEqual({});
        expect(parseClassSeatIds(JSON.stringify({ 'group:g1': { seatNumber: 3, classSeatId: 'x' }, y: 1 }))).toEqual({
            'group:g1': { seatNumber: 3, classSeatId: 'x' },
        });
    });
});

describe('evaluateSwitchKickPoll', () => {
    test('approved when the seat is free', () => {
        expect(evaluateSwitchKickPoll({ seatFree: true, requestActive: false })).toBe('approved');
    });
    test('rejected when the request is gone and the seat is still taken', () => {
        expect(evaluateSwitchKickPoll({ seatFree: false, requestActive: false })).toBe('rejected');
    });
    test('waiting otherwise', () => {
        expect(evaluateSwitchKickPoll({ seatFree: false, requestActive: true })).toBe('waiting');
        expect(evaluateSwitchKickPoll(null)).toBeNull();
    });
});

describe('classStreamOf (#3810)', () => {
    const tz = 'Asia/Tokyo';
    const now = Date.parse('2026-10-27T09:00:00+09:00');
    const lessons = {
        groupId: 'g1',
        className: '6年1組',
        topics: [],
        todayAssignmentId: null,
        assignments: [
            { classroomId: 'c1', name: '第1時', topic: null, sortDate: '2026-10-13', status: 'returned' },
            { classroomId: 'c2', name: '第2時', topic: null, sortDate: '2026-10-20', status: 'inProgress' },
            { classroomId: 'c3', name: '第3時', topic: null, sortDate: '2026-10-27', status: 'todo' },
            { classroomId: 'c4', name: '第4時', topic: null, sortDate: '2026-11-03', status: 'todo' },
        ],
    };
    const streamOf = (data, opts) => classStreamOf(data, { now, timeZone: tz, ...opts });

    test('today is the date-based one even when joined with an older assignment', () => {
        const stream = streamOf(lessons, { currentClassroomId: 'c1', joinedToday: true });
        expect(stream.today.assignment.classroomId).toBe('c3');
        expect(stream.today.isCurrent).toBe(false);
        expect(stream.today.kind).toBe('new');
        expect(stream.today.dateLabel).toBe('10/27');
    });

    test('two lessons today: today is the smaller session number (#3920)', () => {
        const data = {
            ...lessons,
            assignments: [
                ...lessons.assignments,
                { classroomId: 'c5', name: 'あ', topic: null, sortDate: '2026-10-27', status: 'todo' },
            ],
        };
        const stream = streamOf(data, { currentClassroomId: 'c1', numberOf: { c3: 3, c5: 5 } });
        expect(stream.today.assignment.classroomId).toBe('c3');
    });

    test('previous is the newest past assignment other than today, with its status', () => {
        const stream = streamOf(lessons, { currentClassroomId: 'c1', joinedToday: true });
        expect(stream.previous.assignment.classroomId).toBe('c2');
        expect(stream.previous.dateLabel).toBe('10/20');
        expect(stream.previous.isCurrent).toBe(false);
        expect(stream.previous.needsSubmit).toBe(true);
    });

    test('a submitted or returned previous does not ask to submit', () => {
        const data = {
            ...lessons,
            assignments: lessons.assignments.map((a) => (a.classroomId === 'c2' ? { ...a, status: 'submitted' } : a)),
        };
        expect(streamOf(data, { currentClassroomId: 'c3', joinedToday: true }).previous.needsSubmit).toBe(false);
    });

    test('no previous when the seat has no record of the previous assignment (absent, a new seat: #3864)', () => {
        const data = {
            ...lessons,
            assignments: lessons.assignments.map((a) => (a.classroomId === 'c2' ? { ...a, status: 'todo' } : a)),
        };
        const stream = streamOf(data, { currentClassroomId: 'c3', joinedToday: true });
        expect(stream.previous).toBeNull();
        // It does not fall back to an older one either.
        expect(stream.today.assignment.classroomId).toBe('c3');
        const noStatus = {
            ...lessons,
            assignments: lessons.assignments.map((a) => {
                if (a.classroomId !== 'c2') return a;
                const { status, ...rest } = a; // eslint-disable-line no-unused-vars
                return rest;
            }),
        };
        expect(streamOf(noStatus, { currentClassroomId: 'c3', joinedToday: true }).previous).toBeNull();
    });

    test('the first lesson has no previous', () => {
        const data = { ...lessons, assignments: lessons.assignments.slice(2) };
        const stream = streamOf(data, { currentClassroomId: 'c3', joinedToday: true });
        expect(stream.previous).toBeNull();
        expect(stream.today.isCurrent).toBe(true);
    });

    test('the pinned assignment is today', () => {
        const stream = streamOf({ ...lessons, todayAssignmentId: 'c2' }, { currentClassroomId: 'c1' });
        expect(stream.today.assignment.classroomId).toBe('c2');
        expect(stream.today.kind).toBe('continue');
        // c3 (todo, after the pinned today) is skipped; the lesson before today, 第1時, is the previous (#4141).
        expect(stream.previous.assignment.classroomId).toBe('c1');
        expect(stream.previous.isCurrent).toBe(true);
        const worked = {
            ...lessons,
            todayAssignmentId: 'c2',
            assignments: lessons.assignments.map((a) =>
                a.classroomId === 'c3' ? { ...a, status: 'inProgress' } : a,
            ),
        };
        expect(streamOf(worked, { currentClassroomId: 'c1' }).previous.assignment.classroomId).toBe('c3');
    });

    describe('an earlier assignment pinned as today (#3897)', () => {
        // The teacher pins 第2時 (10/20) as today; the seat's open assignment is 第3時 (10/27, today's lesson date).
        const pinnedEarlier = {
            ...lessons,
            todayAssignmentId: 'c2',
            assignments: lessons.assignments.map((a) => (a.classroomId === 'c3' ? { ...a, status: 'submitted' } : a)),
        };

        test('the open assignment after the pinned one is the current line, not the previous one', () => {
            const stream = streamOf(pinnedEarlier, { currentClassroomId: 'c3' });
            expect(stream.today.assignment.classroomId).toBe('c2');
            // The open c3 is skipped; the worked lesson before the pinned today is the previous (#4141).
            expect(stream.previous.assignment.classroomId).toBe('c1');
            expect(stream.previous.isCurrent).toBe(false);
            expect(stream.current).toEqual({
                assignment: pinnedEarlier.assignments[2],
                isCurrent: true,
                dateLabel: '10/27',
            });
        });

        test('an assignment after the pinned one that is not open stays the previous line', () => {
            const stream = streamOf(pinnedEarlier, { currentClassroomId: 'c1' });
            expect(stream.previous.assignment.classroomId).toBe('c3');
            expect(stream.previous.isCurrent).toBe(false);
            expect(stream.current.assignment.classroomId).toBe('c1');
        });

        test('the open previous before the pinned one stays the previous line', () => {
            const data = { ...lessons, todayAssignmentId: 'c4' };
            const stream = streamOf(data, { currentClassroomId: 'c3' });
            // c3 is todo in this seat (#3864) → no previous; the open c3 is the current line.
            expect(stream.previous).toBeNull();
            const worked = {
                ...data,
                assignments: data.assignments.map((a) =>
                    a.classroomId === 'c3' ? { ...a, status: 'inProgress' } : a,
                ),
            };
            const streamWorked = streamOf(worked, { currentClassroomId: 'c3' });
            expect(streamWorked.previous.assignment.classroomId).toBe('c3');
            expect(streamWorked.previous.isCurrent).toBe(true);
            expect(streamWorked.current).toBeNull();
        });

        test('a pinned assignment with an undecided lesson date keeps the open one as the previous line', () => {
            // The pinned today has no lesson date, so the open 第3時 cannot be said to come after it.
            const data = {
                ...pinnedEarlier,
                todayAssignmentId: 'c5',
                assignments: [
                    ...pinnedEarlier.assignments,
                    {
                        classroomId: 'c5',
                        name: '発展',
                        topic: null,
                        sortDate: '2026-10-01T00:00:00.000Z',
                        lessonDateUndecided: true,
                        status: 'todo',
                    },
                ],
            };
            const stream = streamOf(data, { currentClassroomId: 'c3' });
            expect(stream.today.assignment.classroomId).toBe('c5');
            expect(stream.previous.assignment.classroomId).toBe('c3');
            expect(stream.previous.isCurrent).toBe(true);
            expect(stream.current).toBeNull();
        });
    });

    describe('two assignments on the same lesson date as today (#3901)', () => {
        // 第1時 and 第2時 are both on 10/27 (today). The seat has worked on both.
        const sameDay = {
            ...lessons,
            assignments: [
                ...lessons.assignments.filter((a) => a.classroomId !== 'c3'),
                { classroomId: 'd2', name: '第2時', topic: null, sortDate: '2026-10-27', status: 'inProgress' },
                { classroomId: 'd1', name: '第1時', topic: null, sortDate: '2026-10-27', status: 'inProgress' },
            ],
        };
        const numberOf = { d1: 1, d2: 2 };

        test('the open later session is the current line when the earlier one is pinned as today', () => {
            const stream = streamOf({ ...sameDay, todayAssignmentId: 'd1' }, { currentClassroomId: 'd2', numberOf });
            expect(stream.today.assignment.classroomId).toBe('d1');
            // The open d2 is skipped, and the seat's worked 第2時 (10/20) before today is the previous line (#4141).
            expect(stream.previous.assignment.classroomId).toBe('c2');
            expect(stream.previous.dateLabel).toBe('10/20');
            expect(stream.current.assignment.classroomId).toBe('d2');
            expect(stream.current.dateLabel).toBe('10/27');
        });

        test('without a pin, the open later session is the current line, not the previous one', () => {
            const stream = streamOf(sameDay, { currentClassroomId: 'd2', numberOf });
            expect(stream.today.assignment.classroomId).toBe('d1');
            expect(stream.previous.assignment.classroomId).toBe('c2');
            expect(stream.current.assignment.classroomId).toBe('d2');
        });

        test('without the session numbers, today and the previous go by the same order (the name)', () => {
            // By the name 第1時 (d1) comes first and is today, though the server lists it last.
            const stream = streamOf(sameDay, { currentClassroomId: 'd2' });
            expect(stream.today.assignment.classroomId).toBe('d1');
            expect(stream.previous.assignment.classroomId).toBe('c2');
            expect(stream.current.assignment.classroomId).toBe('d2');
        });

        test('the open later session skipped, a todo assignment before today still gives no previous (#3864)', () => {
            // 第2時 (10/20) was not worked on in this seat: no previous line, no going back to 第1時 (10/13).
            const data = {
                ...sameDay,
                assignments: sameDay.assignments.map((a) => (a.classroomId === 'c2' ? { ...a, status: 'todo' } : a)),
            };
            for (const todayAssignmentId of [null, 'd1']) {
                const stream = streamOf({ ...data, todayAssignmentId }, { currentClassroomId: 'd2', numberOf });
                expect(stream.previous).toBeNull();
                expect(stream.current.assignment.classroomId).toBe('d2');
            }
        });

        test('a later session today not worked on yet is skipped for the worked lesson before today (#4141)', () => {
            // The seat opens 第1時 (today). 第2時 of the same day is not held yet (todo): the previous is 10/20.
            const data = {
                ...sameDay,
                assignments: sameDay.assignments.map((a) => (a.classroomId === 'd2' ? { ...a, status: 'todo' } : a)),
            };
            for (const todayAssignmentId of [null, 'd1']) {
                const stream = streamOf({ ...data, todayAssignmentId }, { currentClassroomId: 'd1', numberOf });
                expect(stream.today.assignment.classroomId).toBe('d1');
                expect(stream.today.isCurrent).toBe(true);
                expect(stream.previous.assignment.classroomId).toBe('c2');
                expect(stream.previous.dateLabel).toBe('10/20');
                expect(stream.current).toBeNull();
            }
        });

        test('a later session today the seat worked on is not the previous line, pinned or not (#4195)', () => {
            // The seat worked on 第2時 and moved back to 第1時 (today): 第2時 comes after today's lesson, so the
            // previous is the worked lesson before today (第2時 of 10/20), whatever 第2時 of today's status is.
            for (const status of ['inProgress', 'submitted', 'returned']) {
                const data = {
                    ...sameDay,
                    assignments: sameDay.assignments.map((a) => (a.classroomId === 'd2' ? { ...a, status } : a)),
                };
                for (const todayAssignmentId of [null, 'd1']) {
                    const stream = streamOf({ ...data, todayAssignmentId }, { currentClassroomId: 'd1', numberOf });
                    expect(stream.today.assignment.classroomId).toBe('d1');
                    expect(stream.previous.assignment.classroomId).toBe('c2');
                    expect(stream.previous.dateLabel).toBe('10/20');
                    // 取り組み中 (#4141): it still asks to submit.
                    expect(stream.previous.needsSubmit).toBe(true);
                    // 第2時 of today is reached from the list, not the stream.
                    expect(stream.current).toBeNull();
                }
            }
        });

        test('the open earlier session stays the previous line when the later one is pinned as today', () => {
            const stream = streamOf({ ...sameDay, todayAssignmentId: 'd2' }, { currentClassroomId: 'd1', numberOf });
            expect(stream.previous.assignment.classroomId).toBe('d1');
            expect(stream.previous.isCurrent).toBe(true);
            expect(stream.current).toBeNull();
        });

        test('the previous on the same day is the latest session before today, not the last in the server order', () => {
            const data = {
                ...sameDay,
                todayAssignmentId: 'd3',
                assignments: [
                    ...sameDay.assignments,
                    { classroomId: 'd3', name: '第3時', topic: null, sortDate: '2026-10-27', status: 'todo' },
                ],
            };
            const stream = streamOf(data, { currentClassroomId: 'c1', numberOf: { ...numberOf, d3: 3 } });
            expect(stream.previous.assignment.classroomId).toBe('d2');
        });

        test('a pinned today without a readable lesson date keeps the open one as the previous line', () => {
            // No sortDate (and no createdAt): the open 第2時 cannot be said to come after it.
            const data = {
                ...sameDay,
                todayAssignmentId: 'd0',
                assignments: [
                    ...sameDay.assignments,
                    { classroomId: 'd0', name: '第0時', topic: null, status: 'todo' },
                ],
            };
            const stream = streamOf(data, { currentClassroomId: 'd2', numberOf });
            expect(stream.today.assignment.classroomId).toBe('d0');
            expect(stream.previous.assignment.classroomId).toBe('d2');
            expect(stream.previous.isCurrent).toBe(true);
        });
    });

    test('today just joined is a new assignment; joined on an earlier day it is a continuation', () => {
        const joined = { ...lessons, assignments: lessons.assignments.map((a) => ({ ...a, status: 'inProgress' })) };
        expect(streamOf(joined, { currentClassroomId: 'c3', joinedToday: true }).today.kind).toBe('new');
        expect(streamOf(joined, { currentClassroomId: 'c3', joinedToday: false }).today.kind).toBe('continue');
        expect(streamOf(joined, { currentClassroomId: 'c1', joinedToday: true }).today.kind).toBe('continue');
    });

    test('submitted today is a continuation', () => {
        const data = {
            ...lessons,
            assignments: lessons.assignments.map((a) => (a.classroomId === 'c3' ? { ...a, status: 'submitted' } : a)),
        };
        expect(streamOf(data, { currentClassroomId: 'c3', joinedToday: true }).today.kind).toBe('continue');
    });

    test('no stream without today (no pin, no lesson date) or outside a class', () => {
        const undecided = {
            ...lessons,
            assignments: lessons.assignments.map((a) => ({ ...a, lessonDateUndecided: true })),
        };
        expect(streamOf(undecided, { currentClassroomId: 'c1' })).toBeNull();
        expect(streamOf({ groupId: null, assignments: [] }, { currentClassroomId: 'c1' })).toBeNull();
        expect(streamOf(null, { currentClassroomId: 'c1' })).toBeNull();
    });

    test('the open assignment that is neither today nor previous is the current card (#3854)', () => {
        const stream = streamOf(lessons, { currentClassroomId: 'c1', joinedToday: false });
        expect(stream.current.assignment.classroomId).toBe('c1');
        expect(stream.current.isCurrent).toBe(true);
        expect(stream.current.dateLabel).toBe('10/13');
        // Whether it can still be submitted comes from the session, not the list (#3916): no needsSubmit.
        expect(stream.current).not.toHaveProperty('needsSubmit');
    });

    test('no current card when the open assignment is today or previous (#3854)', () => {
        expect(streamOf(lessons, { currentClassroomId: 'c3' }).current).toBeNull();
        expect(streamOf(lessons, { currentClassroomId: 'c2' }).current).toBeNull();
    });

    test('right after moving from the list to a later assignment, it is the current line (#3898)', () => {
        // 第4時 (11/03) is neither today (第3時) nor previous (第2時). The move sets joinedAt to now and the
        // seat has not worked on it (todo): it is still the current line, with its date, to keep or submit.
        const stream = streamOf(lessons, { currentClassroomId: 'c4', joinedToday: true });
        expect(stream.today.assignment.classroomId).toBe('c3');
        expect(stream.today.isCurrent).toBe(false);
        expect(stream.previous.assignment.classroomId).toBe('c2');
        expect(stream.current).toEqual({
            assignment: lessons.assignments[3],
            isCurrent: true,
            dateLabel: '11/3',
        });
    });

    test('right after moving to today or the previous assignment, no current line (#3898)', () => {
        const toToday = streamOf(lessons, { currentClassroomId: 'c3', joinedToday: true });
        expect(toToday.today.isCurrent).toBe(true);
        expect(toToday.current).toBeNull();
        const toPrevious = streamOf(lessons, { currentClassroomId: 'c2', joinedToday: true });
        expect(toPrevious.previous.isCurrent).toBe(true);
        expect(toPrevious.current).toBeNull();
    });

    test('the open assignment missing from the list still gets a current card without a date (#3854)', () => {
        const stream = streamOf(lessons, { currentClassroomId: 'gone' });
        expect(stream.current).toEqual({
            assignment: { classroomId: 'gone' },
            isCurrent: true,
            dateLabel: null,
        });
        expect(streamOf(lessons, { currentClassroomId: null }).current).toBeNull();
    });

    test('the open assignment past its storage period gets no current card, today still shows (#3877)', () => {
        // The server lists only live assignments and says the open one expired (currentExpired).
        const data = { ...lessons, currentExpired: true };
        const stream = streamOf(data, { currentClassroomId: 'gone' });
        expect(stream.current).toBeNull();
        expect(stream.today.assignment.classroomId).toBe('c3');
        expect(stream.today.isCurrent).toBe(false);
    });

    test('an undecided today has no date label', () => {
        const data = {
            ...lessons,
            todayAssignmentId: 'c4',
            assignments: lessons.assignments.map((a) =>
                a.classroomId === 'c4' ? { ...a, lessonDateUndecided: true } : a,
            ),
        };
        expect(streamOf(data, { currentClassroomId: 'c1' }).today.dateLabel).toBeNull();
    });
});

describe('isJoinedOn (#3810)', () => {
    test('compares the local date of the join with now', () => {
        const now = Date.parse('2026-10-27T09:00:00+09:00');
        expect(isJoinedOn('2026-10-27T00:30:00+09:00', now, 'Asia/Tokyo')).toBe(true);
        expect(isJoinedOn('2026-10-26T23:30:00+09:00', now, 'Asia/Tokyo')).toBe(false);
        expect(isJoinedOn(null, now, 'Asia/Tokyo')).toBe(false);
        expect(isJoinedOn('nope', now, 'Asia/Tokyo')).toBe(false);
    });
});

describe('isClassStreamPhase / classAssignmentsBackPhaseOf (#3846)', () => {
    test.each(['student-joined', 'student-status'])('%s shows the stream and the list goes back to it', (phase) => {
        expect(isClassStreamPhase(phase, false)).toBe(true);
        expect(classAssignmentsBackPhaseOf(phase, false)).toBe(phase);
    });

    test('the assignment panel right after joining or moving shows the stream', () => {
        expect(isClassStreamPhase('student-assignment', false)).toBe(true);
        expect(classAssignmentsBackPhaseOf('student-assignment', false)).toBe('student-assignment');
    });

    test('the assignment panel reopened from 「課題を見る」 does not (the list goes back to the welcome back screen)', () => {
        expect(isClassStreamPhase('student-assignment', true)).toBe(false);
        expect(classAssignmentsBackPhaseOf('student-assignment', true)).toBe('student-status');
    });

    test('other screens do not', () => {
        expect(isClassStreamPhase('student-submit-confirm', false)).toBe(false);
        expect(classAssignmentsBackPhaseOf('student-class-assignments', false)).toBe('student-status');
    });
});
