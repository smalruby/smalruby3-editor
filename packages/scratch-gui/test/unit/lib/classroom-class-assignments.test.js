import {
    classAssignmentSections,
    evaluateSwitchKickPoll,
    forgetClassSeatIdIn,
    isClassAssignmentDateUndecided,
    isClassAssignmentsAvailable,
    lessonDateLabel,
    parseClassSeatIds,
    recallClassSeatIdFrom,
    rememberClassSeatIdIn,
    switchConfirmNeeded,
    todayAssignmentOf,
} from '../../../src/lib/classroom-class-assignments.js';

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

    test('null when the lesson date is undecided (#3604)', () => {
        expect(lessonDateLabel('2026-12-13T00:00:00.000Z', 'Asia/Tokyo', true)).toBeNull();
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
