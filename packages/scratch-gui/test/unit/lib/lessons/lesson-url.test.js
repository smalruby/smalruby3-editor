import {
    LESSON_URL_BASE,
    LESSON_URL_STATUS,
    LESSON_URL_TARGET,
    lessonUrlFocusChallengeId,
    lessonUrlFor,
    lessonUrlForChallenge,
    lessonUrlOpenEvent,
    openLessonUrl,
    resolveLessonId,
    resolveLessonUrl,
    splitLessonParam,
} from '../../../../src/lib/lessons/lesson-url';

const COURSES = [
    {
        id: 'course-a',
        warmupLessons: [{ id: 'a-l0', challenges: [{ id: 'a-l0-where' }] }],
        lessons: [
            { id: 'a-l1', challenges: [{ id: 'a-l1-move' }, { id: 'a-l1-say' }] },
            { id: 'a-l2', challenges: [{ id: 'a-l2-ask' }] },
        ],
    },
    {
        id: 'course-b',
        lessons: [{ id: 'b-l1', challenges: [{ id: 'b-l1-first' }] }],
    },
];

const ALIASES = {
    courses: { 'old-course': 'course-b' },
    lessons: { 'old-lesson': 'a-l2' },
    // 2 回改めた: very-old → old → 今
    challenges: { 'very-old-say': 'old-say', 'old-say': 'a-l1-say', loop1: 'loop2', loop2: 'loop1' },
};

const resolve = (value) => resolveLessonUrl(value, { courses: COURSES, aliases: ALIASES });

describe('splitLessonParam', () => {
    test('splits up to 3 ids', () => {
        expect(splitLessonParam('course-a/a-l1/a-l1-move')).toEqual(['course-a', 'a-l1', 'a-l1-move']);
        expect(splitLessonParam('course-a/a-l1')).toEqual(['course-a', 'a-l1']);
        expect(splitLessonParam('course-a')).toEqual(['course-a']);
    });

    test('ignores surrounding spaces and slashes, and upper case', () => {
        expect(splitLessonParam(' /Course-A/A-L1/ ')).toEqual(['course-a', 'a-l1']);
    });

    test('returns null for values that are not ids', () => {
        expect(splitLessonParam(null)).toBeNull();
        expect(splitLessonParam(undefined)).toBeNull(); // eslint-disable-line no-undefined
        expect(splitLessonParam(1)).toBeNull();
        expect(splitLessonParam('')).toBeNull();
        expect(splitLessonParam('/')).toBeNull();
        expect(splitLessonParam('a/b/c/d')).toBeNull();
        expect(splitLessonParam('a//c')).toBeNull();
        expect(splitLessonParam('a b')).toBeNull();
        expect(splitLessonParam('<script>')).toBeNull();
        expect(splitLessonParam('a'.repeat(65))).toBeNull();
    });
});

describe('resolveLessonId', () => {
    test('follows the aliases, also through several steps', () => {
        expect(resolveLessonId('a-l1-say', ALIASES.challenges)).toBe('a-l1-say');
        expect(resolveLessonId('old-say', ALIASES.challenges)).toBe('a-l1-say');
        expect(resolveLessonId('very-old-say', ALIASES.challenges)).toBe('a-l1-say');
    });

    test('stops on a loop', () => {
        expect(typeof resolveLessonId('loop1', ALIASES.challenges)).toBe('string');
    });
});

describe('resolveLessonUrl', () => {
    test('opens the challenge', () => {
        const result = resolve('course-a/a-l1/a-l1-say');
        expect(result.target).toBe(LESSON_URL_TARGET.CHALLENGE);
        expect(result.status).toBe(LESSON_URL_STATUS.EXACT);
        expect(result.course.id).toBe('course-a');
        expect(result.lesson.id).toBe('a-l1');
        expect(result.challenge.id).toBe('a-l1-say');
    });

    test('opens a warm-up challenge', () => {
        const result = resolve('course-a/a-l0/a-l0-where');
        expect(result.target).toBe(LESSON_URL_TARGET.CHALLENGE);
        expect(result.lesson.id).toBe('a-l0');
    });

    test('finds the challenge by its id even when the course and the lesson moved', () => {
        const result = resolve('course-b/b-l1/a-l2-ask');
        expect(result.target).toBe(LESSON_URL_TARGET.CHALLENGE);
        expect(result.status).toBe(LESSON_URL_STATUS.EXACT);
        expect(result.course.id).toBe('course-a');
        expect(result.lesson.id).toBe('a-l2');
    });

    test('uses the aliases for old ids', () => {
        const result = resolve('course-a/a-l1/very-old-say');
        expect(result.target).toBe(LESSON_URL_TARGET.CHALLENGE);
        expect(result.status).toBe(LESSON_URL_STATUS.ALIAS);
        expect(result.challenge.id).toBe('a-l1-say');
        expect(resolve('course-a/old-lesson')).toMatchObject({
            target: LESSON_URL_TARGET.LESSON,
            status: LESSON_URL_STATUS.ALIAS,
        });
        expect(resolve('old-course')).toMatchObject({
            target: LESSON_URL_TARGET.COURSE,
            status: LESSON_URL_STATUS.ALIAS,
        });
    });

    test('opens the lesson or the course', () => {
        const lesson = resolve('course-a/a-l2');
        expect(lesson.target).toBe(LESSON_URL_TARGET.LESSON);
        expect(lesson.status).toBe(LESSON_URL_STATUS.EXACT);
        expect(lesson.course.id).toBe('course-a');
        expect(lesson.lesson.id).toBe('a-l2');
        expect(lesson.challenge).toBeNull();
        const course = resolve('course-b');
        expect(course.target).toBe(LESSON_URL_TARGET.COURSE);
        expect(course.course.id).toBe('course-b');
        expect(course.lesson).toBeNull();
    });

    test('falls back to the lesson, then the course, when a more precise id is unknown', () => {
        expect(resolve('course-a/a-l1/gone')).toMatchObject({
            target: LESSON_URL_TARGET.LESSON,
            status: LESSON_URL_STATUS.FALLBACK,
        });
        expect(resolve('course-a/gone/gone')).toMatchObject({
            target: LESSON_URL_TARGET.COURSE,
            status: LESSON_URL_STATUS.FALLBACK,
        });
    });

    test('opens the list of courses for unknown ids and for broken values', () => {
        for (const value of ['gone', 'gone/gone/gone', 'a//b', '<x>', '']) {
            const result = resolve(value);
            expect(result.target).toBe(LESSON_URL_TARGET.LIBRARY);
            expect(result.status).toBe(LESSON_URL_STATUS.NOT_FOUND);
            expect(result.course).toBeNull();
        }
    });
});

describe('lessonUrlFocusChallengeId', () => {
    test('is the first challenge of the lesson, or of the course', () => {
        expect(lessonUrlFocusChallengeId(resolve('course-a/a-l2'))).toBe('a-l2-ask');
        expect(lessonUrlFocusChallengeId(resolve('course-a'))).toBe('a-l0-where');
        expect(lessonUrlFocusChallengeId(resolve('gone'))).toBeNull();
    });
});

describe('lessonUrlFor', () => {
    test('builds the URL from the ids without encoding the slashes', () => {
        expect(LESSON_URL_BASE).toBe('https://smalruby.app/');
        expect(lessonUrlFor({ courseId: 'course-a', lessonId: 'a-l1', challengeId: 'a-l1-say' })).toBe(
            'https://smalruby.app/?lesson=course-a/a-l1/a-l1-say',
        );
        expect(lessonUrlFor({ courseId: 'course-a', lessonId: 'a-l1' })).toBe(
            'https://smalruby.app/?lesson=course-a/a-l1',
        );
        expect(lessonUrlFor({ courseId: 'course-a' }, 'https://preview.smalruby.app/x/')).toBe(
            'https://preview.smalruby.app/x/?lesson=course-a',
        );
    });

    test('builds the URL of a challenge from its id, and the URL opens it again', () => {
        const url = lessonUrlForChallenge('a-l2-ask', { courses: COURSES });
        expect(url).toBe('https://smalruby.app/?lesson=course-a/a-l2/a-l2-ask');
        const value = new URL(url).searchParams.get('lesson');
        expect(resolve(value).challenge.id).toBe('a-l2-ask');
        expect(lessonUrlForChallenge('gone', { courses: COURSES })).toBeNull();
    });
});

describe('lessonUrlOpenEvent', () => {
    test('sends how the URL was resolved and the ids that were opened', () => {
        expect(lessonUrlOpenEvent(resolve('course-a/a-l1/old-say'))).toEqual({
            category: 'lessons',
            action: 'url_open',
            label: 'alias',
            course_id: 'course-a',
            lesson_id: 'a-l1',
            challenge_id: 'a-l1-say',
            from_assignment: undefined, // eslint-disable-line no-undefined
            page: undefined, // eslint-disable-line no-undefined
            seconds: undefined, // eslint-disable-line no-undefined
        });
    });

    test('does not send the value of the URL when nothing was found', () => {
        const event = lessonUrlOpenEvent(resolve('my-name-is-taro'));
        expect(event.label).toBe('not_found');
        expect(event.course_id).toBeUndefined();
        expect(JSON.stringify(event)).not.toContain('taro');
    });

    test('is null while a teacher is logged in', () => {
        expect(lessonUrlOpenEvent(resolve('course-a'), { teacherLoggedIn: true })).toBeNull();
    });
});

describe('openLessonUrl', () => {
    const run = (value, options = {}) => {
        const actions = [];
        const sent = [];
        const result = openLessonUrl((a) => actions.push(a), value, {
            courses: COURSES,
            aliases: ALIASES,
            send: (e) => sent.push(e),
            ...options,
        });
        return { result, actions, sent, types: actions.map((a) => a.type) };
    };

    test('does nothing without the parameter', () => {
        const { result, actions, sent } = run(null);
        expect(result).toBeNull();
        expect(actions).toEqual([]);
        expect(sent).toEqual([]);
    });

    test('starts the challenge', () => {
        const { actions, sent } = run('course-a/a-l1/a-l1-move');
        const start = actions.find((a) => a.type === 'scratch-gui/lesson-mode/START_CHALLENGE');
        expect(start.challengeId).toBe('a-l1-move');
        expect(start.fromAssignment).toBe(false);
        expect(actions.some((a) => a.type === 'scratch-gui/modals/OPEN_MODAL')).toBe(false);
        expect(sent).toHaveLength(1);
        expect(sent[0].label).toBe('exact');
    });

    test('opens the list of lessons at the lesson', () => {
        const { actions } = run('course-a/a-l2');
        const focus = actions.find((a) => a.type === 'scratch-gui/lesson-mode/FOCUS_LESSONS_LIBRARY');
        expect(focus.challengeId).toBe('a-l2-ask');
        expect(focus.target).toBe('lesson');
        expect(actions.some((a) => a.type === 'scratch-gui/modals/OPEN_MODAL' && a.modal === 'lessonsLibrary')).toBe(
            true,
        );
    });

    test('opens the list of lessons at the course, pointing at the course (#4613)', () => {
        const { actions } = run('course-a');
        const focus = actions.find((a) => a.type === 'scratch-gui/lesson-mode/FOCUS_LESSONS_LIBRARY');
        expect(focus.target).toBe('course');
    });

    test('opens the list of lessons for unknown ids', () => {
        const { actions, sent } = run('gone');
        expect(actions.some((a) => a.type === 'scratch-gui/lesson-mode/FOCUS_LESSONS_LIBRARY')).toBe(false);
        expect(actions.some((a) => a.type === 'scratch-gui/modals/OPEN_MODAL' && a.modal === 'lessonsLibrary')).toBe(
            true,
        );
        expect(sent[0].label).toBe('not_found');
    });

    test('marks the lessons as seen (no first-time balloon on the lessons button)', () => {
        const { actions } = run('course-a');
        expect(actions.some((a) => /tutorial-onboarding/i.test(a.type))).toBe(true);
    });

    test('does not send while a teacher is logged in, and does not stop on a failed send', () => {
        expect(run('course-a', { teacherLoggedIn: true }).sent).toEqual([]);
        const { actions } = run('course-a/a-l1/a-l1-move', {
            send: () => {
                throw new Error('blocked');
            },
        });
        expect(actions.some((a) => a.type === 'scratch-gui/lesson-mode/START_CHALLENGE')).toBe(true);
    });
});
