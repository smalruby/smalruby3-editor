/* eslint-env jest */
/**
 * Google Classroom のクラスをまとめて取り込むときの判断（EPIC #5413 の P1〜P4・P7・P13）。
 */
import {
    buildImportRequest,
    classifyCourses,
    courseGrade,
    findImportedGroup,
    groupCourses,
    hasClassOfYear,
    isPastYearCourse,
    matchCourses,
    seatNoteOf,
} from '../../../src/lib/classroom-google-import.js';

const YEAR = 2027;
let seq = 0;
const course = (name, section = null, over = {}) => ({
    courseId: `c${++seq}`,
    name,
    section,
    studentCount: 30,
    creationTime: '2027-04-01T01:00:00.000Z',
    ...over,
});
const imported = (c, over = {}) => ({
    groupId: `g-${c.courseId}`,
    googleClassroomCourseId: c.courseId,
    status: 'active',
    year: YEAR,
    ...over,
});
const names = (sections) => sections.map((s) => [s.key, s.items.map((i) => i.course.section || i.course.name)]);
const classify = (courses, groups = []) => classifyCourses(courses, { groups, year: YEAR });

describe('courseGrade', () => {
    test.each([
        ['技術', '2年1組', 2],
        ['技術2027', '１年２組', 1],
        ['技術 ３年１組', null, 3],
        ['技術', '2-1', 2],
        ['技術', '３－２', 3],
        ['技術', '３ー２', 3],
        ['技術 2-10', null, 2],
        ['技術2027-2-1', null, 2],
        ['令和9年 技術', '1年3組', 1],
        ['R9 2年1組', null, 2],
        ['R9-2年1組', null, 2],
    ])('reads the grade of 「%s」「%s」', (name, section, grade) => {
        expect(courseGrade(course(name, section))).toBe(grade);
    });

    test.each([
        ['2026年度 技術', null],
        ['技術', '2027年度'],
        ['技術2027', null],
        ['令和9年度 技術', null],
        ['令和9年 技術', null],
        ['技術A', '火曜'],
        ['技術', '12年'],
    ])('reads no grade in 「%s」「%s」', (name, section) => {
        expect(courseGrade(course(name, section))).toBeNull();
    });
});

describe('isPastYearCourse', () => {
    test.each([
        ['技術2026', '2年1組', true],
        ['技術', '２０２６年度', true],
        ['令和8年度 技術', null, true],
        ['R8年度 技術', null, true],
        ['技術2027', null, false],
        ['2026-2027 技術', null, false],
        ['令和9年度 技術', null, false],
        ['技術', '2年1組', false],
        ['技術120261', null, false],
    ])('「%s」「%s」 → %s', (name, section, expected) => {
        expect(isPastYearCourse(course(name, section), YEAR)).toBe(expected);
    });
});

describe('matchCourses (P2・P3)', () => {
    const list = [
        course('技術2027', '１年１組'),
        course('技術2027', '２年１組'),
        course('学級活動', '２年１組'),
        course('中2', '技術 火曜'),
    ];

    test('finds the word in the name and in the section', () => {
        const { courses, fallback } = matchCourses(list, '技術');
        expect(courses).toEqual([list[0], list[1], list[3]]);
        expect(fallback).toBe(false);
    });

    test.each(['2年1', '２年１', ' 技術　２年 '])(
        '「%s」 finds a part of the section in half or full width',
        (query) => {
            expect(matchCourses(list, query).courses).toContain(list[1]);
            expect(matchCourses(list, query).courses).not.toContain(list[0]);
        },
    );

    test('an empty box shows every class', () => {
        expect(matchCourses(list, ' ')).toEqual({ courses: list, fallback: false });
    });

    test('shows every class and says so when none matches', () => {
        expect(matchCourses(list, '音楽')).toEqual({ courses: list, fallback: true });
    });

    test('no class at all is not a fallback', () => {
        expect(matchCourses([], '技術')).toEqual({ courses: [], fallback: false });
    });
});

describe('classifyCourses (P4)', () => {
    test('an imported class cannot be chosen, whoever imported it', () => {
        const a = course('技術', '1年1組');
        const [item] = classify([a], [imported(a, { role: 'co-teacher' })]);
        expect(item).toMatchObject({ imported: true, selectable: false, auto: false });
    });

    test('a class imported this year and archived can be chosen by hand only', () => {
        const a = course('技術', '1年1組');
        const archived = imported(a, { status: 'archived' });
        // With one of an earlier year too, the archived one of this year is what the teacher has to know.
        for (const groups of [[archived], [imported(a, { groupId: 'old', year: 2026 }), archived]]) {
            const [item] = classify([a], groups);
            expect(item).toMatchObject({
                imported: false,
                importedArchived: true,
                importedBefore: false,
                selectable: true,
                auto: false,
            });
        }
    });

    test('a class archived and then imported again is an imported one', () => {
        const a = course('技術', '1年1組');
        const [item] = classify([a], [imported(a, { groupId: 'old', status: 'archived' }), imported(a)]);
        expect(item).toMatchObject({ imported: true, importedArchived: false, selectable: false, auto: false });
    });

    test('a class imported in an earlier year can be chosen by hand only', () => {
        const a = course('技術', '1年1組');
        for (const status of ['active', 'archived']) {
            const [item] = classify([a], [imported(a, { year: 2026, status })]);
            expect(item).toMatchObject({
                imported: false,
                importedArchived: false,
                importedBefore: true,
                selectable: true,
                auto: false,
            });
        }
    });

    test('a class with the name of an earlier year is not in 「select all」', () => {
        const [item] = classify([course('技術2026', '2年1組')]);
        expect(item).toMatchObject({ past: true, selectable: true, auto: false });
    });

    test('of two classes with the same name and section, only the newer one is in 「select all」', () => {
        const old = course('技術', '2年1組', { creationTime: '2026-04-02T01:00:00.000Z' });
        const now = course('技術', '２年１組', { creationTime: '2027-04-02T01:00:00.000Z' });
        const other = course('技術', '2年2組');
        const [a, b, c] = classify([old, now, other]);
        expect([a.auto, b.auto, c.auto]).toEqual([false, true, true]);
        expect([a.showCreated, b.showCreated, c.showCreated]).toEqual([true, true, false]);
        expect(a.selectable).toBe(true);
    });
});

describe('groupCourses (P4)', () => {
    test('puts the classes in the order of the grades, then the rest, then the earlier years', () => {
        const items = classify([
            course('技術', '３年１組'),
            course('生徒会'),
            course('技術', '1年2組'),
            course('技術2026', '2年1組'),
            course('技術', '２年１組'),
        ]);
        expect(names(groupCourses(items))).toEqual([
            [1, ['1年2組']],
            [2, ['２年１組']],
            [3, ['３年１組']],
            ['other', ['生徒会']],
            ['past', ['2年1組']],
        ]);
    });

    test('does not divide the classes when no grade can be read', () => {
        const items = classify([course('技術A'), course('技術B')]);
        expect(names(groupCourses(items))).toEqual([['all', ['技術A', '技術B']]]);
    });
});

describe('buildImportRequest (P13)', () => {
    test('takes over the name, the section and the course', () => {
        const a = course(' 技術2027 ', ' １年１組 ', { studentCount: 34 });
        expect(buildImportRequest(a, YEAR)).toEqual({
            name: '技術2027',
            year: YEAR,
            options: { googleClassroomCourseId: a.courseId, section: '１年１組', studentCount: 34 },
        });
    });

    test.each([
        [1, 1],
        [31, 31],
        [50, 50],
        [61, 50],
        [0, 40],
        [undefined, 40],
        [null, 40],
    ])('%s students → %s seats', (studentCount, seats) => {
        expect(buildImportRequest(course('技術', null, { studentCount }), YEAR).options.studentCount).toBe(seats);
    });

    test('cuts the name and the section at 50 characters, and leaves out an empty section', () => {
        const long = buildImportRequest(course('あ'.repeat(60), 'い'.repeat(60)), YEAR);
        expect(long.name).toHaveLength(50);
        expect(long.options.section).toHaveLength(50);
        // An emoji cut in half would be saved as a broken character.
        expect(buildImportRequest(course(`${'a'.repeat(49)}😀`), YEAR).name).toBe('a'.repeat(49));
        expect(buildImportRequest(course('技術'), YEAR).options).not.toHaveProperty('section');
    });
});

describe('findImportedGroup (P7)', () => {
    const a = course('技術');
    test('finds the class of this year by the id of the course', () => {
        const group = imported(a);
        expect(findImportedGroup([imported(course('技術')), group], a.courseId, YEAR)).toBe(group);
    });

    test('a class already moved to the next year counts, an earlier year and an archived class do not', () => {
        const next = imported(a, { year: 2028 });
        expect(findImportedGroup([next], a.courseId, YEAR)).toBe(next);
        const rest = [imported(a, { year: 2026 }), imported(a, { status: 'archived' })];
        expect(findImportedGroup(rest, a.courseId, YEAR)).toBeNull();
    });
});

describe('hasClassOfYear (P1)', () => {
    test.each([
        ['no class', [], false],
        ['an earlier year only', [{ status: 'active', year: 2026 }], false],
        ['a co-managed class of an earlier year only', [{ status: 'active', year: 2026, role: 'co-teacher' }], false],
        ['an archived class of this year only', [{ status: 'archived', year: 2027 }], false],
        ['a class of this year', [{ status: 'active', year: 2027 }], true],
        ['a co-managed class of this year', [{ status: 'active', year: 2027, role: 'co-teacher' }], true],
    ])('%s', (_label, groups, expected) => {
        expect(hasClassOfYear(groups, YEAR)).toBe(expected);
    });
});

describe('seatNoteOf', () => {
    test.each([
        [0, 40, 'unknown'],
        [undefined, 40, 'unknown'],
        [0, 35, null],
        [40, 40, null],
        [50, 50, null],
        [61, 50, 'over'],
    ])('%s students, %s seats: %s', (students, seats, note) => {
        expect(seatNoteOf({ studentCount: students }, { studentCount: seats })).toBe(note);
    });
});
