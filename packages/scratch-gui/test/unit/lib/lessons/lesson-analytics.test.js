import { findCourse } from '../../../../src/lib/lessons/courses';
import {
    activityDiagramEvent,
    sendActivityDiagramEvent,
    activeNow,
    activeTime,
    resetSharedLessonAnalytics,
    installVisibilityTracking,
    LESSON_ANALYTICS_CATEGORY,
    LESSON_EVENTS,
    buildLessonEvent,
    createLessonAnalyticsMemo,
    lessonAnalyticsSnapshot,
    lessonEventIds,
    lessonEventToSend,
    materialOpenEvent,
    sendLessonEvent,
    sendMaterialOpenEvent,
    stepLessonAnalytics,
} from '../../../../src/lib/lessons/lesson-analytics';

const closed = {
    courseId: null,
    lessonId: null,
    challengeId: null,
    fromAssignment: false,
    hintSession: 0,
    hintVisible: false,
    hintIndex: 0,
    justCompletedId: null,
    mostlyDoneCourseId: null,
    libraryVisible: false,
    libraryFocus: false,
    teacherLoggedIn: false,
};

const opened = (overrides = {}) => ({
    ...closed,
    courseId: 'kyou-kara-programmer',
    lessonId: 'blocks-l1',
    challengeId: 'blocks-l1-click-say',
    hintSession: 1,
    hintVisible: true,
    hintIndex: 0,
    ...overrides,
});

const ids = {
    course_id: 'kyou-kara-programmer',
    lesson_id: 'blocks-l1',
    challenge_id: 'blocks-l1-click-say',
    from_assignment: false,
};

// 状態の並びを時刻つきで流し、出たイベントを全部集める
const run = (steps) => {
    let memo = createLessonAnalyticsMemo();
    const events = [];
    for (const [snapshot, now] of steps) {
        const result = stepLessonAnalytics(memo, snapshot, now);
        memo = result.memo;
        events.push(...result.events);
    }
    return events;
};

const actions = (events) => events.map((e) => e.action);

describe('lesson analytics', () => {
    test('uses the lessons category for every event', () => {
        const events = run([
            [{ ...closed, libraryVisible: true }, 0],
            [opened(), 1000],
            [opened({ hintIndex: 1 }), 5000],
        ]);
        expect(events.length).toBeGreaterThan(0);
        events.forEach((e) => expect(e.category).toBe(LESSON_ANALYTICS_CATEGORY));
        expect(LESSON_ANALYTICS_CATEGORY).toBe('lessons');
    });

    test('sends library_open with menu / next when the lesson table opens', () => {
        expect(run([[{ ...closed, libraryVisible: true }, 0]])).toEqual([
            { category: 'lessons', action: LESSON_EVENTS.LIBRARY_OPEN, label: 'menu' },
        ]);
        const next = run([
            [opened({ hintVisible: false }), 0],
            [opened({ hintVisible: false, libraryVisible: true, libraryFocus: true }), 10],
        ]);
        expect(next[next.length - 1]).toEqual({ category: 'lessons', action: 'library_open', label: 'next' });
    });

    test('does not resend library_open while the table stays open', () => {
        const events = run([
            [{ ...closed, libraryVisible: true }, 0],
            [{ ...closed, libraryVisible: true }, 10],
        ]);
        expect(actions(events)).toEqual(['library_open']);
    });

    test('sends challenge_open with ids and from_assignment', () => {
        const events = run([[opened({ hintVisible: false }), 0]]);
        expect(events).toEqual([
            { category: 'lessons', action: 'challenge_open', label: 'blocks-l1-click-say', ...ids },
        ]);
        const fromAssignment = run([[opened({ hintVisible: false, fromAssignment: true }), 0]]);
        expect(fromAssignment[0].from_assignment).toBe(true);
    });

    test('sends challenge_open again when the same challenge is reopened', () => {
        const events = run([
            [opened({ hintVisible: false }), 0],
            [opened({ hintVisible: false, hintSession: 2 }), 1000],
        ]);
        expect(actions(events)).toEqual(['challenge_open', 'challenge_open']);
    });

    test('sends challenge_complete with seconds since the challenge opened', () => {
        const events = run([
            [opened({ hintVisible: false }), 1000],
            [opened({ hintVisible: false, justCompletedId: 'blocks-l1-click-say' }), 63400],
        ]);
        expect(events[1]).toEqual({
            category: 'lessons',
            action: 'challenge_complete',
            label: 'blocks-l1-click-say',
            ...ids,
            seconds: 62,
        });
    });

    test('sends challenge_complete again after the toast is dismissed and it is done again', () => {
        const done = { hintVisible: false, justCompletedId: 'blocks-l1-click-say' };
        const events = run([
            [opened({ hintVisible: false }), 0],
            [opened(done), 10000],
            [opened(done), 11000],
            [opened({ hintVisible: false }), 12000],
            [opened(done), 20000],
        ]);
        expect(actions(events)).toEqual(['challenge_open', 'challenge_complete', 'challenge_complete']);
        expect(events[2].seconds).toBe(20);
    });

    test('does not send challenge_complete for a challenge that is not open', () => {
        const events = run([
            [opened({ hintVisible: false }), 0],
            [opened({ hintVisible: false, justCompletedId: 'other' }), 1000],
        ]);
        expect(actions(events)).toEqual(['challenge_open']);
    });

    test('sends hint_view with page and dwell time when moving to the next page', () => {
        const events = run([
            [opened(), 0],
            [opened({ hintIndex: 1 }), 12400],
        ]);
        expect(events[1]).toEqual({
            category: 'lessons',
            action: 'hint_view',
            label: 'blocks-l1-click-say',
            ...ids,
            page: 1,
            seconds: 12,
        });
    });

    test('ends a hint page on prev, close, completion and closing the lesson', () => {
        const events = run([
            [opened(), 0],
            [opened({ hintIndex: 1 }), 1000], // page 1 (1s)
            [opened({ hintIndex: 0 }), 3000], // page 2 (2s)
            [opened({ hintIndex: 0, hintVisible: false }), 6000], // page 1 (3s) closed
            [opened({ hintIndex: 0 }), 10000], // reopen page 1
            [opened({ hintIndex: 0, hintVisible: false, justCompletedId: 'blocks-l1-click-say' }), 14000], // 4s
            [opened({ hintIndex: 0, justCompletedId: 'blocks-l1-click-say' }), 20000], // shown again
            [closed, 25000], // 5s closed lesson
        ]);
        const hints = events.filter((e) => e.action === 'hint_view').map((e) => [e.page, e.seconds]);
        expect(hints).toEqual([
            [1, 1],
            [2, 2],
            [1, 3],
            [1, 4],
            [1, 5],
        ]);
    });

    test('ends the hint page before the completion event', () => {
        const events = run([
            [opened(), 0],
            [opened({ hintVisible: false, justCompletedId: 'blocks-l1-click-say' }), 5000],
        ]);
        expect(actions(events)).toEqual(['challenge_open', 'hint_view', 'challenge_complete']);
    });

    test('ends the hint page when another challenge opens with the hint still shown', () => {
        const events = run([
            [opened({ hintIndex: 2 }), 0],
            [opened({ challengeId: 'blocks-l1-other', hintSession: 2, hintIndex: 0 }), 7000],
        ]);
        expect(actions(events)).toEqual(['challenge_open', 'hint_view', 'challenge_open']);
        expect(events[1]).toMatchObject({ challenge_id: 'blocks-l1-click-say', page: 3, seconds: 7 });
        expect(events[2]).toMatchObject({ challenge_id: 'blocks-l1-other' });
    });

    test('does not send anything when nothing changes', () => {
        let memo = createLessonAnalyticsMemo();
        memo = stepLessonAnalytics(memo, opened(), 0).memo;
        expect(stepLessonAnalytics(memo, opened(), 5000).events).toEqual([]);
    });

    test('never sends personal or class data', () => {
        const events = run([
            [{ ...closed, libraryVisible: true }, 0],
            [opened({ fromAssignment: true }), 10],
            [opened({ fromAssignment: true, hintIndex: 1 }), 20],
            [opened({ fromAssignment: true, hintVisible: false, justCompletedId: 'blocks-l1-click-say' }), 30],
        ]);
        const allowed = [
            'category',
            'action',
            'label',
            'course_id',
            'lesson_id',
            'challenge_id',
            'from_assignment',
            'page',
            'seconds',
        ];
        events.forEach((e) => Object.keys(e).forEach((k) => expect(allowed).toContain(k)));
    });

    test('lessonAnalyticsSnapshot reads the lesson mode and the lessons library modal', () => {
        const state = {
            scratchGui: {
                lessonMode: {
                    courseId: 'c',
                    lessonId: 'l',
                    challengeId: 'x',
                    fromAssignment: true,
                    hintSession: 3,
                    hintVisible: true,
                    hintIndex: 2,
                    justCompletedId: null,
                    libraryFocusChallengeId: 'x',
                    progress: { challenges: {} },
                },
                modals: { lessonsLibrary: true },
                classroom: { teacherLoggedIn: true },
            },
        };
        expect(lessonAnalyticsSnapshot(state)).toEqual({
            courseId: 'c',
            lessonId: 'l',
            challengeId: 'x',
            fromAssignment: true,
            hintSession: 3,
            hintVisible: true,
            hintIndex: 2,
            justCompletedId: null,
            mostlyDoneCourseId: null,
            libraryVisible: true,
            libraryFocus: true,
            teacherLoggedIn: true,
        });
    });

    test('buildLessonEvent / lessonEventIds build a button event from the current challenge', () => {
        const current = {
            course: { id: 'kyou-kara-programmer' },
            lesson: { id: 'blocks-l1' },
            challenge: { id: 'blocks-l1-click-say' },
        };
        expect(buildLessonEvent(LESSON_EVENTS.LESSON_END, lessonEventIds(current, false))).toEqual({
            category: 'lessons',
            action: 'lesson_end',
            label: 'blocks-l1-click-say',
            ...ids,
        });
        expect(lessonEventIds(null, false)).toBeNull();
    });

    test('［どこがまだ？］ sends which phrase was marked as page, and nothing else (#5858)', () => {
        const send = jest.fn();
        const current = { course: { id: 'c' }, lesson: { id: 'l' }, challenge: { id: 'x' } };
        sendLessonEvent(LESSON_EVENTS.NOT_YET_VIEW, current, { page: 2 }, send);
        expect(send).toHaveBeenCalledWith({
            category: 'lessons',
            action: 'not_yet_view',
            label: 'x',
            course_id: 'c',
            lesson_id: 'l',
            challenge_id: 'x',
            from_assignment: false,
            page: 2,
        });
    });

    test('sendLessonEvent sends through the given sender and swallows failures', () => {
        const send = jest.fn();
        const current = { course: { id: 'c' }, lesson: { id: 'l' }, challenge: { id: 'x' } };
        sendLessonEvent(LESSON_EVENTS.ANSWER_VIEW, current, { fromAssignment: true }, send);
        expect(send).toHaveBeenCalledWith({
            category: 'lessons',
            action: 'answer_view',
            label: 'x',
            course_id: 'c',
            lesson_id: 'l',
            challenge_id: 'x',
            from_assignment: true,
        });
        const failing = jest.fn(() => {
            throw new Error('no dataLayer');
        });
        expect(() => sendLessonEvent(LESSON_EVENTS.ANSWER_VIEW, current, {}, failing)).not.toThrow();
        // チャレンジを開いていなければ送らない
        const none = jest.fn();
        sendLessonEvent(LESSON_EVENTS.LESSON_END, null, {}, none);
        expect(none).not.toHaveBeenCalled();
    });

    test('every lessons event sets all six keys (unused ones undefined) so GTM forgets the previous values', () => {
        const keys = ['course_id', 'lesson_id', 'challenge_id', 'from_assignment', 'page', 'seconds'];
        const events = run([
            [opened(), 0],
            [opened({ hintIndex: 1 }), 3000],
            [opened({ challengeId: 'blocks-l1-other', hintSession: 2, hintVisible: false }), 5000],
            [
                opened({ challengeId: 'blocks-l1-other', hintSession: 2, hintVisible: false, libraryVisible: true }),
                6000,
            ],
        ]);
        expect(actions(events)).toEqual([
            'challenge_open',
            'hint_view',
            'hint_view',
            'challenge_open',
            'library_open',
        ]);
        events.forEach((e) => keys.forEach((k) => expect(Object.keys(e)).toContain(k)));
        // hint_view のあとの challenge_open では page / seconds が undefined
        const reopened = events[3];
        expect(reopened.page).toBeUndefined();
        expect(reopened.seconds).toBeUndefined();
        expect(reopened.challenge_id).toBe('blocks-l1-other');
        // library_open は id も消す
        expect(events[4].challenge_id).toBeUndefined();
        const send = jest.fn();
        sendLessonEvent(
            LESSON_EVENTS.LESSON_END,
            { course: { id: 'c' }, lesson: { id: 'l' }, challenge: { id: 'x' } },
            {},
            send,
        );
        keys.forEach((k) => expect(Object.keys(send.mock.calls[0][0])).toContain(k));
    });

    test('sends nothing while a classroom teacher is logged in, but keeps the memory going', () => {
        let memo = createLessonAnalyticsMemo();
        let result = stepLessonAnalytics(memo, opened({ teacherLoggedIn: true }), 0);
        expect(result.events).toEqual([]);
        memo = result.memo;
        result = stepLessonAnalytics(memo, opened({ teacherLoggedIn: true, hintIndex: 1 }), 1000);
        expect(result.events).toEqual([]);
        // ログアウトしても、先生のときに開いたチャレンジを開いたことにはしない
        result = stepLessonAnalytics(result.memo, opened({ hintIndex: 1 }), 2000);
        expect(result.events).toEqual([]);
        const send = jest.fn();
        const current = { course: { id: 'c' }, lesson: { id: 'l' }, challenge: { id: 'x' } };
        sendLessonEvent(LESSON_EVENTS.ANSWER_VIEW, current, { teacherLoggedIn: true }, send);
        expect(send).not.toHaveBeenCalled();
    });

    test('activeTime subtracts the time the tab was hidden', () => {
        expect(activeTime(10000, 0, null)).toBe(10000);
        expect(activeTime(10000, 3000, null)).toBe(7000);
        // いま裏にある分も引く
        expect(activeTime(10000, 3000, 8000)).toBe(5000);
    });

    test('installVisibilityTracking accumulates hidden time from visibilitychange', () => {
        let listener = null;
        const doc = { hidden: false, addEventListener: (type, fn) => (listener = fn) };
        let t = 0;
        resetSharedLessonAnalytics();
        installVisibilityTracking(doc, () => t);
        expect(activeNow(1000)).toBe(1000);
        t = 1000;
        doc.hidden = true;
        listener();
        expect(activeNow(5000)).toBe(1000);
        t = 6000;
        doc.hidden = false;
        listener();
        expect(activeNow(8000)).toBe(3000);
        // 2 回目は見張りを足さない
        const again = { hidden: false, addEventListener: jest.fn() };
        installVisibilityTracking(again, () => t);
        expect(again.addEventListener).not.toHaveBeenCalled();
        resetSharedLessonAnalytics();
    });
});

describe('activity diagram analytics (#1647)', () => {
    const ALL_KEYS = ['course_id', 'lesson_id', 'challenge_id', 'from_assignment', 'page', 'seconds'];

    test('outside a lesson: label is sprite / stage and every lessons item is there as undefined', () => {
        const event = activityDiagramEvent(closed, 'sprite');
        expect(event).toEqual({
            category: LESSON_ANALYTICS_CATEGORY,
            action: LESSON_EVENTS.ACTIVITY_DIAGRAM_OPEN,
            label: 'sprite',
            course_id: undefined, // eslint-disable-line no-undefined
            lesson_id: undefined, // eslint-disable-line no-undefined
            challenge_id: undefined, // eslint-disable-line no-undefined
            from_assignment: undefined, // eslint-disable-line no-undefined
            page: undefined, // eslint-disable-line no-undefined
            seconds: undefined, // eslint-disable-line no-undefined
        });
        ALL_KEYS.forEach((key) => expect(Object.prototype.hasOwnProperty.call(event, key)).toBe(true));
        expect(activityDiagramEvent(closed, 'stage').label).toBe('stage');
    });

    test('in a lesson: the ids of the current challenge are added', () => {
        const event = activityDiagramEvent(opened({ fromAssignment: true }), 'stage');
        expect(event).toMatchObject({
            action: 'activity_diagram_open',
            label: 'stage',
            course_id: opened().courseId,
            lesson_id: opened().lessonId,
            challenge_id: opened().challengeId,
            from_assignment: true,
        });
        expect(event.page).toBeUndefined();
        expect(event.seconds).toBeUndefined();
    });

    test('does not send for a logged-in teacher or a label that is not decided', () => {
        expect(activityDiagramEvent({ ...closed, teacherLoggedIn: true }, 'sprite')).toBeNull();
        expect(activityDiagramEvent(closed, 'Sprite1')).toBeNull();
        expect(activityDiagramEvent(null, 'sprite')).toBeNull();
    });

    test('sendActivityDiagramEvent sends once and swallows a failure', () => {
        const send = jest.fn();
        sendActivityDiagramEvent(closed, 'sprite', send);
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][0].action).toBe('activity_diagram_open');
        expect(() =>
            sendActivityDiagramEvent(closed, 'sprite', () => {
                throw new Error('no dataLayer');
            }),
        ).not.toThrow();
        const none = jest.fn();
        sendActivityDiagramEvent({ ...closed, teacherLoggedIn: true }, 'sprite', none);
        expect(none).not.toHaveBeenCalled();
    });
});

describe('related material analytics (#2795)', () => {
    const course = {
        id: 'chat-wo-tsukurou',
        materials: [{ id: 'kairyudo-twoway-web' }, { id: 'worksheet-d2-chat' }],
    };

    test('material_open has the material id as the label and the course id; the other items are undefined', () => {
        expect(materialOpenEvent(course, 'worksheet-d2-chat')).toEqual({
            category: 'lessons',
            action: LESSON_EVENTS.MATERIAL_OPEN,
            label: 'worksheet-d2-chat',
            course_id: 'chat-wo-tsukurou',
            lesson_id: undefined,
            challenge_id: undefined,
            from_assignment: undefined,
            page: undefined,
            seconds: undefined,
        });
        expect(LESSON_EVENTS.MATERIAL_OPEN).toBe('material_open');
    });

    test('nothing for a teacher or a material that is not in the course', () => {
        expect(materialOpenEvent(course, 'worksheet-d2-chat', { teacherLoggedIn: true })).toBeNull();
        expect(materialOpenEvent(course, 'free text')).toBeNull();
        expect(materialOpenEvent(null, 'worksheet-d2-chat')).toBeNull();
    });

    test('sendMaterialOpenEvent sends it and swallows a failure', () => {
        const send = jest.fn();
        sendMaterialOpenEvent(course, 'kairyudo-twoway-web', {}, send);
        expect(send).toHaveBeenCalledWith(expect.objectContaining({ label: 'kairyudo-twoway-web' }));
        expect(() =>
            sendMaterialOpenEvent(course, 'kairyudo-twoway-web', {}, () => {
                throw new Error('no dataLayer');
            }),
        ).not.toThrow();
        const quiet = jest.fn();
        sendMaterialOpenEvent(course, 'kairyudo-twoway-web', { teacherLoggedIn: true }, quiet);
        expect(quiet).not.toHaveBeenCalled();
    });
});

describe('most of a course is done (course_mostly_done)', () => {
    const course = findCourse('array-index');
    const challengeIds = course.lessons.flatMap((lesson) => lesson.challenges.map((c) => c.id));
    const stateAfter = (count, lessonMode = {}) => {
        const done = challengeIds.slice(0, count);
        const last = done[count - 1];
        const challenges = Object.fromEntries(
            done.map((id) => [id, { completedAt: '2027-01-01T00:00:00.000Z', courseId: course.id, lessonId: 'x' }]),
        );
        return {
            scratchGui: {
                lessonMode: {
                    courseId: course.id,
                    lessonId: 'array-index-l3',
                    challengeId: last,
                    justCompletedId: last,
                    justCompletedNew: true,
                    progress: { version: 1, challenges },
                    ...lessonMode,
                },
                modals: {},
            },
        };
    };

    test('70% rounded up: 7 of 9 is the time, 6 and 8 are not', () => {
        expect(challengeIds).toHaveLength(9);
        expect(lessonAnalyticsSnapshot(stateAfter(6)).mostlyDoneCourseId).toBeNull();
        expect(lessonAnalyticsSnapshot(stateAfter(7)).mostlyDoneCourseId).toBe('array-index');
        expect(lessonAnalyticsSnapshot(stateAfter(8)).mostlyDoneCourseId).toBeNull();
    });

    // 高校の「情報Ⅰ」のコース。どれも同じ数え方（表・回数・途中の値・空欄・書きかえの種類によらない）
    test.each([
        ['trace-table', 10, 7],
        ['array-index', 9, 7],
        ['nested-loops', 15, 11],
        ['time-model', 9, 7],
        ['full-practice', 9, 7],
    ])('%s: of %i challenges, the %ith is the time', (courseId, total, goal) => {
        const ids = findCourse(courseId).lessons.flatMap((lesson) => lesson.challenges.map((c) => c.id));
        expect(ids).toHaveLength(total);
        const reached = ids.filter((id, index) => {
            const challenges = Object.fromEntries(
                ids.slice(0, index + 1).map((done) => [done, { completedAt: '2027-01-01T00:00:00.000Z' }]),
            );
            const now = { courseId, challengeId: id, justCompletedId: id, progress: { version: 1, challenges } };
            return lessonAnalyticsSnapshot(stateAfter(1, now)).mostlyDoneCourseId === courseId;
        });
        expect(reached).toEqual([ids[goal - 1]]);
    });

    test('doing the 7th one again is not the time', () => {
        expect(lessonAnalyticsSnapshot(stateAfter(7, { justCompletedNew: false })).mostlyDoneCourseId).toBeNull();
    });

    // 通し練習を計って解くと、1 回分の 3 つが一度にできる。7 つめは、開いている 9 つめと同じときにできる
    describe('when a whole lesson is completed at once', () => {
        const [seventh, eighth] = challengeIds.slice(6);
        const atOnce = (isNew, lessonMode = {}) =>
            stateAfter(9, { justCompletedWith: [seventh, eighth].map((id) => ({ id, isNew })), ...lessonMode });

        test('is the time, when the 7th is one of the others', () => {
            expect(lessonAnalyticsSnapshot(atOnce(true)).mostlyDoneCourseId).toBe(course.id);
        });

        // 前に 5 つと、いま開いている 1 つができていて、ほかの 2 つが一度にできた
        test('is the time, also when only the one which is open was done before', () => {
            const justCompletedWith = challengeIds.slice(5, 7).map((id) => ({ id, isNew: true }));
            const state = stateAfter(8, { justCompletedNew: false, justCompletedWith });
            expect(lessonAnalyticsSnapshot(state).mostlyDoneCourseId).toBe(course.id);
        });

        test('is not the time when the others were done before', () => {
            expect(lessonAnalyticsSnapshot(atOnce(false)).mostlyDoneCourseId).toBeNull();
        });

        test('challenge_complete is sent for each, with the seconds only for the one which is open', () => {
            const done = lessonAnalyticsSnapshot(atOnce(true));
            const before = { ...done, justCompletedId: null, mostlyDoneCourseId: null, completedWith: null };
            const events = run([
                [before, 0],
                [done, 5000],
            ]).slice(1);
            expect(events.map(({ action, label, seconds }) => [action, label, seconds])).toEqual([
                ['challenge_complete', seventh, undefined],
                ['challenge_complete', eighth, undefined],
                ['challenge_complete', done.challengeId, 5],
                ['course_mostly_done', course.id, undefined],
            ]);
            expect(events[0]).toMatchObject({ challenge_id: seventh, course_id: course.id });
        });
    });

    test('is sent after challenge_complete, with the course only', () => {
        const events = run([
            [opened({ hintVisible: false }), 0],
            [opened({ hintVisible: false, justCompletedId: 'blocks-l1-click-say', mostlyDoneCourseId: 'c' }), 1000],
        ]);
        expect(actions(events)).toEqual(['challenge_open', 'challenge_complete', 'course_mostly_done']);
        expect(events[2]).toEqual({
            category: 'lessons',
            action: 'course_mostly_done',
            label: 'c',
            course_id: 'c',
            lesson_id: undefined,
            challenge_id: undefined,
            from_assignment: undefined,
            page: undefined,
            seconds: undefined,
        });
    });

    test('is sent once on the device, even after the records are cleared', () => {
        window.localStorage.clear();
        const event = { action: 'course_mostly_done', course_id: 'array-index' };
        expect(lessonEventToSend(event)).toBe(true);
        expect(lessonEventToSend(event)).toBe(false);
        expect(lessonEventToSend({ ...event, course_id: 'trace-table' })).toBe(true);
        expect(lessonEventToSend({ action: 'challenge_open', course_id: 'array-index' })).toBe(true);
        expect(lessonEventToSend({ action: 'challenge_open', course_id: 'array-index' })).toBe(true);
    });
});
