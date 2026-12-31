/* eslint-env jest */
/**
 * 同じ題材の 2 つの年度版（`chat` 8 時間・`chat-2027` 10 時間）が同じクラスにあっても混ざらないこと（#5550・A6）。
 * 公開している目録で、先生の画面と生徒の画面の両方の判断を見る。
 */
import publishedIndex from '../../../../../assignments/index.json';
import { classStreamOf, todayAssignmentOf } from '../../../src/lib/classroom-class-assignments.js';
import {
    newerStandardVersion,
    standardCreatedCounts,
    standardMarkNumbers,
    standardTimeNumbers,
    standardTimesOf,
    standardUnitNames,
} from '../../../src/lib/classroom-standard-assignments.js';
import { planLeft } from '../../../src/lib/classroom-standard-plan.js';
import { nextLessonFrom, streamTodayAssignment } from '../../../src/lib/classroom-today-assignment.js';

const unitNamed = (name) => publishedIndex.units.find((u) => u.name === name);
const CHAT = unitNamed('chat');
const CHAT_2027 = unitNamed('chat-2027');
const noon = (y, m, d) => new Date(y, m - 1, d, 12).getTime();

// 第 n 時の課題。`id` は `chat-3` のように単元と番号で読める形にする。
const lesson = (unit, n, over = {}) => ({
    classroomId: `${unit.name}#${n}`,
    assignmentName: standardTimesOf(unit)[n - 1].title,
    name: standardTimesOf(unit)[n - 1].title,
    groupId: 'g1',
    status: 'active',
    hasAssignment: true,
    topic: null,
    sortDate: `2026-10-01T00:00:${String(n).padStart(2, '0')}.000Z`,
    lessonDateUndecided: true,
    standardSource: { id: standardTimesOf(unit)[n - 1].id, version: unit.version },
    ...over,
});
const on = (date) => ({ sortDate: date, lessonDateUndecided: false });
const all = (unit, over = {}) => standardTimesOf(unit).map((_, i) => lesson(unit, i + 1, over));
const group = (over = {}) => ({ groupId: 'g1', topics: [], todayAssignmentId: null, ...over });
const replace = (rows, ...changed) =>
    rows.map((row) => changed.find((c) => c.classroomId === row.classroomId) || row);

const teacher = (g, rows, now) => {
    const options = {
        numberOf: standardTimeNumbers(rows, publishedIndex),
        unitOf: standardUnitNames(rows, publishedIndex),
    };
    const today = streamTodayAssignment(g, rows, now, options);
    const next = nextLessonFrom(g, rows, today, now, options);
    return {
        today: today && today.classroom.classroomId,
        next: next && (next.classroom ? next.classroom.classroomId : 'end'),
    };
};
// 生徒の一覧の `status` は自分の状態で、応答には先生だけの値が無い。
const student = (g, rows, now) => {
    const data = {
        groupId: 'g1',
        topics: g.topics,
        todayAssignmentId: g.todayAssignmentId,
        assignments: rows.map(({ status, assignmentName, ...row }) => ({ ...row, status: 'todo' })),
    };
    const numberOf = standardTimeNumbers(data.assignments, publishedIndex);
    const today = todayAssignmentOf(data, now, { numberOf });
    const stream = classStreamOf(data, { currentClassroomId: null, now, numberOf });
    const id = today && today.assignment.classroomId;
    expect(stream ? stream.today.assignment.classroomId : null).toBe(id);
    return id;
};

describe('standardUnitNames', () => {
    test('gives the unit of each assignment, without mixing chat and chat-2027', () => {
        const rows = [lesson(CHAT, 1), lesson(CHAT_2027, 1), { classroomId: 'own' }];
        expect(standardUnitNames(rows, publishedIndex)).toEqual({ 'chat#1': 'chat', 'chat-2027#1': 'chat-2027' });
    });

    test('is empty without the catalog', () => {
        expect(standardUnitNames([lesson(CHAT, 1)], null)).toEqual({});
        expect(standardUnitNames(null, publishedIndex)).toEqual({});
    });
});

describe('the next lesson of a class without topics stays in the unit (A6)', () => {
    const both = [...all(CHAT_2027), ...all(CHAT)];

    test('every session of the 8 hours goes on to the next one of the 8 hours', () => {
        for (let n = 1; n < standardTimesOf(CHAT).length; n++) {
            const rows = both.map((row) => {
                const at = all(CHAT).findIndex((c) => c.classroomId === row.classroomId);
                return at >= 0 && at < n ? { ...row, ...on(`2026-11-${String(at + 1).padStart(2, '0')}`) } : row;
            });
            const g = group({ todayAssignmentId: `chat#${n}` });
            expect(teacher(g, rows, noon(2026, 11, n + 5)).next).toBe(`chat#${n + 1}`);
        }
    });

    test('the same for the 10 hours', () => {
        const rows = replace(both, lesson(CHAT_2027, 1, on('2027-04-12')));
        expect(teacher(group(), rows, noon(2027, 4, 19))).toEqual({ today: 'chat-2027#1', next: 'chat-2027#2' });
    });

    test('the lesson before 1 April goes on after it', () => {
        const rows = replace(both, lesson(CHAT, 1, on('2027-03-29')));
        expect(teacher(group(), rows, noon(2027, 4, 5))).toEqual({ today: 'chat#1', next: 'chat#2' });
    });

    test('not before 5 days', () => {
        const rows = replace(both, lesson(CHAT, 1, on('2026-11-02')));
        expect(teacher(group(), rows, noon(2026, 11, 6)).next).toBeNull();
        expect(teacher(group(), rows, noon(2026, 11, 7)).next).toBe('chat#2');
    });

    test('the rest of the unit in its topic comes before another unit without a topic', () => {
        // 第 1 時だけを先に 1 つで作り（トピックなし）、残りをまとめて作った（トピックあり）クラス。
        const g = group({ topics: [CHAT.title] });
        const rows = [
            lesson(CHAT, 1, on('2026-11-02')),
            ...all(CHAT, { topic: CHAT.title }).slice(1),
            ...all(CHAT_2027),
        ];
        expect(teacher(g, rows, noon(2026, 11, 9)).next).toBe('chat#2');
    });

    test('at the end of the unit, what is left without a topic is offered as before', () => {
        const done = lesson(CHAT, 8, on('2026-11-02'));
        expect(teacher(group(), [done, ...all(CHAT_2027)], noon(2026, 11, 9)).next).toBe('chat-2027#1');
        expect(teacher(group(), [done], noon(2026, 11, 9)).next).toBeNull();
    });

    test('an assignment of the teacher’s own, and a class whose catalog is not read, choose as before', () => {
        const own = { classroomId: 'own', groupId: 'g1', status: 'active', topic: null, ...on('2026-11-02') };
        expect(teacher(group(), [own, lesson(CHAT, 2)], noon(2026, 11, 9)).next).toBe('chat#2');
        const rows = [lesson(CHAT, 1, on('2026-11-02')), lesson(CHAT, 2)];
        const today = streamTodayAssignment(group(), rows, noon(2026, 11, 9));
        expect(nextLessonFrom(group(), rows, today, noon(2026, 11, 9)).classroom.classroomId).toBe('chat#2');
    });

    test('a class with topics is decided by the topic, as before', () => {
        const g = group({ topics: [CHAT_2027.title, CHAT.title] });
        const rows = replace(
            [...all(CHAT_2027, { topic: CHAT_2027.title }), ...all(CHAT, { topic: CHAT.title })],
            lesson(CHAT, 1, { topic: CHAT.title, ...on('2026-11-02') }),
        );
        expect(teacher(g, rows, noon(2026, 11, 9)).next).toBe('chat#2');
        const last = rows.filter((row) => !row.classroomId.startsWith('chat#') || row.classroomId === 'chat#1');
        expect(teacher(g, last, noon(2026, 11, 9)).next).toBe('end');
    });
});

describe('today’s assignment is the same for the teacher and the students (A6)', () => {
    const both = [...all(CHAT_2027), ...all(CHAT)];

    test('the undecided sessions of the other unit are never today’s', () => {
        const rows = replace(both, lesson(CHAT, 3, on('2027-03-29')));
        for (const now of [noon(2027, 3, 29), noon(2027, 3, 31), noon(2027, 4, 1), noon(2027, 4, 5)]) {
            expect(teacher(group(), rows, now).today).toBe('chat#3');
            expect(student(group(), rows, now)).toBe('chat#3');
        }
    });

    test('the pin decides when both units have a lesson on the same day', () => {
        const rows = replace(both, lesson(CHAT, 3, on('2027-04-12')), lesson(CHAT_2027, 1, on('2027-04-12')));
        for (const id of ['chat#3', 'chat-2027#1']) {
            const g = group({ todayAssignmentId: id });
            expect(teacher(g, rows, noon(2027, 4, 12)).today).toBe(id);
            expect(student(g, rows, noon(2027, 4, 12))).toBe(id);
        }
        // 📌 が無い・外れたときも、先生と生徒で同じものになる（第何時の小さいほう）。
        expect(teacher(group(), rows, noon(2027, 4, 12)).today).toBe('chat-2027#1');
        expect(student(group(), rows, noon(2027, 4, 12))).toBe('chat-2027#1');
    });

    test('going on to the next session moves both screens together', () => {
        const g = group({ todayAssignmentId: 'chat#4' });
        const rows = replace(both, lesson(CHAT, 3, on('2027-03-29')), lesson(CHAT, 4, on('2027-04-05')));
        expect(teacher(g, rows, noon(2027, 4, 5))).toEqual({ today: 'chat#4', next: null });
        expect(student(g, rows, noon(2027, 4, 5))).toBe('chat#4');
    });
});

describe('a class in the middle of the 8 hours stays as it is with the 10 hours beside it (A6)', () => {
    const half = all(CHAT).slice(0, 3);
    const mixed = [...half, lesson(CHAT_2027, 1), lesson(CHAT_2027, 2)];

    test('the marks, the numbers and the created counts of the 8 hours', () => {
        const only = (values) => Object.fromEntries(Object.entries(values).filter(([id]) => /^chat(#|-(?!2027))/.test(id)));
        expect(only(standardMarkNumbers(mixed, publishedIndex))).toEqual(standardMarkNumbers(half, publishedIndex));
        expect(only(standardTimeNumbers(mixed, publishedIndex))).toEqual({ 'chat#1': 1, 'chat#2': 2, 'chat#3': 3 });
        expect(only(standardCreatedCounts(mixed, publishedIndex))).toEqual(
            standardCreatedCounts(half, publishedIndex),
        );
    });

    test('what is left to make, from the mark on this browser', () => {
        const plan = { units: ['chat'], unsent: [] };
        expect(planLeft({ index: publishedIndex, plan, classrooms: mixed })).toEqual({
            units: ['chat'],
            left: 5,
            finished: [],
        });
    });

    test('the notice of a new version never points to the other unit', () => {
        expect(newerStandardVersion({ id: 'chat-intro', version: CHAT.version }, publishedIndex)).toBeNull();
        // 1.0.1 で変わったのは先生用の 9・11 ページだけ。変わっていない時間には知らせない
        expect(newerStandardVersion({ id: 'chat-2027-find-someone', version: '1.0.0' }, publishedIndex)).toBeNull();
        expect(newerStandardVersion({ id: 'chat-2027-build', version: '1.0.0' }, publishedIndex)).toBe(
            CHAT_2027.version,
        );
    });
});
