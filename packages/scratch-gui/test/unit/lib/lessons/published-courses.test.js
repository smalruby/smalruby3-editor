// 公開したコースのレッスン・チャレンジを消さない・変えない・互換性の無い形で足さないことを確かめる
// （決まりは .claude/rules/scratch-gui/lessons.md）。
//
// published-courses.json は公開した構成の台帳（コース → レッスン → チャレンジの並び。発展は「 (advanced)」）。
// 足したものを台帳に書くとき: UPDATE_PUBLISHED_COURSES=1 npm exec jest -- --runInBand <このファイル>
// 互換性の無い変更があると書かずに落ちる。台帳を手で直して通さない。
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { COURSES, courseLessons } from '../../../../src/lib/lessons/courses';
import { PUBLISHED_LESSON_IDS } from '../../../../src/lib/lessons/lesson-ids';

const LEDGER = path.join(__dirname, 'published-courses.json');
const ADVANCED = ' (advanced)';

const currentCourses = () =>
    Object.fromEntries(
        COURSES.map((course) => [
            course.id,
            Object.fromEntries(
                courseLessons(course).map((lesson) => [
                    lesson.id,
                    lesson.challenges.map((c) => (c.advanced ? `${c.id}${ADVANCED}` : c.id)),
                ]),
            ),
        ]),
    );

/**
 * 公開した構成と今の構成を比べ、授業の途中の先生と生徒が困る変更を挙げる。
 * @param {object} published - 公開した構成（コース → レッスン → チャレンジの並び）。
 * @param {object} current - 今の構成（同じ形）。
 * @returns {string[]} 互換性の無い変更（無ければ空）。
 */
const incompatibleChanges = (published, current) => {
    const problems = [];
    for (const [courseId, lessons] of Object.entries(published)) {
        const now = current[courseId];
        if (!now) {
            problems.push(`${courseId}: コースが消えた`);
            continue;
        }
        const lessonIds = Object.keys(lessons);
        if (JSON.stringify(Object.keys(now)) !== JSON.stringify(lessonIds)) {
            problems.push(`${courseId}: レッスンが消えた・増えた・並びが変わった`);
        }
        for (const lessonId of lessonIds.filter((id) => now[id])) {
            const before = lessons[lessonId];
            const kept = now[lessonId].slice(0, before.length);
            const added = now[lessonId].slice(before.length);
            if (JSON.stringify(kept) !== JSON.stringify(before)) {
                problems.push(
                    `${courseId}/${lessonId}: チャレンジが消えた・並びか番号が変わった・必須と発展が変わった`,
                );
            }
            for (const id of added.filter((c) => !c.endsWith(ADVANCED))) {
                problems.push(`${courseId}/${lessonId}/${id}: 必須のチャレンジが増えた`);
            }
        }
    }
    return problems;
};

describe('the published courses stay the same for the classes that are using them', () => {
    let published = JSON.parse(readFileSync(LEDGER, 'utf8'));
    const current = currentCourses();

    if (process.env.UPDATE_PUBLISHED_COURSES && incompatibleChanges(published, current).length === 0) {
        writeFileSync(LEDGER, `${JSON.stringify(current, null, 4)}\n`);
        published = current;
    }

    test('no published lesson or challenge is removed, moved, renumbered or made required', () => {
        expect(incompatibleChanges(published, current)).toEqual([]);
    });

    test('the ledger has every course as it is now', () => {
        expect(current).toEqual(published);
    });

    test('no published id is removed or renamed (LESSON_ID_ALIASES does not make a removal acceptable)', () => {
        const ids = {
            courses: COURSES.map((c) => c.id),
            lessons: COURSES.flatMap((c) => courseLessons(c).map((l) => l.id)),
            challenges: COURSES.flatMap((c) => courseLessons(c).flatMap((l) => l.challenges.map((ch) => ch.id))),
        };
        for (const [kind, list] of Object.entries(PUBLISHED_LESSON_IDS)) {
            expect(list.filter((id) => !ids[kind].includes(id))).toEqual([]);
        }
    });
});

describe('incompatibleChanges', () => {
    const published = { course: { l1: ['a', 'b', 'c (advanced)'], l2: ['d'] } };
    const withL1 = (l1) => ({ course: { ...published.course, l1 } });

    test.each([
        ['nothing changed', published],
        ['a new course', { ...published, other: { x1: ['x'] } }],
        ['an advanced challenge at the end of a lesson', withL1(['a', 'b', 'c (advanced)', 'n (advanced)'])],
    ])('accepts: %s', (_name, current) => {
        expect(incompatibleChanges(published, current)).toEqual([]);
    });

    test.each([
        ['a removed course', {}],
        ['a removed lesson', { course: { l1: published.course.l1 } }],
        ['a new lesson', { course: { ...published.course, l3: ['e'] } }],
        ['a removed challenge', withL1(['a', 'c (advanced)'])],
        ['a renamed challenge', withL1(['a', 'b2', 'c (advanced)'])],
        ['reordered challenges', withL1(['b', 'a', 'c (advanced)'])],
        ['an advanced challenge in the middle', withL1(['a', 'b', 'n (advanced)', 'c (advanced)'])],
        ['a new required challenge', withL1(['a', 'b', 'c (advanced)', 'n'])],
        ['an advanced challenge made required', withL1(['a', 'b', 'c'])],
    ])('rejects: %s', (_name, current) => {
        expect(incompatibleChanges(published, current)).not.toEqual([]);
    });
});
