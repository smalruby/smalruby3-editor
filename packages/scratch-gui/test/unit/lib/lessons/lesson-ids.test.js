// レッスンの URL に使う id を変えないことを確かめる（#2059。docs/lessons/README.md の「レッスンを URL で開く」）。
import { COURSES, courseLessons, findChallenge, findCourse } from '../../../../src/lib/lessons/courses';
import { LESSON_ID_ALIASES, PUBLISHED_LESSON_IDS } from '../../../../src/lib/lessons/lesson-ids';
import { resolveLessonId, resolveLessonUrl } from '../../../../src/lib/lessons/lesson-url';

const currentIds = () => ({
    courses: COURSES.map((c) => c.id),
    lessons: COURSES.flatMap((c) => courseLessons(c).map((l) => l.id)),
    challenges: COURSES.flatMap((c) => courseLessons(c).flatMap((l) => l.challenges.map((ch) => ch.id))),
});

const KINDS = ['courses', 'lessons', 'challenges'];

describe('the ids used in the lesson URLs', () => {
    test.each(KINDS)('every published %s id still opens (as it is, or through the aliases)', (kind) => {
        const current = new Set(currentIds()[kind]);
        const lost = PUBLISHED_LESSON_IDS[kind].filter(
            (id) => !current.has(resolveLessonId(id, LESSON_ID_ALIASES[kind])),
        );
        // 公開した id を消した・変えたときは、lesson-ids.js の LESSON_ID_ALIASES で今の id へつなぐ
        expect(lost).toEqual([]);
    });

    test.each(KINDS)('every %s id is in the published list', (kind) => {
        const published = new Set(PUBLISHED_LESSON_IDS[kind]);
        const missing = currentIds()[kind].filter((id) => !published.has(id));
        // 足したコース・レッスン・チャレンジの id を lesson-ids.js の PUBLISHED_LESSON_IDS に足す
        expect(missing).toEqual([]);
    });

    test.each(KINDS)('the published %s ids are unique and are url-safe', (kind) => {
        const ids = PUBLISHED_LESSON_IDS[kind];
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,64}$/);
    });

    test('the ids of each kind are unique among all the courses (a challenge is found by its id only)', () => {
        const ids = currentIds();
        for (const kind of KINDS) expect(new Set(ids[kind]).size).toBe(ids[kind].length);
    });

    test.each(KINDS)('the %s aliases lead to an id that exists, and do not replace a living id', (kind) => {
        const current = new Set(currentIds()[kind]);
        for (const [from, to] of Object.entries(LESSON_ID_ALIASES[kind])) {
            expect(current.has(from)).toBe(false);
            expect(current.has(resolveLessonId(to, LESSON_ID_ALIASES[kind]))).toBe(true);
        }
    });

    test('every challenge opens from the URL made of its ids', () => {
        for (const course of COURSES) {
            for (const lesson of courseLessons(course)) {
                for (const challenge of lesson.challenges) {
                    const result = resolveLessonUrl(`${course.id}/${lesson.id}/${challenge.id}`);
                    expect(result.challenge).toBe(findChallenge(challenge.id).challenge);
                    expect(result.course).toBe(findCourse(course.id));
                }
            }
        }
    });
});
