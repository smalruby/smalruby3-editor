import {
    LESSON_PROGRESS_STORAGE_KEY,
    emptyProgress,
    markChallengeCompleted as markProgress,
    saveProgress,
} from '../../../src/lib/lessons/lesson-progress';
import { LESSON_ROLE_STORAGE_KEY, ROLE_SOURCES } from '../../../src/lib/lessons/lesson-role';
import { READINESS_STORAGE_KEY, emptyReadiness, recommendedChallengeIds } from '../../../src/lib/lessons/readiness';
import { ROLES } from '../../../src/lib/lessons/role-swap';
import { SPOTLIGHT_SEEN_STORAGE_KEY, markSpotlightSeen } from '../../../src/lib/lessons/spotlight-seen';
import { activateDeck } from '../../../src/reducers/cards';
import reducer, {
    clearLessonsLibraryFocus,
    closeLesson,
    dismissCompleted,
    hideCompleted,
    showCompleted,
    focusLessonsLibrary,
    focusLessonsLibraryStart,
    getCurrentChallenge,
    isAskingRubyLine,
    isLessonMode,
    lessonModeInitialState,
    markChallengeCompleted,
    markChallengesCompleted,
    openChallenge,
    reloadProgress,
    clearProgress,
    requestProgressSend,
    startChallenge,
    cancelStartChallenge,
    showHint,
    hideHint,
    finishHint,
    nextHint,
    prevHint,
    getLessonAllowedBlocks,
    getLessonDnclModeAllowed,
    getCurrentHint,
    setLibraryAssignmentOnly,
    getCurrentRole,
    setLessonRole,
    setMeshConnected,
    solvePartQuiz,
    missPartQuiz,
    answerReadiness,
    nextReadiness,
    markReadinessOffered,
    offerNotYet,
    setTaskPartsDone,
} from '../../../src/reducers/lesson-mode';

const wrap = (lessonMode) => ({ scratchGui: { lessonMode } });

describe('lesson-mode reducer', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    test('starts outside lesson mode', () => {
        expect(lessonModeInitialState.challengeId).toBeNull();
        expect(isLessonMode(wrap(lessonModeInitialState))).toBe(false);
        expect(getCurrentChallenge(wrap(lessonModeInitialState))).toBeNull();
    });

    test('openChallenge enters lesson mode with the course and lesson', () => {
        const state = reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz'));
        expect(state).toEqual(
            expect.objectContaining({
                courseId: 'kyou-kara-programmer',
                lessonId: 'blocks-l2',
                challengeId: 'blocks-l1-quiz',
            }),
        );
        expect(isLessonMode(wrap(state))).toBe(true);
        expect(getCurrentChallenge(wrap(state)).challenge.number).toBe(4);
    });

    test('openChallenge ignores unknown ids', () => {
        const state = reducer(lessonModeInitialState, openChallenge('no-such-challenge'));
        expect(state).toBe(lessonModeInitialState);
    });

    test('closeLesson leaves lesson mode but keeps the progress', () => {
        let state = reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz'));
        state = reducer(state, markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z'));
        state = reducer(state, closeLesson());
        expect(isLessonMode(wrap(state))).toBe(false);
        expect(state.courseId).toBeNull();
        expect(state.progress.challenges['blocks-l1-quiz']).toBeTruthy();
    });

    test('markChallengeCompleted updates the progress and writes it to localStorage', () => {
        const state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-broadcast', '2026-11-10T00:00:00.000Z'),
        );
        expect(state.progress.challenges['blocks-l1-broadcast'].completedAt).toBe('2026-11-10T00:00:00.000Z');
        const saved = JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        expect(saved.challenges['blocks-l1-broadcast'].lessonId).toBe('blocks-l3');
    });

    test('markChallengeCompleted keeps records another tab wrote after start-up', () => {
        // 別のタブが起動後に書いた記録
        saveProgress(markProgress(emptyProgress(), 'blocks-l1-quiz', '2026-11-10T00:00:00.000Z'));
        const state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-broadcast', '2026-11-10T01:00:00.000Z'),
        );
        expect(Object.keys(state.progress.challenges).sort()).toEqual(['blocks-l1-broadcast', 'blocks-l1-quiz']);
        const saved = JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        expect(Object.keys(saved.challenges).sort()).toEqual(['blocks-l1-broadcast', 'blocks-l1-quiz']);
    });

    // 写し（Redux）にだけ記録があり、localStorage に無いとき（起動後に消された・#2978）も、できたら書き戻す
    test('markChallengeCompleted writes the record back when only the copy in memory has it', () => {
        const state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-broadcast', '2026-11-10T00:00:00.000Z'),
        );
        window.localStorage.removeItem(LESSON_PROGRESS_STORAGE_KEY);
        const again = reducer(state, markChallengeCompleted('blocks-l1-broadcast', '2026-11-11T00:00:00.000Z'));
        expect(again.justCompletedId).toBe('blocks-l1-broadcast');
        const saved = JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        // 記録は最初の日時のまま
        expect(saved.challenges['blocks-l1-broadcast'].completedAt).toBe('2026-11-10T00:00:00.000Z');
    });

    // 別のタブで記録を消したあと、開いたままのタブで「できた」をしても、前の人の記録を戻さない（#2980）
    test('markChallengeCompleted does not write back records another tab cleared', () => {
        let state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z'),
        );
        state = reducer(state, markChallengeCompleted('blocks-l1-broadcast', '2026-11-10T00:00:00.000Z'));
        // 別のタブの「本人の確認」で消した
        reducer(lessonModeInitialState, clearProgress('2026-11-11T00:00:00.000Z'));
        // もうできているチャレンジをもう一度できた（#2979 の道）
        const again = reducer(state, markChallengeCompleted('blocks-l1-broadcast', '2026-11-12T00:00:00.000Z'));
        let saved = JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        expect(Object.keys(saved.challenges)).toEqual(['blocks-l1-broadcast']);
        expect(saved.challenges['blocks-l1-broadcast'].completedAt).toBe('2026-11-12T00:00:00.000Z');
        expect(Object.keys(again.progress.challenges)).toEqual(['blocks-l1-broadcast']);
        expect(again.justCompletedNew).toBe(true);
        // 新しいチャレンジができた（前からある道）
        const fresh = reducer(state, markChallengeCompleted('blocks-l1-count', '2026-11-12T00:00:00.000Z'));
        saved = JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        expect(Object.keys(saved.challenges).sort()).toEqual(['blocks-l1-broadcast', 'blocks-l1-count']);
        expect(Object.keys(fresh.progress.challenges).sort()).toEqual(['blocks-l1-broadcast', 'blocks-l1-count']);
    });

    test('reloadProgress drops records another tab cleared', () => {
        const state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z'),
        );
        reducer(lessonModeInitialState, clearProgress('2026-11-11T00:00:00.000Z'));
        const reloaded = reducer(state, reloadProgress());
        expect(reloaded.progress.challenges).toEqual({});
        expect(reducer(reloaded, reloadProgress())).toBe(reloaded);
    });

    test('markChallengeCompleted does not write when localStorage already has the record', () => {
        const state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-broadcast', '2026-11-10T00:00:00.000Z'),
        );
        const setItem = jest.spyOn(Object.getPrototypeOf(window.localStorage), 'setItem');
        try {
            reducer(state, markChallengeCompleted('blocks-l1-broadcast', '2026-11-11T00:00:00.000Z'));
            expect(setItem).not.toHaveBeenCalledWith(LESSON_PROGRESS_STORAGE_KEY, expect.anything());
        } finally {
            setItem.mockRestore();
        }
    });

    test('reloadProgress takes in records another tab wrote without writing back', () => {
        const state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-broadcast', '2026-11-10T00:00:00.000Z'),
        );
        // 別のタブが書いた記録（こちらの分は含まない）
        saveProgress(markProgress(emptyProgress(), 'blocks-l1-quiz', '2026-11-10T01:00:00.000Z'));
        const reloaded = reducer(state, reloadProgress());
        expect(Object.keys(reloaded.progress.challenges).sort()).toEqual(['blocks-l1-broadcast', 'blocks-l1-quiz']);
        const saved = JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        expect(Object.keys(saved.challenges)).toEqual(['blocks-l1-quiz']);
        // 変わらなければ同じ state
        expect(reducer(reloaded, reloadProgress())).toBe(reloaded);
    });

    test('clearProgress empties the lesson records on the device (本人の確認 #1600)', () => {
        const state = reducer(
            lessonModeInitialState,
            markChallengeCompleted('blocks-l1-broadcast', '2026-11-10T00:00:00.000Z'),
        );
        const cleared = reducer(state, clearProgress());
        expect(cleared.progress.challenges).toEqual({});
        expect(cleared.justCompletedId).toBeNull();
        const saved = JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        expect(saved.challenges).toEqual({});
        // 消した日時を残す（別のタブの写しに残った記録を戻さないため・#2980）
        expect(typeof saved.clearedAt).toBe('string');
        expect(cleared.progress.clearedAt).toBe(saved.clearedAt);
    });

    // 課題バーの全文を開くあいだだけ、クイズのある「できた！」を隠して、閉じたら出し直す（#1639 Q1）
    test('hideCompleted / showCompleted hide the "You did it!" toast for a while without dismissing it', () => {
        const opened = reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz'));
        expect(opened.completedHidden).toBe(false);
        // 「できた！」が出ていなければ何もしない
        expect(reducer(opened, hideCompleted())).toBe(opened);
        const done = reducer(opened, markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z'));
        const hidden = reducer(done, hideCompleted());
        expect(hidden.completedHidden).toBe(true);
        expect(hidden.justCompletedId).toBe('blocks-l1-quiz');
        expect(reducer(hidden, hideCompleted())).toBe(hidden);
        const shown = reducer(hidden, showCompleted());
        expect(shown.completedHidden).toBe(false);
        expect(shown.justCompletedId).toBe('blocks-l1-quiz');
        expect(reducer(shown, showCompleted())).toBe(shown);
        // 閉じる・チャレンジを開き直す・もう一度できたときは、隠したのを解く
        expect(reducer(hidden, dismissCompleted()).completedHidden).toBe(false);
        expect(reducer(hidden, openChallenge('blocks-l1-quiz')).completedHidden).toBe(false);
        expect(
            reducer(hidden, markChallengeCompleted('blocks-l1-quiz', '2026-11-11T00:00:00.000Z')).completedHidden,
        ).toBe(false);
    });

    test('requestProgressSend counts the requests to send the progress to the class', () => {
        const once = reducer(lessonModeInitialState, requestProgressSend());
        expect(once.progressSendRequest).toBe(1);
        expect(reducer(once, requestProgressSend()).progressSendRequest).toBe(2);
    });

    test('markChallengeCompleted shows "You did it!" for that challenge, even when already completed', () => {
        const opened = reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz'));
        expect(opened.justCompletedId).toBeNull();
        const first = reducer(opened, markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z'));
        expect(first.justCompletedId).toBe('blocks-l1-quiz');
        const dismissed = reducer(first, dismissCompleted());
        expect(dismissed.justCompletedId).toBeNull();
        expect(dismissed.progress).toBe(first.progress);
        expect(reducer(dismissed, dismissCompleted())).toBe(dismissed);
        // completed again: the record keeps the first time but the toast shows again
        const again = reducer(dismissed, markChallengeCompleted('blocks-l1-quiz', '2026-11-11T00:00:00.000Z'));
        expect(again.justCompletedId).toBe('blocks-l1-quiz');
        expect(again.progress.challenges['blocks-l1-quiz'].completedAt).toBe('2026-11-10T00:00:00.000Z');
        // unknown ids change nothing
        expect(reducer(dismissed, markChallengeCompleted('nope', '2026-11-11T00:00:00.000Z'))).toBe(dismissed);
    });

    test('opening another challenge or closing the lesson hides "You did it!"', () => {
        const done = reducer(
            reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz')),
            markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z'),
        );
        expect(reducer(done, openChallenge('blocks-l1-count')).justCompletedId).toBeNull();
        expect(reducer(done, closeLesson()).justCompletedId).toBeNull();
    });

    test('markChallengeCompleted fills the time when not given', () => {
        const action = markChallengeCompleted('blocks-l1-broadcast');
        expect(Number.isNaN(Date.parse(action.completedAt))).toBe(false);
    });
});

describe('lesson-mode reducer: starting a challenge', () => {
    test('startChallenge records the challenge to open without entering lesson mode yet', () => {
        const state = reducer(lessonModeInitialState, startChallenge('blocks-l1-click-say'));
        expect(state.pendingChallengeId).toBe('blocks-l1-click-say');
        expect(isLessonMode(wrap(state))).toBe(false);
    });

    test('startChallenge ignores unknown ids', () => {
        expect(reducer(lessonModeInitialState, startChallenge('no-such-challenge'))).toBe(lessonModeInitialState);
    });

    test('cancelStartChallenge clears the pending challenge', () => {
        let state = reducer(lessonModeInitialState, startChallenge('blocks-l1-click-say'));
        state = reducer(state, cancelStartChallenge());
        expect(state.pendingChallengeId).toBeNull();
        // 何も待っていなければ同じ state
        expect(reducer(state, cancelStartChallenge())).toBe(state);
    });

    test('openChallenge clears the pending challenge and enters lesson mode', () => {
        let state = reducer(lessonModeInitialState, startChallenge('blocks-l1-click-say'));
        state = reducer(state, openChallenge('blocks-l1-click-say'));
        expect(state.pendingChallengeId).toBeNull();
        expect(state.challengeId).toBe('blocks-l1-click-say');
    });

    test('fromAssignment is carried from startChallenge to the opened challenge (for GA)', () => {
        let state = reducer(lessonModeInitialState, startChallenge('blocks-l1-click-say', { fromAssignment: true }));
        expect(state.pendingFromAssignment).toBe(true);
        state = reducer(state, openChallenge('blocks-l1-click-say'));
        expect(state.fromAssignment).toBe(true);
        expect(state.pendingFromAssignment).toBe(false);
        // ふつうに開いたときは false
        state = reducer(state, startChallenge('blocks-l1-quiz'));
        state = reducer(state, openChallenge('blocks-l1-quiz'));
        expect(state.fromAssignment).toBe(false);
        // startChallenge を通らずに開いたときも false
        state = reducer(state, startChallenge('blocks-l1-click-say', { fromAssignment: true }));
        state = reducer(state, openChallenge('blocks-l1-quiz'));
        expect(state.fromAssignment).toBe(false);
        // 閉じたら消す
        state = reducer(state, closeLesson());
        expect(state.fromAssignment).toBe(false);
    });

    test('fromReview is carried like fromAssignment, and the last assignment challenge is kept (#2300)', () => {
        let state = reducer(lessonModeInitialState, startChallenge('chat-l1-sequence', { fromAssignment: true }));
        state = reducer(state, openChallenge('chat-l1-sequence'));
        expect(state.lastAssignmentChallengeId).toBe('chat-l1-sequence');
        expect(state.fromReview).toBe(false);
        state = reducer(state, startChallenge('chat-l0-readiness', { fromReview: true }));
        expect(state.pendingFromReview).toBe(true);
        state = reducer(state, openChallenge('chat-l0-readiness'));
        expect(state.fromReview).toBe(true);
        expect(state.fromAssignment).toBe(false);
        expect(state.pendingFromReview).toBe(false);
        // おさらいの中でも、前の課題のチャレンジを覚えたまま。閉じても消さない（「課題にもどる」の行き先）
        expect(state.lastAssignmentChallengeId).toBe('chat-l1-sequence');
        state = reducer(state, closeLesson());
        expect(state.fromReview).toBe(false);
        expect(state.lastAssignmentChallengeId).toBe('chat-l1-sequence');
        // startChallenge を通らずに開いたときは false
        state = reducer(state, startChallenge('chat-l0-readiness', { fromReview: true }));
        state = reducer(state, openChallenge('blocks-l1-quiz'));
        expect(state.fromReview).toBe(false);
        // 取り消したら消す
        state = reducer(state, startChallenge('chat-l0-readiness', { fromReview: true }));
        state = reducer(state, cancelStartChallenge());
        expect(state.pendingFromReview).toBe(false);
    });

    test('closeLesson also drops a pending challenge', () => {
        let state = reducer(lessonModeInitialState, startChallenge('blocks-l1-click-say'));
        state = reducer(state, closeLesson());
        expect(state.pendingChallengeId).toBeNull();
    });

    test('opening a tutorial deck leaves lesson mode and drops a pending challenge', () => {
        let state = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
        state = reducer(state, startChallenge('blocks-l1-quiz'));
        state = reducer(state, activateDeck('chat-1-basic-1'));
        expect(isLessonMode(wrap(state))).toBe(false);
        expect(state.pendingChallengeId).toBeNull();
    });

    test('opening a tutorial deck outside lesson mode keeps the state as is', () => {
        const state = reducer(lessonModeInitialState, activateDeck('chat-1-basic-1'));
        expect(state).toBe(lessonModeInitialState);
    });
});

describe('lesson-mode reducer: the Japanese mode (#1741)', () => {
    test('the Japanese mode is allowed outside lesson mode', () => {
        expect(getLessonDnclModeAllowed(wrap(lessonModeInitialState))).toBe(true);
    });

    test('the Japanese mode is not allowed in a lesson that does not say so', () => {
        const state = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
        expect(getLessonDnclModeAllowed(wrap(state))).toBe(false);
    });

    test('the Japanese mode is allowed again after the lesson ends', () => {
        const inLesson = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
        expect(getLessonDnclModeAllowed(wrap(reducer(inLesson, closeLesson())))).toBe(true);
    });

    test('the Japanese mode is allowed in a lesson with allowDnclMode', () => {
        const courses = require('../../../src/lib/lessons/courses');
        const found = courses.findChallenge('blocks-l1-click-say');
        const spy = jest
            .spyOn(courses, 'findChallenge')
            .mockReturnValue({ ...found, lesson: { ...found.lesson, allowDnclMode: true } });
        try {
            const state = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
            expect(getLessonDnclModeAllowed(wrap(state))).toBe(true);
        } finally {
            spy.mockRestore();
        }
    });
});

describe('lesson-mode reducer: allowed blocks', () => {
    test('getLessonAllowedBlocks is null outside lesson mode', () => {
        expect(getLessonAllowedBlocks(wrap(lessonModeInitialState))).toBeNull();
    });

    test('getLessonAllowedBlocks returns the challenge allowedBlocks with a stable reference', () => {
        const state = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
        const allowed = getLessonAllowedBlocks(wrap(state));
        expect(allowed.event).toEqual(['event_whenthisspriteclicked']);
        expect(getLessonAllowedBlocks(wrap(state))).toBe(allowed);
    });

    test('getLessonAllowedBlocks is null for a challenge that does not restrict the palette', () => {
        // レッスン 1 のチャレンジはどれもパレットを絞るので、絞らないチャレンジに見せかける
        const courses = require('../../../src/lib/lessons/courses');
        const real = courses.findChallenge;
        const spy = jest.spyOn(courses, 'findChallenge').mockImplementation((id) => {
            const found = real(id);
            return found && { ...found, challenge: { ...found.challenge, allowedBlocks: null } };
        });
        try {
            const state = reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz'));
            expect(getLessonAllowedBlocks(wrap(state))).toBeNull();
        } finally {
            spy.mockRestore();
        }
    });
});

describe('lesson-mode reducer: hints', () => {
    // ヒントが 3 つあるチャレンジに見せかける（2 つめは spotlight。最後の手段は無し）
    const withSteps = (state) => ({ ...state, challengeId: 'blocks-l1-click-say' });
    const STEPS = [
        { title: 'a', spotlight: false },
        { title: 'b', spotlight: true },
        { title: 'c', spotlight: false },
    ];
    let findChallengeSpy;
    let extra = {};
    let extraCourse = {};
    let extraLesson = {};

    beforeEach(() => {
        window.localStorage.clear();
        extra = {};
        extraCourse = {};
        extraLesson = {};
        const courses = require('../../../src/lib/lessons/courses');
        const real = courses.findChallenge;
        findChallengeSpy = jest.spyOn(courses, 'findChallenge').mockImplementation((id) => {
            const found = real(id);
            if (!found) return found;
            return {
                course: { ...found.course, ...extraCourse },
                lesson: { ...found.lesson, ...extraLesson },
                challenge: { ...found.challenge, steps: STEPS, debug: [], code: null, ...extra },
            };
        });
    });

    afterEach(() => {
        findChallengeSpy.mockRestore();
    });

    test('getCurrentHint is null outside lesson mode', () => {
        expect(getCurrentHint(wrap(lessonModeInitialState))).toBeNull();
    });

    test('opening a challenge opens the hint at the first step (no need to press the hint button)', () => {
        const state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        expect(getCurrentHint(wrap(state))).toEqual({
            visible: true,
            minimized: false,
            index: 0,
            stepIndex: 0,
            count: 3,
            step: STEPS[0],
            spotlight: false,
            lastResort: false,
            debug: [],
            code: null,
            session: 1,
        });
    });

    test('each opening of a challenge (even the same one) is a new hint session', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        const first = getCurrentHint(wrap(state)).session;
        state = reducer(state, openChallenge('blocks-l1-click-say'));
        expect(getCurrentHint(wrap(state)).session).toBe(first + 1);
        state = reducer(state, openChallenge('blocks-l1-quiz'));
        expect(getCurrentHint(wrap(withSteps(state))).session).toBe(first + 2);
    });

    test('the first time a challenge is opened, spotlight steps light up; the next time they do not', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        expect(state.hintSpotlight).toBe(true);
        expect(getCurrentHint(wrap(state)).spotlight).toBe(false);
        state = reducer(state, nextHint());
        expect(getCurrentHint(wrap(state)).spotlight).toBe(true);
        // 開いた時点で「見た」と記録される
        expect(JSON.parse(window.localStorage.getItem(SPOTLIGHT_SEEN_STORAGE_KEY))).toHaveProperty(
            'blocks-l1-click-say',
        );

        state = reducer(state, closeLesson());
        expect(state.hintSpotlight).toBe(false);
        state = withSteps(reducer(state, openChallenge('blocks-l1-click-say')));
        state = reducer(state, nextHint());
        expect(state.hintSpotlight).toBe(false);
        expect(getCurrentHint(wrap(state)).spotlight).toBe(false);
    });

    test('a challenge seen on another day does not spotlight, but a new challenge does', () => {
        markSpotlightSeen('blocks-l1-click-say', window.localStorage, '2026-01-01T00:00:00.000Z');
        let state = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
        expect(state.hintSpotlight).toBe(false);
        state = reducer(state, openChallenge('blocks-l1-quiz'));
        expect(state.hintSpotlight).toBe(true);
    });

    test('lesson 0 (warmup) spotlights every time it is opened', () => {
        markSpotlightSeen('blocks-l0-where', window.localStorage, '2026-01-01T00:00:00.000Z');
        let state = reducer(lessonModeInitialState, openChallenge('blocks-l0-where'));
        expect(state.hintSpotlight).toBe(true);
        state = reducer(state, closeLesson());
        state = reducer(state, openChallenge('blocks-l0-where'));
        expect(state.hintSpotlight).toBe(true);
    });

    test('debug tips or code add a last-resort page after the steps', () => {
        extra = { debug: [{ id: 'd1' }], code: 'when_clicked do\nend\n' };
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        expect(getCurrentHint(wrap(state)).count).toBe(4);
        state = reducer(state, nextHint());
        state = reducer(state, nextHint());
        expect(getCurrentHint(wrap(state)).lastResort).toBe(false);
        state = reducer(state, nextHint());
        expect(getCurrentHint(wrap(state))).toEqual(
            expect.objectContaining({
                index: 3,
                step: null,
                spotlight: false,
                lastResort: true,
                debug: [{ id: 'd1' }],
                code: 'when_clicked do\nend\n',
            }),
        );
        expect(reducer(state, nextHint())).toBe(state);

        extra = { debug: [], code: 'move(10)\n' };
        expect(getCurrentHint(wrap(state)).count).toBe(4);
        extra = { debug: [{ id: 'd1' }], code: null };
        expect(getCurrentHint(wrap(state)).count).toBe(4);
    });

    test('a course that hides the answer keeps the debug tips but drops the code (#4437)', () => {
        extraCourse = { hideAnswer: true };
        extra = { debug: [{ id: 'd1' }], code: 'move(10)\n' };
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        expect(getCurrentHint(wrap(state)).count).toBe(4);
        state = reducer(state, nextHint());
        state = reducer(state, nextHint());
        state = reducer(state, nextHint());
        expect(getCurrentHint(wrap(state))).toEqual(
            expect.objectContaining({ index: 3, lastResort: true, debug: [{ id: 'd1' }], code: null }),
        );
    });

    test('a course that hides the answer has no last-resort page when there are no debug tips (#4437)', () => {
        extraCourse = { hideAnswer: true };
        extra = { debug: [], code: 'move(10)\n' };
        const state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        expect(getCurrentHint(wrap(state)).count).toBe(3);
        expect(getCurrentHint(wrap(state)).code).toBeNull();
    });

    test('the lesson and the challenge can override hideAnswer of the course (#4437)', () => {
        extraCourse = { hideAnswer: true };
        extraLesson = { hideAnswer: false };
        extra = { debug: [], code: 'move(10)\n' };
        const state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        expect(getCurrentHint(wrap(state)).code).toBe('move(10)\n');
        extra = { debug: [], code: 'move(10)\n', hideAnswer: true };
        expect(getCurrentHint(wrap(state)).code).toBeNull();
        expect(getCurrentHint(wrap(state)).count).toBe(3);
    });

    test('showHint works for a challenge with only a last-resort page', () => {
        extra = { steps: [], code: 'move(10)\n' };
        let state = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
        state = reducer(state, showHint());
        expect(getCurrentHint(wrap(state))).toEqual(
            expect.objectContaining({ visible: true, index: 0, count: 1, step: null, lastResort: true }),
        );
    });

    test('a challenge without any hint page does not open the balloon', () => {
        extra = { steps: [], debug: [], code: null };
        const state = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
        expect(state.hintVisible).toBe(false);
        expect(reducer(state, showHint())).toBe(state);
    });

    test('showHint / hideHint toggle the balloon', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        state = reducer(state, hideHint());
        expect(getCurrentHint(wrap(state)).visible).toBe(false);
        state = reducer(state, showHint());
        expect(getCurrentHint(wrap(state)).visible).toBe(true);
        state = reducer(state, hideHint());
        expect(getCurrentHint(wrap(state)).visible).toBe(false);
    });

    test('nextHint / prevHint move within the steps and stop at the ends', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        expect(reducer(state, prevHint())).toBe(state);
        state = reducer(state, nextHint());
        state = reducer(state, nextHint());
        expect(getCurrentHint(wrap(state))).toEqual(expect.objectContaining({ index: 2, step: STEPS[2] }));
        expect(reducer(state, nextHint())).toBe(state);
        state = reducer(state, prevHint());
        expect(getCurrentHint(wrap(state)).index).toBe(1);
    });

    test('opening another challenge resets the hint to its first page (opened)', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        state = reducer(state, hideHint());
        state = reducer(state, nextHint());
        state = reducer(state, openChallenge('blocks-l1-repeat'));
        expect(state.hintVisible).toBe(true);
        expect(state.hintMinimized).toBe(false);
        expect(state.hintIndex).toBe(0);
    });

    test('every challenge with hints opens the hint on start (#2145), in any course', () => {
        ['blocks-l1-click-say', 'blocks-l1-if', 'chat-l1-sequence'].forEach((id) => {
            const state = reducer(lessonModeInitialState, openChallenge(id));
            expect(getCurrentHint(wrap(state))).toEqual(
                expect.objectContaining({ visible: true, minimized: false, index: 0 }),
            );
        });
    });

    test('defineLesson has no setting to keep the hint closed', () => {
        const { defineLesson } = require('../../../src/lib/lessons/courses');
        expect(defineLesson({ id: 'x', challenges: [] })).not.toHaveProperty('autoOpenHints');
    });

    test('hideHint makes the balloon small (a tag stays) and showHint brings back the same page', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        state = reducer(state, nextHint());
        state = reducer(state, nextHint());
        state = reducer(state, hideHint());
        expect(getCurrentHint(wrap(state))).toEqual(
            expect.objectContaining({ visible: false, minimized: true, index: 2 }),
        );
        // 小さくしたあとにもう一度小さくしても変わらない
        expect(reducer(state, hideHint())).toBe(state);
        state = reducer(state, showHint());
        expect(getCurrentHint(wrap(state))).toEqual(
            expect.objectContaining({ visible: true, minimized: false, index: 2 }),
        );
    });

    test('finishing, completing or closing the lesson removes the small tag', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        state = reducer(state, nextHint());
        const small = reducer(state, hideHint());
        expect(getCurrentHint(wrap(reducer(small, finishHint())))).toEqual(
            expect.objectContaining({ visible: false, minimized: false, index: 0 }),
        );
        const done = reducer(small, markChallengeCompleted('blocks-l1-click-say', '2026-11-10T00:00:00.000Z'));
        expect(getCurrentHint(wrap(done))).toEqual(
            expect.objectContaining({ visible: false, minimized: false, index: 1 }),
        );
        expect(reducer(small, closeLesson()).hintMinimized).toBe(false);
        // ほかのチャレンジができても札は消えない
        expect(
            reducer(small, markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z')).hintMinimized,
        ).toBe(true);
    });

    test('finishHint closes the balloon and the next open starts from the first page', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        state = reducer(state, nextHint());
        state = reducer(state, nextHint());
        state = reducer(state, finishHint());
        expect(getCurrentHint(wrap(state))).toEqual(expect.objectContaining({ visible: false, index: 0 }));
        state = reducer(state, showHint());
        expect(getCurrentHint(wrap(state))).toEqual(expect.objectContaining({ visible: true, index: 0 }));
        expect(reducer(lessonModeInitialState, finishHint())).toBe(lessonModeInitialState);
        // すでに閉じていて（小さくした札も無く）1 ページ目なら、何も変えない（同じ state を返す）
        const closed = reducer(state, finishHint());
        expect(reducer(closed, finishHint())).toBe(closed);
    });

    test('completing the open challenge closes the balloon and keeps its page', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        state = reducer(state, nextHint());
        state = reducer(state, markChallengeCompleted('blocks-l1-click-say', '2026-11-10T00:00:00.000Z'));
        expect(state.justCompletedId).toBe('blocks-l1-click-say');
        expect(getCurrentHint(wrap(state))).toEqual(expect.objectContaining({ visible: false, index: 1 }));
        state = reducer(state, showHint());
        expect(getCurrentHint(wrap(state))).toEqual(expect.objectContaining({ visible: true, index: 1 }));
    });

    test('completing another challenge does not close the balloon', () => {
        let state = withSteps(reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say')));
        state = reducer(state, markChallengeCompleted('blocks-l1-quiz', '2026-11-10T00:00:00.000Z'));
        expect(state.hintVisible).toBe(true);
    });

    test('hint actions do nothing outside lesson mode', () => {
        expect(reducer(lessonModeInitialState, showHint())).toBe(lessonModeInitialState);
        expect(reducer(lessonModeInitialState, nextHint())).toBe(lessonModeInitialState);
        expect(reducer(lessonModeInitialState, prevHint())).toBe(lessonModeInitialState);
    });
});

describe('lesson-mode reducer: lessons library focus', () => {
    const ID = 'blocks-l1-click-say';

    test('starts without a focus', () => {
        expect(lessonModeInitialState.libraryFocusChallengeId).toBeNull();
    });

    test('focusLessonsLibrary keeps the challenge, clearLessonsLibraryFocus removes it', () => {
        const focused = reducer(lessonModeInitialState, focusLessonsLibrary(ID));
        expect(focused.libraryFocusChallengeId).toBe(ID);
        expect(reducer(focused, focusLessonsLibrary(ID))).toBe(focused);
        const cleared = reducer(focused, clearLessonsLibraryFocus());
        expect(cleared.libraryFocusChallengeId).toBeNull();
        expect(reducer(cleared, clearLessonsLibraryFocus())).toBe(cleared);
    });

    test('ignores an unknown challenge', () => {
        expect(reducer(lessonModeInitialState, focusLessonsLibrary('no-such'))).toBe(lessonModeInitialState);
    });

    // URL で開いたとき（#4613）は、そのチャレンジ自身を見せる（コースなら、コースの見出しへスクロールする）
    test('focusLessonsLibrary keeps where the URL pointed, and clearLessonsLibraryFocus removes it', () => {
        expect(lessonModeInitialState.libraryFocusTarget).toBeNull();
        const course = reducer(lessonModeInitialState, focusLessonsLibrary(ID, 'course'));
        expect(course.libraryFocusChallengeId).toBe(ID);
        expect(course.libraryFocusTarget).toBe('course');
        expect(reducer(course, focusLessonsLibrary(ID, 'course'))).toBe(course);
        expect(reducer(course, focusLessonsLibrary(ID, 'lesson')).libraryFocusTarget).toBe('lesson');
        // 「次のチャレンジ」で開き直したら、URL の印は消える
        expect(reducer(course, focusLessonsLibrary(ID)).libraryFocusTarget).toBeNull();
        expect(reducer(course, clearLessonsLibraryFocus()).libraryFocusTarget).toBeNull();
    });

    test('ignores an unknown target', () => {
        expect(reducer(lessonModeInitialState, focusLessonsLibrary(ID, 'nope')).libraryFocusTarget).toBeNull();
    });

    test('focusLessonsLibraryStart marks the library to open at the next challenge to do (#1888)', () => {
        expect(lessonModeInitialState.libraryStartFocus).toBe(false);
        const started = reducer(lessonModeInitialState, focusLessonsLibraryStart());
        expect(started.libraryStartFocus).toBe(true);
        expect(reducer(started, focusLessonsLibraryStart())).toBe(started);
        const cleared = reducer(started, clearLessonsLibraryFocus());
        expect(cleared.libraryStartFocus).toBe(false);
    });

    test('closing the lesson keeps the focus (the library clears it when it closes)', () => {
        const open = reducer(reducer(lessonModeInitialState, openChallenge(ID)), focusLessonsLibrary(ID));
        expect(reducer(open, closeLesson()).libraryFocusChallengeId).toBe(ID);
    });

    describe('class assignment (#1599)', () => {
        test('justCompletedNew is true only when the completion added the record', () => {
            let state = reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz'));
            state = reducer(state, markChallengeCompleted('blocks-l1-quiz', '2026-11-15T00:00:00.000Z'));
            expect(state.justCompletedNew).toBe(true);
            state = reducer(state, dismissCompleted());
            expect(state.justCompletedNew).toBe(false);
            state = reducer(state, markChallengeCompleted('blocks-l1-quiz', '2026-11-15T00:05:00.000Z'));
            expect(state.justCompletedId).toBe('blocks-l1-quiz');
            expect(state.justCompletedNew).toBe(false);
        });

        test('markChallengesCompleted records them all, tells the last one, and remembers the others', () => {
            const [first, second, third] = ['table', 'blank', 'extend'].map((name) => `full-practice-l1-${name}`);
            let state = reducer(lessonModeInitialState, markChallengeCompleted(second, '2027-01-01T00:00:00.000Z'));
            state = reducer(state, openChallenge(third));
            state = reducer(state, markChallengesCompleted([first, second, third], '2027-01-02T00:00:00.000Z'));
            expect(Object.keys(state.progress.challenges)).toEqual(expect.arrayContaining([first, second, third]));
            expect(state.progress.challenges[second].completedAt).toBe('2027-01-01T00:00:00.000Z');
            expect(JSON.parse(window.localStorage.getItem(LESSON_PROGRESS_STORAGE_KEY)).challenges).toEqual(
                state.progress.challenges,
            );
            expect(state).toMatchObject({ justCompletedId: third, justCompletedNew: true });
            expect(state.justCompletedWith).toEqual([
                { id: first, isNew: true },
                { id: second, isNew: false },
            ]);
            // 次に 1 つだけできたときに残さない
            expect(reducer(state, markChallengeCompleted(third)).justCompletedWith).toEqual([]);
        });

        test('setLibraryAssignmentOnly is cleared when the library focus is cleared', () => {
            let state = reducer(lessonModeInitialState, setLibraryAssignmentOnly(true));
            expect(state.libraryAssignmentOnly).toBe(true);
            expect(reducer(state, setLibraryAssignmentOnly(true))).toBe(state);
            state = reducer(state, clearLessonsLibraryFocus());
            expect(state.libraryAssignmentOnly).toBe(false);
        });

        test('startChallenge keeps fromAssignment until the challenge opens', () => {
            let state = reducer(lessonModeInitialState, startChallenge('blocks-l1-quiz', { fromAssignment: true }));
            state = reducer(state, openChallenge('blocks-l1-quiz'));
            expect(state.fromAssignment).toBe(true);
        });
    });
});

describe('lesson-mode reducer: read-and-build challenge (mode readDiagram)', () => {
    // いまのコースに読んで作るチャレンジは無いので、テスト用の定義に見せかける
    const CHALLENGE_ID = 'blocks-l1-click-say';
    let findChallengeSpy;

    beforeEach(() => {
        window.localStorage.clear();
        const courses = require('../../../src/lib/lessons/courses');
        const real = courses.findChallenge;
        findChallengeSpy = jest.spyOn(courses, 'findChallenge').mockImplementation((id) => {
            const found = real(id);
            if (!found) return found;
            return {
                ...found,
                challenge: courses.defineChallenge({
                    id: found.challenge.id,
                    number: found.challenge.number,
                    mode: 'readDiagram',
                    task: found.challenge.task,
                    code: 'when_flag_clicked do\n  say("Hi")\nend\n',
                    // ふつうのチャレンジなら最後の手段のページが付く
                    debug: [{ id: 'x.debug1' }],
                    steps: [{ title: 'ignored' }, { title: 'ignored' }],
                }),
            };
        });
    });

    afterEach(() => {
        findChallengeSpy.mockRestore();
    });

    test('has only 3 hint pages and no last-resort page (no replacing with the answer)', () => {
        let state = reducer(lessonModeInitialState, openChallenge(CHALLENGE_ID));
        // 始めたら 1 ページ目（図と説明）が自動で開く
        let hint = getCurrentHint(wrap(state));
        expect(hint.visible).toBe(true);
        expect(hint.count).toBe(3);
        expect(hint.step.kind).toBe('read');
        expect(hint.lastResort).toBe(false);
        state = reducer(state, nextHint());
        expect(getCurrentHint(wrap(state)).step.kind).toBe('try');
        state = reducer(state, nextHint());
        hint = getCurrentHint(wrap(state));
        expect(hint.step.kind).toBe('answer');
        expect(hint.step.blocks).toContain('say("Hi")');
        expect(hint.lastResort).toBe(false);
        // 3 ページ目が最後（その先は無い）
        state = reducer(state, nextHint());
        expect(getCurrentHint(wrap(state)).index).toBe(2);
    });

    test('opens the hint on start (read and build)', () => {
        const state = reducer(lessonModeInitialState, openChallenge('blocks-l1-quiz'));
        expect(getCurrentHint(wrap(state)).visible).toBe(true);
    });
});

describe('lesson-mode reducer: the role of a pair challenge (#2061)', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    test('a challenge without roles has no role', () => {
        const state = reducer(lessonModeInitialState, openChallenge('chat-l3-mesh-signal'));
        expect(state.role).toBeNull();
        expect(getCurrentRole(wrap(state))).toBeNull();
    });

    test('without a role from the container: the Shimaraby role', () => {
        const state = reducer(lessonModeInitialState, openChallenge('chat-l4-send-repeat'));
        expect(getCurrentRole(wrap(state))).toEqual({ role: ROLES.SHIMARABY, source: ROLE_SOURCES.DEFAULT });
        expect(getCurrentChallenge(wrap(state)).challenge.code.ja).toContain('$シマラビのメッセージ');
    });

    test('the reducer does not read or write the device (the container does)', () => {
        window.localStorage.setItem(LESSON_ROLE_STORAGE_KEY, JSON.stringify({ role: 'shimacat', pair: null }));
        let state = reducer(lessonModeInitialState, openChallenge('chat-l3-mesh-variable'));
        expect(state.role).toBe(ROLES.SHIMARABY);
        window.localStorage.clear();
        state = reducer(state, setLessonRole(ROLES.SHIMACAT));
        expect(window.localStorage.getItem(LESSON_ROLE_STORAGE_KEY)).toBeNull();
    });

    test('choosing the Shimacat role swaps the challenge', () => {
        let state = reducer(lessonModeInitialState, openChallenge('chat-l3-mesh-variable'));
        state = reducer(state, setLessonRole(ROLES.SHIMACAT));
        expect(getCurrentRole(wrap(state))).toEqual({ role: ROLES.SHIMACAT, source: ROLE_SOURCES.CHOSEN });
        expect(getCurrentChallenge(wrap(state)).challenge.code.ja).toContain('$シマネコのきぶん');
        expect(getLessonAllowedBlocks(wrap(state))).toBe(getCurrentChallenge(wrap(state)).challenge.allowedBlocks);
    });

    test('closing the lesson clears the role, setLessonRole outside a role challenge does nothing', () => {
        let state = reducer(lessonModeInitialState, openChallenge('chat-l3-mesh-variable'));
        state = reducer(state, closeLesson());
        expect(state.role).toBeNull();
        expect(reducer(state, setLessonRole(ROLES.SHIMACAT))).toBe(state);
        const signal = reducer(lessonModeInitialState, openChallenge('chat-l3-mesh-signal'));
        expect(reducer(signal, setLessonRole(ROLES.SHIMACAT))).toBe(signal);
    });

    test('the role the container decided (remembered / seat pair) is used', () => {
        const state = reducer(
            lessonModeInitialState,
            openChallenge('chat-l4-send-once', {
                role: ROLES.SHIMACAT,
                roleSource: ROLE_SOURCES.SEAT,
                rolePair: '3-7',
            }),
        );
        expect(getCurrentRole(wrap(state))).toEqual({ role: ROLES.SHIMACAT, source: ROLE_SOURCES.SEAT });
        expect(state.rolePair).toBe('3-7');
    });

    test('startChallenge with a role (starting again in the other role) opens in that role', () => {
        let state = reducer(lessonModeInitialState, startChallenge('chat-l4-both-ways', { role: ROLES.SHIMACAT }));
        state = reducer(state, openChallenge('chat-l4-both-ways'));
        expect(getCurrentRole(wrap(state))).toEqual({ role: ROLES.SHIMACAT, source: ROLE_SOURCES.CHOSEN });
        expect(state.pendingRole).toBeNull();
    });

    test('setLessonRole with a seat source keeps how the role was decided and the pair', () => {
        let state = reducer(lessonModeInitialState, openChallenge('chat-l3-mesh-variable'));
        state = reducer(state, setLessonRole(ROLES.SHIMACAT, { roleSource: ROLE_SOURCES.SEAT, rolePair: '3-7' }));
        expect(getCurrentRole(wrap(state))).toEqual({ role: ROLES.SHIMACAT, source: ROLE_SOURCES.SEAT });
        expect(state.rolePair).toBe('3-7');
    });

    test('starting the same challenge again in the other role keeps the hint page', () => {
        let state = reducer(lessonModeInitialState, openChallenge('chat-l5-stamp'));
        state = reducer(state, nextHint());
        expect(state.hintIndex).toBe(1);
        state = reducer(state, startChallenge('chat-l5-stamp', { role: ROLES.SHIMACAT }));
        state = reducer(state, openChallenge('chat-l5-stamp'));
        expect(state.hintIndex).toBe(1);
        expect(state.role).toBe(ROLES.SHIMACAT);
        // ふつうに開き直したら 1 ページ目から
        state = reducer(reducer(state, startChallenge('chat-l5-stamp')), openChallenge('chat-l5-stamp'));
        expect(state.hintIndex).toBe(0);
    });
});

describe('the "where is it?" quiz of lesson 0 (#2134)', () => {
    const open = (id) => reducer(lessonModeInitialState, openChallenge(id));

    test('counts the questions answered in order, once each, up to the number of questions', () => {
        let state = open('blocks-l0-where');
        expect(state.partQuizSolved).toBe(0);
        state = reducer(state, solvePartQuiz('blocks-l0-where', 0));
        expect(state.partQuizSolved).toBe(1);
        // 同じ問いを 2 回数えない・先の問いを飛ばさない
        expect(reducer(state, solvePartQuiz('blocks-l0-where', 0))).toBe(state);
        expect(reducer(state, solvePartQuiz('blocks-l0-where', 3))).toBe(state);
        for (let i = 1; i < 5; i++) state = reducer(state, solvePartQuiz('blocks-l0-where', i));
        expect(state.partQuizSolved).toBe(5);
        expect(reducer(state, solvePartQuiz('blocks-l0-where', 5))).toBe(state);
    });

    test('ignores answers for another challenge and starts again when the challenge is opened', () => {
        let state = open('blocks-l0-where');
        expect(reducer(state, solvePartQuiz('blocks-l0-tabs', 0))).toBe(state);
        state = reducer(state, solvePartQuiz('blocks-l0-where', 0));
        expect(reducer(state, openChallenge('blocks-l0-where')).partQuizSolved).toBe(0);
        // クイズの無いチャレンジでは数えない
        const tabs = open('blocks-l0-tabs');
        expect(reducer(tabs, solvePartQuiz('blocks-l0-tabs', 0))).toBe(tabs);
    });

    test('isAskingRubyLine is true until the last line is answered (#4944)', () => {
        let state = open('ruby1-l1-read');
        expect(isAskingRubyLine(wrap(state))).toBe(true);
        for (let i = 0; i < 2; i++) state = reducer(state, solvePartQuiz('ruby1-l1-read', i));
        expect(isAskingRubyLine(wrap(state))).toBe(true);
        state = reducer(state, solvePartQuiz('ruby1-l1-read', 2));
        expect(isAskingRubyLine(wrap(state))).toBe(false);
        // 画面の部分を聞く問い・問いの無いチャレンジ・レッスンの外
        expect(isAskingRubyLine(wrap(open('blocks-l0-where')))).toBe(false);
        expect(isAskingRubyLine(wrap(open('ruby1-l1-edit-say')))).toBe(false);
        expect(isAskingRubyLine(wrap({ challengeId: null }))).toBe(false);
        expect(isAskingRubyLine({ scratchGui: {} })).toBe(false);
    });

    test('remembers a wrong answer until the challenge is opened again (for the lesson skip)', () => {
        let state = open('blocks-l0-where');
        expect(state.partQuizMissed).toBe(false);
        state = reducer(state, solvePartQuiz('blocks-l0-where', 0));
        state = reducer(state, missPartQuiz('blocks-l0-where'));
        expect(state.partQuizMissed).toBe(true);
        // 2 回目は同じ state
        expect(reducer(state, missPartQuiz('blocks-l0-where'))).toBe(state);
        // 正しく答えても消えない
        state = reducer(state, solvePartQuiz('blocks-l0-where', 1));
        expect(state.partQuizMissed).toBe(true);
        expect(reducer(state, openChallenge('blocks-l0-where')).partQuizMissed).toBe(false);
    });

    test('ignores a wrong answer for another challenge, a challenge without the quiz or a finished quiz', () => {
        const where = open('blocks-l0-where');
        expect(reducer(where, missPartQuiz('blocks-l0-tabs'))).toBe(where);
        const tabs = open('blocks-l0-tabs');
        expect(reducer(tabs, missPartQuiz('blocks-l0-tabs'))).toBe(tabs);
        let done = where;
        for (let i = 0; i < 5; i++) done = reducer(done, solvePartQuiz('blocks-l0-where', i));
        expect(reducer(done, missPartQuiz('blocks-l0-where'))).toBe(done);
    });
});

// じゅんびチェック（#2299）
describe('the readiness check of the chat course (#2299)', () => {
    const CHECK = 'chat-l0-readiness';
    const AT = '2026-11-21T10:00:00.000Z';
    const stored = () => JSON.parse(window.localStorage.getItem(READINESS_STORAGE_KEY));
    const open = () => reducer({ ...lessonModeInitialState, readiness: emptyReadiness() }, openChallenge(CHECK));

    beforeEach(() => {
        window.localStorage.clear();
    });

    test('records only the first choice of the current question and moves on with next', () => {
        let state = open();
        expect(state.readinessAnswered).toBe(0);
        expect(state.readinessChoice).toBeNull();
        // 次へは答えてから
        expect(reducer(state, nextReadiness(CHECK))).toBe(state);
        // 1 問め（どこでしょう？・正解は 0）でまちがえる
        state = reducer(state, answerReadiness(CHECK, 0, 2, AT));
        expect(state.readinessChoice).toEqual({ index: 0, choice: 2 });
        expect(state.readiness.courses['chat-wo-tsukurou'].answers['blocks-l0-where']).toEqual({
            correct: false,
            answeredAt: AT,
        });
        expect(stored().courses['chat-wo-tsukurou'].answers['blocks-l0-where'].correct).toBe(false);
        // 選びなおし・前の問い・ちがうチャレンジは数えない
        expect(reducer(state, answerReadiness(CHECK, 0, 0, AT))).toBe(state);
        expect(reducer(state, answerReadiness('chat-l1-sequence', 0, 0, AT))).toBe(state);
        state = reducer(state, nextReadiness(CHECK));
        expect(state.readinessAnswered).toBe(1);
        expect(state.readinessChoice).toBeNull();
        expect(reducer(state, answerReadiness(CHECK, 0, 0, AT))).toBe(state);
        // 2 問め（聞いて答えよう・正解は 1）は正解
        state = reducer(reducer(state, answerReadiness(CHECK, 1, 1, AT)), nextReadiness(CHECK));
        expect(state.readiness.courses['chat-wo-tsukurou'].answers['blocks-l1-ask-answer'].correct).toBe(true);
        expect(recommendedChallengeIds(state.readiness)).toEqual(['blocks-l0-where']);
        // 開きなおすと 1 問めから（記録はそのまま）
        const reopened = reducer(state, openChallenge(CHECK));
        expect(reopened.readinessAnswered).toBe(0);
        expect(reopened.readiness).toBe(state.readiness);
    });

    test('a challenge without the check does not record answers', () => {
        const state = reducer(lessonModeInitialState, openChallenge('chat-l1-sequence'));
        expect(reducer(state, answerReadiness('chat-l1-sequence', 0, 0, AT))).toBe(state);
    });

    test('clearing a recommended challenge removes the mark', () => {
        let state = reducer(open(), answerReadiness(CHECK, 0, 2, AT));
        state = reducer(state, markChallengeCompleted('blocks-l0-where', '2026-11-21T11:00:00.000Z'));
        expect(recommendedChallengeIds(state.readiness)).toEqual([]);
        expect(stored().courses['chat-wo-tsukurou'].answers['blocks-l0-where'].clearedAt).toBe(
            '2026-11-21T11:00:00.000Z',
        );
    });

    test('markReadinessOffered is remembered once; clearProgress also clears the check', () => {
        let state = reducer(open(), markReadinessOffered('chat-wo-tsukurou', AT));
        expect(state.readiness.offered).toEqual({ 'chat-wo-tsukurou': AT });
        expect(reducer(state, markReadinessOffered('chat-wo-tsukurou', AT))).toBe(state);
        state = reducer(state, clearProgress('2026-11-21T10:30:00.000Z'));
        // 消した日時を残す（別のタブの写しに残った記録を戻さないため・#3194）
        const cleared = { ...emptyReadiness(), clearedAt: '2026-11-21T10:30:00.000Z' };
        expect(state.readiness).toEqual(cleared);
        expect(stored()).toEqual(cleared);
    });

    // 別のタブで記録を消したあと、開いたままのタブで答えても、前の人の記録を戻さない（#3194）
    describe('after another tab cleared the record (#3194)', () => {
        const CLEARED = '2026-11-21T10:30:00.000Z';
        const LATER = '2026-11-21T11:00:00.000Z';
        // 前の人が 1 問めでまちがえ、「先にじゅんびチェックをする？」も聞いたタブ
        const before = () =>
            reducer(reducer(open(), markReadinessOffered('chat-wo-tsukurou', AT)), answerReadiness(CHECK, 0, 2, AT));
        const clearInAnotherTab = () => reducer(lessonModeInitialState, clearProgress(CLEARED));

        test('answering a question does not write back the answers before the clear', () => {
            let state = reducer(before(), nextReadiness(CHECK));
            clearInAnotherTab();
            // 2 問め（聞いて答えよう・正解は 1）でまちがえる
            state = reducer(state, answerReadiness(CHECK, 1, 0, LATER));
            const answers = { 'blocks-l1-ask-answer': { correct: false, answeredAt: LATER } };
            expect(stored().courses['chat-wo-tsukurou'].answers).toEqual(answers);
            expect(stored().offered).toEqual({});
            expect(stored().clearedAt).toBe(CLEARED);
            expect(state.readiness.courses['chat-wo-tsukurou'].answers).toEqual(answers);
            expect(recommendedChallengeIds(state.readiness)).toEqual(['blocks-l1-ask-answer']);
        });

        test('marking the offer does not write back the answers before the clear', () => {
            const state = before();
            clearInAnotherTab();
            // 写しでは聞いたことになっているが、消したので、もう一度聞いた印を付ける
            const offered = reducer(state, markReadinessOffered('chat-wo-tsukurou', LATER));
            expect(stored()).toEqual({
                ...emptyReadiness(),
                clearedAt: CLEARED,
                offered: { 'chat-wo-tsukurou': LATER },
            });
            expect(offered.readiness).toEqual(stored());
        });

        test('clearing a challenge does not write back the answers before the clear', () => {
            const state = before();
            clearInAnotherTab();
            const done = reducer(state, markChallengeCompleted('blocks-l0-where', LATER));
            expect(stored()).toEqual({ ...emptyReadiness(), clearedAt: CLEARED });
            expect(done.readiness).toEqual(stored());
            expect(recommendedChallengeIds(done.readiness)).toEqual([]);
        });

        test('reloadProgress drops the answers another tab cleared', () => {
            const state = before();
            clearInAnotherTab();
            const reloaded = reducer(state, reloadProgress());
            expect(reloaded.readiness).toEqual({ ...emptyReadiness(), clearedAt: CLEARED });
            expect(reducer(reloaded, reloadProgress())).toBe(reloaded);
        });
    });

    test('answering a question keeps the answers another tab wrote', () => {
        const state = open();
        // 別のタブが 2 問めに答えた
        reducer(
            reducer(reducer(open(), answerReadiness(CHECK, 0, 0, AT)), nextReadiness(CHECK)),
            answerReadiness(CHECK, 1, 0, AT),
        );
        reducer(state, answerReadiness(CHECK, 0, 2, '2026-11-21T11:00:00.000Z'));
        const answers = stored().courses['chat-wo-tsukurou'].answers;
        expect(answers['blocks-l0-where']).toEqual({ correct: false, answeredAt: '2026-11-21T11:00:00.000Z' });
        expect(answers['blocks-l1-ask-answer']).toEqual({ correct: false, answeredAt: AT });
    });
});

describe('the pages to connect and to choose a role are shown only when they are needed (#5560)', () => {
    const CONNECT = 'gui.lessons.chat.connect.pair';
    const ROLE = 'gui.lessons.chat.role';
    const VARIABLE = 'chat-l3-mesh-variable'; // 図 → つなごう → 役 → 作る…
    const run = (state, ...actions) => actions.reduce(reducer, state);
    const open = (id, connected = false) =>
        run(lessonModeInitialState, setMeshConnected(connected), openChallenge(id));
    const hintOf = (state) => getCurrentHint(wrap(state));
    const titleOf = (state) => hintOf(state).step.title.id;
    const position = (state) => `${hintOf(state).index + 1}/${hintOf(state).count}`;
    // 1 ページ目から最後まで進めたときの、ページの文言の id
    const walk = (state) => {
        const titles = [];
        for (let s = state; ; s = reducer(s, nextHint())) {
            const hint = hintOf(s);
            expect(hint.index).toBe(titles.length);
            titles.push(hint.step ? hint.step.title.id : 'last');
            if (hint.index === hint.count - 1) return titles;
        }
    };

    beforeEach(() => window.localStorage.clear());

    test('on your own: the page to connect is there, the page to choose a role is not', () => {
        const titles = walk(open(VARIABLE));
        expect(titles[1]).toBe(CONNECT);
        expect(titles).not.toContain(ROLE);
    });

    test('connected (in a pair, or by seat number in a class): the other way round, with the same number', () => {
        const titles = walk(open(VARIABLE, true));
        expect(titles[1]).toBe(ROLE);
        expect(titles).not.toContain(CONNECT);
        expect(titles).toHaveLength(walk(open(VARIABLE)).length);
    });

    test('connecting while reading "connect" keeps the page; the role comes next, and back passes over "connect"', () => {
        let state = run(open(VARIABLE), nextHint());
        expect(titleOf(state)).toBe(CONNECT);
        state = reducer(state, setMeshConnected(true));
        expect(titleOf(state)).toBe(CONNECT);
        expect(hintOf(state).visible).toBe(true);
        state = reducer(state, nextHint());
        expect(titleOf(state)).toBe(ROLE);
        expect(position(state)).toMatch(/^2\//);
        state = reducer(state, prevHint());
        expect(hintOf(state).stepIndex).toBe(0);
    });

    test('losing the connection while reading "role" keeps the page; back goes to "connect"', () => {
        let state = run(open(VARIABLE, true), nextHint(), setMeshConnected(false));
        expect(titleOf(state)).toBe(ROLE);
        state = reducer(state, prevHint());
        expect(titleOf(state)).toBe(CONNECT);
        state = reducer(state, nextHint());
        expect(titleOf(state)).not.toBe(ROLE);
    });

    test('on a later page, connecting changes neither the page nor its number', () => {
        const before = run(open(VARIABLE), nextHint(), nextHint(), nextHint());
        const after = reducer(before, setMeshConnected(true));
        expect(titleOf(after)).toBe(titleOf(before));
        expect(position(after)).toBe(position(before));
    });

    test('hintIndex (the page sent to GA) is the same number for the same page, connected or not', () => {
        const pageOf = (connected, title) => {
            let state = open(VARIABLE, connected);
            while (titleOf(state) !== title) state = reducer(state, nextHint());
            return state.hintIndex;
        };
        const made = `gui.lessons.challenge.${VARIABLE}.step4`;
        expect(pageOf(false, made)).toBe(3);
        expect(pageOf(true, made)).toBe(3);
        expect(pageOf(true, ROLE)).toBe(2);
    });

    test('a small hint comes back at the same page after connecting', () => {
        const state = run(open(VARIABLE), nextHint(), hideHint(), setMeshConnected(true), showHint());
        expect(titleOf(state)).toBe(CONNECT);
    });

    test('choosing a role starts again at the page of the role', () => {
        let state = run(open(VARIABLE, true), nextHint());
        state = run(state, startChallenge(VARIABLE, { role: ROLES.SHIMACAT }), openChallenge(VARIABLE));
        expect(getCurrentRole(wrap(state)).role).toBe(ROLES.SHIMACAT);
        expect(titleOf(state)).toBe(ROLE);
    });

    test('closing the lesson does not forget the connection', () => {
        const state = run(open(VARIABLE, true), closeLesson(), openChallenge('chat-l4-send-repeat'), nextHint());
        expect(titleOf(state)).toBe(ROLE);
    });

    test('the same connection again is the same state', () => {
        const state = open(VARIABLE, true);
        expect(reducer(state, setMeshConnected(true))).toBe(state);
    });

    test.each([
        'chat-l3-mesh-signal',
        'chat-l4-send-once',
        'chat-l4-group',
        'ctrl-l4-send',
        'ctrl-l4-receive-led',
        'ctrl-l4-signal-motor',
        'ctrl-l5-doorbell',
    ])('%s leaves out its page to connect once connected', (id) => {
        const isConnect = (title) => /connect\.(pair|group)$|mesh-signal\.step3$/.test(title);
        expect(walk(open(id)).filter(isConnect)).toHaveLength(1);
        expect(walk(open(id, true)).filter(isConnect)).toEqual([]);
    });
});

describe('［どこがまだ？］（#5858）', () => {
    const ID = 'blocks-l1-click-say';
    const PAIR = 'chat-l4-send-once';
    const run = (...actions) => actions.reduce(reducer, { ...lessonModeInitialState, progress: emptyProgress() });
    const offered = [openChallenge(ID), setTaskPartsDone(ID, [false, true]), offerNotYet(ID)];

    beforeEach(() => {
        window.localStorage.clear();
    });

    test('is offered for the open challenge and keeps up with the phrases', () => {
        expect(run(openChallenge(ID))).toMatchObject({ notYetOffered: false, taskPartsDone: null });
        const state = run(...offered);
        expect(state).toMatchObject({ notYetOffered: true, taskPartsDone: [false, true] });
        expect(reducer(state, setTaskPartsDone(ID, [true, true]))).toMatchObject({
            notYetOffered: true,
            taskPartsDone: [true, true],
        });
    });

    test('ignores another challenge and the time outside lessons', () => {
        const state = run(openChallenge(ID));
        expect(reducer(state, offerNotYet(PAIR))).toBe(state);
        expect(reducer(state, setTaskPartsDone(PAIR, [true]))).toBe(state);
        const closed = run(...offered, closeLesson());
        expect(closed).toMatchObject({ notYetOffered: false, taskPartsDone: null });
        expect(reducer(closed, offerNotYet(ID))).toBe(closed);
    });

    test('goes away with "You did it!" and does not come back when that is closed', () => {
        const state = run(...offered, markChallengeCompleted(ID), dismissCompleted());
        expect(state.notYetOffered).toBe(false);
    });

    test('starts over when the challenge is opened again, also after it was done', () => {
        expect(run(...offered, openChallenge(ID))).toMatchObject({ notYetOffered: false, taskPartsDone: null });
        expect(run(...offered, markChallengeCompleted(ID), openChallenge(ID), offerNotYet(ID)).notYetOffered).toBe(
            true,
        );
    });

    test('starts over when the role changes, not when only the reason of the role changes', () => {
        const state = run(
            openChallenge(PAIR, { role: ROLES.SHIMARABY }),
            setTaskPartsDone(PAIR, [true]),
            offerNotYet(PAIR),
        );
        expect(reducer(state, setLessonRole(ROLES.SHIMARABY, { roleSource: ROLE_SOURCES.SEAT })).notYetOffered).toBe(
            true,
        );
        expect(reducer(state, setLessonRole(ROLES.SHIMACAT))).toMatchObject({
            notYetOffered: false,
            taskPartsDone: null,
        });
    });
});
