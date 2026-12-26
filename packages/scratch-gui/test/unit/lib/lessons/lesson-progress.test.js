import { COURSES, defineCourse, defineLesson, findCourse, findLesson } from '../../../../src/lib/lessons/courses';
import {
    COMPLETED_ACTIONS,
    LESSON_PROGRESS_STORAGE_KEY,
    completedAction,
    courseProgress,
    emptyProgress,
    exportProgress,
    isChallengeCompleted,
    lessonProgress,
    lessonSkipOffer,
    lessonsLibraryFocus,
    lessonsLibraryFocusAt,
    loadProgress,
    markChallengeCompleted,
    mergeProgress,
    saveProgress,
    startLessonsFocus,
} from '../../../../src/lib/lessons/lesson-progress';

const makeStorage = (initial = {}) => {
    const data = { ...initial };
    return {
        getItem: (key) => (key in data ? data[key] : null),
        setItem: (key, value) => {
            data[key] = String(value);
        },
        data,
    };
};

const throwingStorage = {
    getItem: () => {
        throw new Error('SecurityError');
    },
    setItem: () => {
        throw new Error('QuotaExceededError');
    },
};

const NOW = '2026-11-10T01:02:03.000Z';
const LATER = '2026-11-11T00:00:00.000Z';

const course = findCourse('kyou-kara-programmer');
const [lesson1, lesson2, lesson3] = course.lessons;
// コースの中の通し番号（1〜11）でチャレンジ id を引く（Issue の仕様の番号）。あとから足した「おいかけよう」（レッスン 2 の
// 1 個め）と「つかまえよう」（レッスン 3 の 3 個め）は通し番号を持たないので、id（CHASE / CATCH）で書く（#2805）
const CHASE = 'blocks-l2-chase';
const CATCH = 'blocks-l3-catch';
// レッスン 1 の最後の発展「まちがいをなおそう」（#3704）も通し番号を持たない
const FIX_ARROW = 'blocks-l1-fix-arrow';
const NUMBERED_CHALLENGES = course.lessons
    .flatMap((lesson) => lesson.challenges)
    .filter((c) => c.id !== CHASE && c.id !== CATCH && c.id !== FIX_ARROW);
const challengeId = (n) => (typeof n === 'string' ? n : NUMBERED_CHALLENGES[n - 1].id);
// コースの全部のチャレンジ（レッスンの中の並び）
const EVERY = [1, 2, 3, 4, CHASE, 5, 6, 7, 8, 9, CATCH, 10, 11];

const completeAll = (numbers) =>
    numbers.reduce((progress, n) => markChallengeCompleted(progress, challengeId(n), NOW), emptyProgress());

// 11 のチャレンジが 1 つのレッスン（blocks-l1）だったころに書いた記録（#1529 より前）
const oldStorage = (numbers) =>
    makeStorage({
        [LESSON_PROGRESS_STORAGE_KEY]: JSON.stringify({
            version: 1,
            challenges: Object.fromEntries(
                numbers.map((n) => [
                    challengeId(n),
                    { completedAt: NOW, courseId: 'kyou-kara-programmer', lessonId: 'blocks-l1' },
                ]),
            ),
        }),
    });

describe('lesson progress', () => {
    describe('markChallengeCompleted / isChallengeCompleted', () => {
        test('records the time together with the course and lesson', () => {
            const progress = markChallengeCompleted(emptyProgress(), 'blocks-l1-broadcast', NOW);
            expect(progress.challenges['blocks-l1-broadcast']).toEqual({
                completedAt: NOW,
                courseId: 'kyou-kara-programmer',
                lessonId: 'blocks-l3',
            });
            expect(isChallengeCompleted(progress, 'blocks-l1-broadcast')).toBe(true);
            expect(isChallengeCompleted(progress, 'blocks-l1-quiz')).toBe(false);
        });

        test('keeps the first completion time when completed again', () => {
            const first = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', NOW);
            const second = markChallengeCompleted(first, 'blocks-l1-quiz', LATER);
            expect(second.challenges['blocks-l1-quiz'].completedAt).toBe(NOW);
            expect(second).toBe(first);
        });

        test('does not mutate the given progress', () => {
            const before = emptyProgress();
            markChallengeCompleted(before, 'blocks-l1-quiz', NOW);
            expect(before.challenges).toEqual({});
        });

        test('ignores unknown challenge ids', () => {
            const before = emptyProgress();
            expect(markChallengeCompleted(before, 'no-such-challenge', NOW)).toBe(before);
        });
    });

    describe('mergeProgress', () => {
        test('adds records only the other side has and keeps the earlier time', () => {
            const mine = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', LATER);
            let other = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', NOW);
            other = markChallengeCompleted(other, 'blocks-l1-count', LATER);
            const merged = mergeProgress(mine, other);
            expect(merged.challenges['blocks-l1-quiz'].completedAt).toBe(NOW);
            expect(merged.challenges['blocks-l1-count'].completedAt).toBe(LATER);
            expect(mine.challenges['blocks-l1-quiz'].completedAt).toBe(LATER);
        });

        test('returns the same object when the other side adds nothing', () => {
            const mine = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', NOW);
            const other = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', LATER);
            expect(mergeProgress(mine, other)).toBe(mine);
            expect(mergeProgress(mine, emptyProgress())).toBe(mine);
        });

        // 別のタブで記録を消したあと、こちらの写しに残った古い記録を戻さない（#2980）
        test('drops records in the copy that are older than when the other side cleared them', () => {
            let mine = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', NOW);
            mine = markChallengeCompleted(mine, 'blocks-l1-count', '2026-11-12T00:00:00.000Z');
            const cleared = { ...emptyProgress(), clearedAt: LATER };
            const merged = mergeProgress(mine, cleared);
            expect(Object.keys(merged.challenges)).toEqual(['blocks-l1-count']);
            expect(merged.clearedAt).toBe(LATER);
            // 消したあとに別のタブが足した記録は残す
            const other = markChallengeCompleted(cleared, 'blocks-l1-broadcast', '2026-11-13T00:00:00.000Z');
            expect(Object.keys(mergeProgress(mine, other).challenges).sort()).toEqual([
                'blocks-l1-broadcast',
                'blocks-l1-count',
            ]);
        });

        test('keeps the copy when it already knows the same or a newer clear', () => {
            const mine = { ...markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', LATER), clearedAt: NOW };
            expect(mergeProgress(mine, { ...emptyProgress(), clearedAt: NOW })).toBe(mine);
            // 相手が古い（消す前の）記録でも、こちらの消した日時は残す
            const old = markChallengeCompleted(emptyProgress(), 'blocks-l1-count', '2026-11-01T00:00:00.000Z');
            const merged = mergeProgress(mine, old);
            expect(merged.clearedAt).toBe(NOW);
            expect(Object.keys(merged.challenges)).toEqual(['blocks-l1-quiz']);
        });
    });

    describe('lessonProgress', () => {
        test('counts the challenges done in the lesson', () => {
            // レッスン 1 は必須 4 つと発展の「まちがいをなおそう」（#3704）
            expect(lessonProgress(lesson1, emptyProgress())).toEqual({
                completedCount: 0,
                total: 5,
                checkCount: 4,
                allCompleted: false,
                advancedCompletedCount: 0,
                advancedTotal: 1,
                allAdvancedCompleted: false,
            });
            expect(lessonProgress(lesson1, completeAll([1, 3, 5]))).toEqual({
                completedCount: 2,
                total: 5,
                checkCount: 4,
                allCompleted: false,
                advancedCompletedCount: 0,
                advancedTotal: 1,
                allAdvancedCompleted: false,
            });
        });

        test('is all completed when every challenge of the lesson is done', () => {
            expect(lessonProgress(lesson2, completeAll([CHASE, 5, 6, 7])).allCompleted).toBe(true);
            expect(lessonProgress(lesson3, completeAll([5, 6, 7])).allCompleted).toBe(false);
        });

        test('counts only challenges of the lesson', () => {
            const progress = completeAll([1, 2]);
            progress.challenges['other-lesson-challenge'] = { completedAt: NOW, courseId: 'x', lessonId: 'other' };
            expect(lessonProgress(lesson1, progress).completedCount).toBe(2);
        });

        // テーマを選ぶレッスン（「チャットをつくろう」のレッスン 5）は、checkCount だけできれば ✓（#1645）
        test('a lesson with checkCount is all completed when that many challenges are done', () => {
            const themes = defineLesson({
                id: 'themes',
                checkCount: 1,
                challenges: [{ id: 'theme-a' }, { id: 'theme-b' }, { id: 'theme-c' }],
            });
            expect(themes.checkCount).toBe(1);
            expect(lessonProgress(themes, emptyProgress()).allCompleted).toBe(false);
            const one = emptyProgress();
            one.challenges['theme-b'] = { completedAt: NOW, courseId: 'c', lessonId: 'themes' };
            expect(lessonProgress(themes, one)).toEqual({
                completedCount: 1,
                total: 3,
                checkCount: 1,
                allCompleted: true,
                advancedCompletedCount: 0,
                advancedTotal: 0,
                allAdvancedCompleted: false,
            });
            // 書いていなければ全部
            expect(defineLesson({ id: 'all', challenges: [{ id: 'x' }, { id: 'y' }] }).checkCount).toBe(2);
        });

        test('the chat lesson 5 is all completed with one theme (#1616 Q17)', () => {
            const chat = findCourse('chat-wo-tsukurou');
            const lesson5 = chat.lessons[4];
            expect(lesson5.checkCount).toBe(1);
            const progress = emptyProgress();
            progress.challenges['chat-l5-stamp'] = { completedAt: NOW, courseId: chat.id, lessonId: lesson5.id };
            expect(lessonProgress(lesson5, progress).allCompleted).toBe(true);
        });

        test('a lesson with no challenges is not all completed', () => {
            expect(lessonProgress({ id: 'empty', challenges: [] }, emptyProgress()).allCompleted).toBe(false);
        });
    });

    describe('courseProgress', () => {
        test('gives the course total and each lesson with its challenges', () => {
            const status = courseProgress(course, completeAll([1, 2, 3, 4, 8]));
            expect(status).toEqual(expect.objectContaining({ completedCount: 5, total: 13, allCompleted: false }));
            expect(
                status.lessons.map((l) => [l.lesson.id, l.number, l.completedCount, l.total, l.allCompleted]),
            ).toEqual([
                // レッスン 0 は最初に出すが、コースの数（completedCount / total）には入れない（#2134）
                ['blocks-l0', 0, 0, 8, false],
                ['blocks-l1', 1, 4, 5, true],
                ['blocks-l2', 2, 0, 4, false],
                ['blocks-l3', 3, 1, 5, false],
            ]);
            expect(status.lessons[3].challenges.map((c) => [c.challenge.id, c.completed])).toEqual([
                ['blocks-l1-count', true],
                ['blocks-l1-broadcast', false],
                ['blocks-l3-catch', false],
                ['blocks-l1-speak', false],
                ['blocks-l1-message-list', false],
            ]);
        });

        test('the course is all completed only when every challenge of the course is done', () => {
            expect(courseProgress(course, completeAll(EVERY.slice(0, -1))).allCompleted).toBe(false);
            expect(courseProgress(course, completeAll(EVERY)).allCompleted).toBe(true);
        });

        // コースの数（バー）は、レッスンごとに checkCount までを数え、✓ はレッスンが全部 ✓ のとき（#1645）
        test('a course with a theme lesson counts that lesson up to its checkCount', () => {
            const basics = defineLesson({ id: 'basics', challenges: [{ id: 'b1' }, { id: 'b2' }] });
            const themes = defineLesson({
                id: 'themes',
                checkCount: 1,
                challenges: [{ id: 't1' }, { id: 't2' }, { id: 't3' }],
            });
            const themed = defineCourse({ id: 'themed', language: 'blocks', lessons: [basics, themes] });
            const done = (ids) => {
                const progress = emptyProgress();
                ids.forEach((id) => {
                    progress.challenges[id] = { completedAt: NOW, courseId: 'themed', lessonId: 'x' };
                });
                return progress;
            };
            expect(courseProgress(themed, done(['t1', 't2']))).toEqual(
                expect.objectContaining({ completedCount: 1, total: 3, allCompleted: false }),
            );
            expect(courseProgress(themed, done(['b1', 'b2', 't3']))).toEqual(
                expect.objectContaining({ completedCount: 3, total: 3, allCompleted: true }),
            );
        });

        // まだチャレンジの無いレッスンは、コースの ✓ の判定から外す
        test('a lesson with no challenges does not keep the course from its check', () => {
            const one = defineLesson({ id: 'one', challenges: [{ id: 'only' }] });
            const empty = defineLesson({ id: 'later', challenges: [] });
            const withEmpty = defineCourse({ id: 'with-empty', language: 'blocks', lessons: [one, empty] });
            const progress = emptyProgress();
            progress.challenges.only = { completedAt: NOW, courseId: 'with-empty', lessonId: 'one' };
            expect(courseProgress(withEmpty, progress).allCompleted).toBe(true);
            expect(courseProgress(withEmpty, emptyProgress()).allCompleted).toBe(false);
        });

        test('a course with no lessons is not all completed', () => {
            const empty = defineCourse({ id: 'empty', language: 'ruby', lessons: [] });
            expect(courseProgress(empty, emptyProgress())).toEqual({
                completedCount: 0,
                total: 0,
                allCompleted: false,
                advancedCompletedCount: 0,
                advancedTotal: 0,
                allAdvancedCompleted: false,
                lessons: [],
            });
        });
    });

    describe('old records (one lesson of 11 challenges, before #1529)', () => {
        test('loads them with the lesson of the current definition', () => {
            const progress = loadProgress(oldStorage([1, 6, 11]));
            expect(progress.challenges[challengeId(1)].lessonId).toBe('blocks-l1');
            expect(progress.challenges[challengeId(6)].lessonId).toBe('blocks-l2');
            expect(progress.challenges[challengeId(11)].lessonId).toBe('blocks-l3');
            expect(progress.challenges[challengeId(6)].completedAt).toBe(NOW);
        });

        test('shows the right progress for each of the 3 lessons', () => {
            const progress = loadProgress(oldStorage([1, 2, 3, 4, 5, 8, 9]));
            expect(courseProgress(course, progress).lessons.map((l) => [l.completedCount, l.total])).toEqual([
                [0, 8],
                [4, 5],
                [1, 4],
                [2, 5],
            ]);
            expect(completedAction(challengeId(4), progress)).toBe(COMPLETED_ACTIONS.OTHER_LESSONS);
        });

        test('reads a record that has only the completion time', () => {
            const storage = makeStorage({
                [LESSON_PROGRESS_STORAGE_KEY]: JSON.stringify({
                    challenges: { 'blocks-l1-quiz': { completedAt: NOW } },
                }),
            });
            expect(loadProgress(storage).challenges['blocks-l1-quiz']).toEqual({
                completedAt: NOW,
                courseId: 'kyou-kara-programmer',
                lessonId: 'blocks-l2',
            });
        });

        test('exports the lesson of the current definition', () => {
            expect(exportProgress(loadProgress(oldStorage([7]))).map((row) => row.lessonId)).toEqual(['blocks-l2']);
        });

        test('keeps a record of a challenge it does not know as it is', () => {
            const unknown = { completedAt: NOW, courseId: 'future-course', lessonId: 'future-lesson' };
            const storage = makeStorage({
                [LESSON_PROGRESS_STORAGE_KEY]: JSON.stringify({ challenges: { 'future-challenge': unknown } }),
            });
            expect(loadProgress(storage).challenges['future-challenge']).toEqual(unknown);
        });
    });

    describe('exportProgress', () => {
        test('flattens records so they can be sent to a class later', () => {
            let progress = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', LATER);
            progress = markChallengeCompleted(progress, 'blocks-l1-broadcast', NOW);
            expect(exportProgress(progress)).toEqual([
                {
                    challengeId: 'blocks-l1-broadcast',
                    courseId: 'kyou-kara-programmer',
                    lessonId: 'blocks-l3',
                    completedAt: NOW,
                },
                {
                    challengeId: 'blocks-l1-quiz',
                    courseId: 'kyou-kara-programmer',
                    lessonId: 'blocks-l2',
                    completedAt: LATER,
                },
            ]);
        });
    });

    describe('storage', () => {
        test('round-trips through storage', () => {
            const storage = makeStorage();
            const progress = markChallengeCompleted(emptyProgress(), 'blocks-l1-quiz', NOW);
            saveProgress(progress, storage);
            expect(JSON.parse(storage.data[LESSON_PROGRESS_STORAGE_KEY]).version).toBe(1);
            expect(loadProgress(storage)).toEqual(progress);
        });

        test('keeps when the records were cleared', () => {
            const storage = makeStorage();
            saveProgress({ ...emptyProgress(), clearedAt: NOW }, storage);
            expect(loadProgress(storage)).toEqual({ ...emptyProgress(), clearedAt: NOW });
            storage.data[LESSON_PROGRESS_STORAGE_KEY] = '{"challenges":{},"clearedAt":3}';
            expect(loadProgress(storage)).toEqual(emptyProgress());
        });

        test('loads empty progress when nothing is stored', () => {
            expect(loadProgress(makeStorage())).toEqual(emptyProgress());
        });

        test('loads empty progress when the stored value is broken', () => {
            expect(loadProgress(makeStorage({ [LESSON_PROGRESS_STORAGE_KEY]: '{oops' }))).toEqual(emptyProgress());
            expect(loadProgress(makeStorage({ [LESSON_PROGRESS_STORAGE_KEY]: '[1,2]' }))).toEqual(emptyProgress());
            expect(
                loadProgress(makeStorage({ [LESSON_PROGRESS_STORAGE_KEY]: '{"challenges":{"a":3,"b":{}}}' })),
            ).toEqual(emptyProgress());
            // 知らないチャレンジは、コースとレッスンも書いてあるものだけを記録とみなす
            expect(
                loadProgress(
                    makeStorage({ [LESSON_PROGRESS_STORAGE_KEY]: `{"challenges":{"a":{"completedAt":"${NOW}"}}}` }),
                ),
            ).toEqual(emptyProgress());
            expect(
                loadProgress(
                    makeStorage({
                        [LESSON_PROGRESS_STORAGE_KEY]: '{"challenges":{"blocks-l1-quiz":{"completedAt":1}}}',
                    }),
                ),
            ).toEqual(emptyProgress());
        });

        test('does not throw when storage throws', () => {
            expect(loadProgress(throwingStorage)).toEqual(emptyProgress());
            expect(() => saveProgress(emptyProgress(), throwingStorage)).not.toThrow();
            expect(saveProgress(emptyProgress(), throwingStorage)).toBe(false);
        });

        test('does not throw when storage is missing', () => {
            expect(loadProgress(null)).toEqual(emptyProgress());
            expect(saveProgress(emptyProgress(), null)).toBe(false);
        });
    });
});

const twoLessonCourses = () => [
    defineCourse({
        id: 'c',
        language: 'blocks',
        lessons: [
            defineLesson({ id: 'l1', challenges: [{ id: 'a' }, { id: 'b' }] }),
            defineLesson({ id: 'l2', challenges: [{ id: 'c1' }, { id: 'c2' }] }),
        ],
    }),
];

const record = (lessonId) => ({ completedAt: NOW, courseId: 'c', lessonId });

describe('completedAction', () => {
    const done = (...numbers) => completeAll(numbers);

    test('is "next" while the lesson has challenges not done, even on the last challenge', () => {
        expect(completedAction(challengeId(3), done(3))).toBe(COMPLETED_ACTIONS.NEXT);
        // Skipped to the last challenge of lesson 1: the lesson is not over yet
        expect(completedAction(challengeId(4), done(4))).toBe(COMPLETED_ACTIONS.NEXT);
    });

    test('is "otherLessons" when every challenge of lesson 1 or 2 is done (the course has a next lesson)', () => {
        expect(completedAction(challengeId(4), done(1, 2, 3, 4))).toBe(COMPLETED_ACTIONS.OTHER_LESSONS);
        // Not only on the last challenge in the order
        expect(completedAction(challengeId(2), done(1, 2, 3, 4))).toBe(COMPLETED_ACTIONS.OTHER_LESSONS);
        expect(completedAction(challengeId(7), done(CHASE, 5, 6, 7))).toBe(COMPLETED_ACTIONS.OTHER_LESSONS);
    });

    test('is "library" when every challenge of the last lesson is done', () => {
        expect(completedAction(challengeId(11), done(8, 9, CATCH, 10, 11))).toBe(COMPLETED_ACTIONS.LIBRARY);
        expect(completedAction(challengeId(9), done(...EVERY))).toBe(COMPLETED_ACTIONS.LIBRARY);
    });

    test('skips a next lesson that is already all done', () => {
        // Lesson 2 is all done already: "other lessons" goes on to lesson 3
        expect(completedAction(challengeId(4), done(1, 2, 3, 4, CHASE, 5, 6, 7))).toBe(
            COMPLETED_ACTIONS.OTHER_LESSONS,
        );
        // Lessons 2 and 3 are all done already: nothing is left after lesson 1
        expect(completedAction(challengeId(1), done(...EVERY))).toBe(COMPLETED_ACTIONS.LIBRARY);
    });

    test('is "otherLessons" with a test course too', () => {
        const progress = { version: 1, challenges: { a: record('l1'), b: record('l1') } };
        expect(completedAction('a', progress, twoLessonCourses())).toBe(COMPLETED_ACTIONS.OTHER_LESSONS);
        expect(completedAction('c1', progress, twoLessonCourses())).toBe(COMPLETED_ACTIONS.NEXT);
    });

    test('is "next" for an unknown challenge', () => {
        expect(completedAction('no-such-challenge', emptyProgress())).toBe(COMPLETED_ACTIONS.NEXT);
    });
});

describe('lessonsLibraryFocus', () => {
    const done = (...numbers) => completeAll(numbers);

    test('focuses the current lesson and the next challenge after the current one', () => {
        expect(lessonsLibraryFocus(challengeId(3), done(3))).toEqual({
            language: 'blocks',
            courseId: 'kyou-kara-programmer',
            lessonId: 'blocks-l1',
            nextChallengeId: challengeId(4),
        });
    });

    test('skips challenges that are already done', () => {
        expect(lessonsLibraryFocus(challengeId(8), done(8, 9, CATCH)).nextChallengeId).toBe(challengeId(10));
    });

    test('wraps around to the first challenges not done yet in the lesson', () => {
        expect(lessonsLibraryFocus(challengeId(10), done(10, 11, 8)).nextChallengeId).toBe(challengeId(9));
    });

    test('when lesson 1 is all done, moves to the first challenge not done of lesson 2', () => {
        expect(lessonsLibraryFocus(challengeId(4), done(1, 2, 3, 4, CHASE))).toEqual({
            language: 'blocks',
            courseId: 'kyou-kara-programmer',
            lessonId: 'blocks-l2',
            nextChallengeId: challengeId(5),
        });
    });

    test('when lesson 2 is all done, moves to lesson 3', () => {
        expect(lessonsLibraryFocus(challengeId(7), done(CHASE, 5, 6, 7))).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l3', nextChallengeId: challengeId(8) }),
        );
    });

    test('skips a next lesson that is already all done', () => {
        expect(lessonsLibraryFocus(challengeId(4), done(1, 2, 3, 4, CHASE, 5, 6, 7, 9))).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l3', nextChallengeId: challengeId(8) }),
        );
    });

    test('when the whole course is done, stays in the lesson without a mark', () => {
        const focus = lessonsLibraryFocus(challengeId(2), done(...EVERY, FIX_ARROW));
        expect(focus.lessonId).toBe('blocks-l1');
        expect(focus.nextChallengeId).toBeNull();
        // 発展（#3704）が残っていれば、そのレッスンの発展に印を付ける
        expect(lessonsLibraryFocus(challengeId(2), done(...EVERY))).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l1', nextChallengeId: FIX_ARROW }),
        );
    });

    test('on the last lesson all done, stays there without a mark', () => {
        const focus = lessonsLibraryFocus(challengeId(11), done(8, 9, CATCH, 10, 11));
        expect(focus.lessonId).toBe('blocks-l3');
        expect(focus.nextChallengeId).toBeNull();
    });

    test('never picks the current challenge', () => {
        expect(lessonsLibraryFocus(challengeId(5), emptyProgress()).nextChallengeId).toBe(challengeId(6));
    });

    test('when the lesson is all done, moves to the next lesson of the course when there is one', () => {
        const courses = twoLessonCourses();
        const progress = {
            version: 1,
            challenges: { a: record('l1'), b: record('l1'), c1: record('l2') },
        };
        expect(lessonsLibraryFocus('a', progress, courses)).toEqual({
            language: 'blocks',
            courseId: 'c',
            lessonId: 'l2',
            nextChallengeId: 'c2',
        });
    });

    test('stays in the lesson while it has challenges not done, even on the last challenge', () => {
        const courses = twoLessonCourses();
        const progress = { version: 1, challenges: { b: record('l1') } };
        expect(lessonsLibraryFocus('b', progress, courses)).toEqual({
            language: 'blocks',
            courseId: 'c',
            lessonId: 'l1',
            nextChallengeId: 'a',
        });
    });

    test('is null for an unknown challenge', () => {
        expect(lessonsLibraryFocus('no-such-challenge', emptyProgress())).toBeNull();
    });
});

describe('startLessonsFocus (welcome 「レッスンを始める」 #1888)', () => {
    // できた日時を通し番号の順にずらす（あとに書いた番号ほど新しい）
    const doneInOrder = (...numbers) =>
        numbers.reduce(
            (progress, n, i) =>
                markChallengeCompleted(progress, challengeId(n), `2026-11-1${i % 10}T00:00:0${i % 10}.000Z`),
            emptyProgress(),
        );

    test('before anything is done, marks the first challenge of lesson 0 (#2134)', () => {
        expect(startLessonsFocus(emptyProgress())).toEqual({
            language: 'blocks',
            courseId: 'kyou-kara-programmer',
            lessonId: 'blocks-l0',
            nextChallengeId: 'blocks-l0-where',
        });
    });

    test('after lesson 0, moves to the first challenge of lesson 1', () => {
        const lesson0 = findLesson('blocks-l0');
        const progress = lesson0.challenges.reduce(
            (p, c, i) => markChallengeCompleted(p, c.id, `2026-11-10T00:00:0${i}.000Z`),
            emptyProgress(),
        );
        expect(startLessonsFocus(progress)).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l1', nextChallengeId: challengeId(1) }),
        );
        expect(completedAction(lesson0.challenges[7].id, progress)).toBe(COMPLETED_ACTIONS.OTHER_LESSONS);
        // コースの数（11）には入らない
        expect(courseProgress(course, progress)).toEqual(
            expect.objectContaining({ completedCount: 0, total: 13, allCompleted: false }),
        );
    });

    test('a student who started lesson 1 before lesson 0 existed goes on in lesson 1', () => {
        expect(startLessonsFocus(doneInOrder(1))).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l1', nextChallengeId: challengeId(2) }),
        );
    });

    test('in the middle, marks the same challenge as 「次のチャレンジへ」 after the latest one done', () => {
        const progress = doneInOrder(1, 2);
        expect(startLessonsFocus(progress)).toEqual(lessonsLibraryFocus(challengeId(2), progress));
        expect(startLessonsFocus(progress).nextChallengeId).toBe(challengeId(3));
    });

    test('uses the latest done challenge, not the last one in the course order', () => {
        const progress = doneInOrder(5, 1);
        expect(startLessonsFocus(progress)).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l1', nextChallengeId: challengeId(2) }),
        );
    });

    test('moves to the next lesson when the lesson of the latest one is all done', () => {
        expect(startLessonsFocus(doneInOrder(1, 2, 3, 4))).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l2', nextChallengeId: CHASE }),
        );
    });

    test('when the later lessons are done but an earlier one is not, still marks a challenge not done', () => {
        // まだできていない、いちばん前のチャレンジ（レッスン 0 が先頭）
        expect(startLessonsFocus(doneInOrder(8, 9, CATCH, 10, 11))).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l0', nextChallengeId: 'blocks-l0-where' }),
        );
    });

    test('when the latest one is the last of another lesson, wraps around in that lesson', () => {
        // レッスン 1 は途中（1 だけ）。いちばん最近できたのはレッスン 2 の最後（7）
        expect(startLessonsFocus(doneInOrder(1, 7))).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l2', nextChallengeId: CHASE }),
        );
    });

    test('looks only at the first course: when it is all done, opens like the menu (null)', () => {
        const courses = [
            defineCourse({
                id: 'first',
                language: 'blocks',
                lessons: [defineLesson({ id: 'f1', challenges: [{ id: 'fa' }, { id: 'fb' }] })],
            }),
            defineCourse({
                id: 'second',
                language: 'ruby',
                lessons: [defineLesson({ id: 's1', challenges: [{ id: 'sa' }, { id: 'sb' }] })],
            }),
        ];
        const progress = ['fa', 'fb'].reduce((p, id) => markChallengeCompleted(p, id, NOW, courses), emptyProgress());
        // ほかのコースへは自動で案内しない（授業で先生が開くコースがあるため・#1641）
        expect(startLessonsFocus(progress, courses)).toBeNull();
    });

    test('when the first course is done, opens like the menu (null) and does not lead to the other courses', () => {
        // 授業で使う中 2 のコース（チャットをつくろう）へは自動で案内しない（#1641）
        expect(startLessonsFocus(completeAll(EVERY))).toBeNull();
    });

    test('when everything is done, opens like the menu (null)', () => {
        const all = COURSES.flatMap((c) => c.lessons.flatMap((l) => l.challenges));
        const progress = all.reduce((p, c) => markChallengeCompleted(p, c.id, NOW), emptyProgress());
        expect(startLessonsFocus(progress)).toBeNull();
    });

    test('ignores records of challenges that are not in the courses', () => {
        const progress = emptyProgress();
        progress.challenges['no-such'] = { completedAt: LATER, courseId: 'x', lessonId: 'y' };
        expect(startLessonsFocus(progress).nextChallengeId).toBe('blocks-l0-where');
    });
});

describe('lessonSkipOffer (「どこでしょう？」を 1 回もまちがえずに全部答えたら、レッスン 1 へ進める)', () => {
    const WHERE = 'blocks-l0-where';
    const done = (...ids) => ids.reduce((p, id) => markChallengeCompleted(p, id, NOW), emptyProgress());
    const offer = (overrides = {}) =>
        lessonSkipOffer({
            challengeId: WHERE,
            progress: done(WHERE),
            isNew: true,
            missed: false,
            assignmentLesson: null,
            ...overrides,
        });

    test('offers the first challenge of lesson 1 after a perfect first try', () => {
        expect(offer()).toEqual({ lessonId: 'blocks-l1', lessonNumber: 1, challengeId: challengeId(1) });
    });

    test('does not offer it after a mistake, or when the quiz was already done before', () => {
        expect(offer({ missed: true })).toBeNull();
        expect(offer({ isNew: false })).toBeNull();
    });

    test('does not offer it for the other challenges of lesson 0 or of other lessons', () => {
        expect(offer({ challengeId: 'blocks-l0-drag-cat', progress: done('blocks-l0-drag-cat') })).toBeNull();
        expect(offer({ challengeId: challengeId(1), progress: done(challengeId(1)) })).toBeNull();
        expect(offer({ challengeId: 'no-such-challenge' })).toBeNull();
    });

    test('does not offer it when lesson 0 is all done (the toast already leads to the next lesson)', () => {
        const ids = findLesson('blocks-l0').challenges.map((c) => c.id);
        expect(offer({ progress: done(...ids) })).toBeNull();
    });

    test('goes to the first challenge not done of the next lesson not all done', () => {
        expect(offer({ progress: done(WHERE, challengeId(1)) })).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l1', challengeId: challengeId(2) }),
        );
        const lesson1Ids = findLesson('blocks-l1').challenges.map((c) => c.id);
        expect(offer({ progress: done(WHERE, ...lesson1Ids) })).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l2', lessonNumber: 2 }),
        );
    });

    test('in a class assignment, does not offer it when a lesson 0 challenge is required (★)', () => {
        const assignment = (requiredChallengeIds) => ({
            courseId: 'kyou-kara-programmer',
            challengeIds: ['blocks-l0-where', 'blocks-l0-drag-cat', challengeId(1)],
            requiredChallengeIds,
            completion: { type: 'all' },
            submitWork: false,
            scoring: null,
        });
        expect(offer({ assignmentLesson: assignment(['blocks-l0-drag-cat']) })).toBeNull();
        expect(offer({ assignmentLesson: assignment([WHERE]) })).toBeNull();
        // ★ がレッスン 0 の外だけなら出す
        expect(offer({ assignmentLesson: assignment([challengeId(1)]) })).toEqual(
            expect.objectContaining({ lessonId: 'blocks-l1' }),
        );
        expect(offer({ assignmentLesson: assignment([]) })).not.toBeNull();
    });

    test('only for a quiz that offers it (offerLessonSkip)', () => {
        const courses = [
            defineCourse({
                id: 'c',
                language: 'blocks',
                lessons: [
                    defineLesson({
                        id: 'w',
                        warmup: true,
                        challenges: [{ id: 'q', partQuiz: { questions: ['palette'] } }, { id: 'r' }],
                    }),
                    defineLesson({ id: 'l', challenges: [{ id: 's' }] }),
                ],
            }),
        ];
        const progress = markChallengeCompleted(emptyProgress(), 'q', NOW, courses);
        expect(
            lessonSkipOffer(
                { challengeId: 'q', progress, isNew: true, missed: false, assignmentLesson: null },
                courses,
            ),
        ).toBeNull();
    });
});

// 必須と発展（#2793）: 新しいコースは 1 コース 5 チャレンジで、3 つが必須・2 つが発展（`advanced: true`）。
// レッスン・コースの ✓（「できた！」）は必須だけで決め、発展は別に数える。印の無いいまのコースは全部が必須
describe('required and advanced challenges (#2793)', () => {
    const FIVE = [
        { id: 'r1' },
        { id: 'r2' },
        { id: 'r3' },
        { id: 'a1', advanced: true },
        { id: 'a2', advanced: true },
    ];
    const elementaryCourses = () => [
        defineCourse({
            id: 'e',
            language: 'blocks',
            lessons: [
                defineLesson({ id: 'e1', challenges: FIVE }),
                defineLesson({ id: 'e2', challenges: [{ id: 'n1' }, { id: 'n2', advanced: true }] }),
            ],
        }),
    ];
    const done = (...ids) => {
        const progress = emptyProgress();
        ids.forEach((id) => {
            progress.challenges[id] = { completedAt: NOW, courseId: 'e', lessonId: 'x' };
        });
        return progress;
    };
    const [e1] = elementaryCourses()[0].lessons;

    test('a challenge is required unless it is marked advanced', () => {
        expect(e1.challenges.map((c) => c.advanced)).toEqual([false, false, false, true, true]);
        // きょうからプログラマーのレッスン 1 は、あとから足した「まちがいをなおそう」（#3704）だけが発展
        expect(lesson1.challenges.map((c) => c.advanced)).toEqual([false, false, false, false, true]);
    });

    test('checkCount is the number of required challenges', () => {
        expect(e1.checkCount).toBe(3);
        // 書いた checkCount も必須の数を超えない
        expect(defineLesson({ id: 'x', checkCount: 5, challenges: FIVE }).checkCount).toBe(3);
    });

    // 発展のあるコースは、必須と発展に分けた新しいコース（EPIC #2773）と、あとから発展を足したコースだけ
    const COURSES_WITH_ADVANCED = [
        'seitakakkei-wo-kakou',
        'rizumu-wo-tsukurou',
        'chihou-quiz-wo-tsukurou',
        'manpokei-wo-tsukurou',
        'sensor-robot-wo-ugokasou',
        'narabekae-sagasu',
        'catch-game-wo-tsukurou',
        // Ruby のコース R1 の「0 から書く」段（小学生は発展・#3046）
        'kyou-kara-programmer-ruby',
        // Ruby のコース R2 の「0 から書く」段（#3048）
        'seitakakkei-wo-kakou-ruby',
        // Ruby のコース R3 の「0 から書く」段（#3049）
        'chihou-quiz-wo-tsukurou-ruby',
        // Ruby のコース R4 の「0 から書く」段（#3050）
        'rizumu-wo-tsukurou-ruby',
        // Ruby のコース R5 の「0 から書く」段（#3051）
        'catch-game-wo-tsukurou-ruby',
        // きょうからプログラマーのレッスン 1 の「まちがいをなおそう」（#3704）
        'kyou-kara-programmer',
        // 小学校の B5「AI に相談してつくろう」（#3703）
        'ai-ni-soudan-shite-tsukurou',
        // 小学校の B3「AI に見分けさせよう」（#3701）
        'ai-ni-miwakesaseyou',
        // 小学校の B4「ガイドブックをつくろう」（#3702）
        'guidebook-wo-tsukurou',
    ];

    test('only the new courses have advanced challenges (the others stay all required)', () => {
        COURSES.forEach((c) =>
            [...c.warmupLessons, ...c.lessons].forEach((lesson) => {
                const status = lessonProgress(lesson, emptyProgress());
                expect(status.advancedTotal).toBe(lesson.challenges.filter((ch) => ch.advanced).length);
                if (!COURSES_WITH_ADVANCED.includes(c.id)) expect(status.advancedTotal).toBe(0);
            }),
        );
        const [region] = findCourse('chihou-quiz-wo-tsukurou').lessons;
        expect(lessonProgress(region, emptyProgress()).advancedTotal).toBeGreaterThan(0);
        const [polygon] = findCourse('seitakakkei-wo-kakou').lessons;
        expect(lessonProgress(polygon, emptyProgress()).advancedTotal).toBeGreaterThan(0);
        const [catchGame] = findCourse('catch-game-wo-tsukurou').lessons;
        expect(lessonProgress(catchGame, emptyProgress()).advancedTotal).toBeGreaterThan(0);
        expect(lessonProgress(lesson2, emptyProgress())).toEqual(
            expect.objectContaining({ advancedCompletedCount: 0, advancedTotal: 0, allAdvancedCompleted: false }),
        );
    });

    test('the lesson is all completed when only the required ones are done', () => {
        expect(lessonProgress(e1, done('r1', 'r2', 'a1', 'a2')).allCompleted).toBe(false);
        expect(lessonProgress(e1, done('r1', 'r2', 'r3'))).toEqual({
            completedCount: 3,
            total: 5,
            checkCount: 3,
            allCompleted: true,
            advancedCompletedCount: 0,
            advancedTotal: 2,
            allAdvancedCompleted: false,
        });
    });

    test('counts the advanced ones apart, and knows when they are all done too', () => {
        const status = lessonProgress(e1, done('r1', 'r2', 'r3', 'a1', 'a2'));
        expect(status).toEqual(
            expect.objectContaining({
                completedCount: 3,
                allCompleted: true,
                advancedCompletedCount: 2,
                allAdvancedCompleted: true,
            }),
        );
        // 発展だけできても、必須が残っていれば「発展もできた」にしない
        expect(lessonProgress(e1, done('r1', 'a1', 'a2')).allAdvancedCompleted).toBe(false);
    });

    test('the course counts only the required ones in the bar and the check', () => {
        const [course0] = elementaryCourses();
        expect(courseProgress(course0, done('r1', 'r2', 'a1'))).toEqual(
            expect.objectContaining({ completedCount: 2, total: 4, allCompleted: false }),
        );
        const required = courseProgress(course0, done('r1', 'r2', 'r3', 'n1'));
        expect(required).toEqual(
            expect.objectContaining({
                completedCount: 4,
                total: 4,
                allCompleted: true,
                advancedCompletedCount: 0,
                advancedTotal: 3,
                allAdvancedCompleted: false,
            }),
        );
        const all = courseProgress(course0, done('r1', 'r2', 'r3', 'a1', 'a2', 'n1', 'n2'));
        expect(all).toEqual(expect.objectContaining({ allCompleted: true, allAdvancedCompleted: true }));
    });

    test('「できた！」 moves on once the required ones are done, even with advanced ones left', () => {
        const courses = elementaryCourses();
        expect(completedAction('r2', done('r1', 'r2'), courses)).toBe(COMPLETED_ACTIONS.NEXT);
        expect(completedAction('r3', done('r1', 'r2', 'r3'), courses)).toBe(COMPLETED_ACTIONS.OTHER_LESSONS);
        expect(completedAction('n1', done('r1', 'r2', 'r3', 'n1'), courses)).toBe(COMPLETED_ACTIONS.LIBRARY);
    });

    test('「次のチャレンジ」 marks a required one before an advanced one', () => {
        const courses = elementaryCourses();
        // r2 が残っている: 並びで次の a1（発展）より先に、残っている必須（先頭にもどって r2）
        expect(lessonsLibraryFocus('r3', done('r1', 'r3'), courses).nextChallengeId).toBe('r2');
        // 必須が全部できて後ろのレッスンも全部できた: 残っている発展に印
        expect(lessonsLibraryFocus('n1', done('r1', 'r2', 'r3', 'n1'), courses)).toEqual(
            expect.objectContaining({ lessonId: 'e2', nextChallengeId: 'n2' }),
        );
    });
});

// URL（?lesson=<コース> / <コース>/<レッスン>）で開いたとき（#4613）。渡したチャレンジは「いま終えた」ものではなく、
// 見せたいレッスンの最初のチャレンジなので、そのチャレンジ自身から「次はこれ！」を探す
describe('lessonsLibraryFocusAt', () => {
    const done = (...numbers) => completeAll(numbers);

    test('marks the given challenge itself when it is not done yet', () => {
        expect(lessonsLibraryFocusAt(challengeId(1), emptyProgress())).toEqual({
            language: 'blocks',
            courseId: 'kyou-kara-programmer',
            lessonId: 'blocks-l1',
            nextChallengeId: challengeId(1),
        });
    });

    test('marks a lesson that has only one challenge (unlike lessonsLibraryFocus)', () => {
        const single = defineCourse({
            id: 'single',
            language: 'blocks',
            lessons: [defineLesson({ id: 's-l1', challenges: [{ id: 's1' }] })],
        });
        expect(lessonsLibraryFocusAt('s1', emptyProgress(), [single]).nextChallengeId).toBe('s1');
        expect(lessonsLibraryFocus('s1', emptyProgress(), [single]).nextChallengeId).toBeNull();
    });

    test('marks the first challenge not done yet in the lesson', () => {
        expect(lessonsLibraryFocusAt(challengeId(1), done(1, 2)).nextChallengeId).toBe(challengeId(3));
    });

    test('when the lesson is all done, moves to the first challenge not done of the next lesson', () => {
        expect(lessonsLibraryFocusAt(challengeId(1), done(1, 2, 3, 4, FIX_ARROW, CHASE))).toEqual({
            language: 'blocks',
            courseId: 'kyou-kara-programmer',
            lessonId: 'blocks-l2',
            nextChallengeId: challengeId(5),
        });
    });

    test('when the whole course is done, stays in the lesson without a mark', () => {
        const focus = lessonsLibraryFocusAt(challengeId(1), done(...EVERY, FIX_ARROW));
        expect(focus.lessonId).toBe('blocks-l1');
        expect(focus.nextChallengeId).toBeNull();
    });

    test('is null for an unknown challenge', () => {
        expect(lessonsLibraryFocusAt('no-such-challenge', emptyProgress())).toBeNull();
    });
});
