// === Smalruby: This file is Smalruby-specific (answer problems: the practice with a time and points) ===
// 通し練習（問題のコースの `practice`）の、途中の状態。1 つのまとまりで、計っている途中と結果は、ブラウザにも残す。
// 通し練習を開いていないときは null。答えはここに持つ（ほかのコースの答えは answer-problem.js）。
import { practiceLessonOf } from '../lib/lessons/answer-problems/practice';
import {
    clearPracticeRecords,
    dropAttempt,
    finishAttempt,
    keepAttempt,
    loadAttempt,
    practiceScores,
    shelveAttempt,
} from '../lib/lessons/answer-problems/practice-store';
import { findChallenge } from '../lib/lessons/courses';
import answerProblem from './answer-problem';
import { ACTIVATE_DECK, CANCEL_START_CHALLENGE, CLEAR_PROGRESS, CLOSE_LESSON, OPEN_CHALLENGE } from './lesson-mode';

const CHOOSE_PRACTICE = 'scratch-gui/lesson-practice/CHOOSE';
const ANSWER_PRACTICE = 'scratch-gui/lesson-practice/ANSWER';
const ADD_TIME = 'scratch-gui/lesson-practice/ADD_TIME';
const MARK_TOLD = 'scratch-gui/lesson-practice/MARK_TOLD';
const FINISH = 'scratch-gui/lesson-practice/FINISH';

/** 形: 選ぶ所・時間を計って解く・答えを見ながら解く・結果・見直し。 */
export const PRACTICE_MODES = Object.freeze({
    CHOOSE: 'choose',
    TIMED: 'timed',
    OPEN: 'open',
    RESULT: 'result',
    REVIEW: 'review',
});
const { CHOOSE, TIMED, OPEN, RESULT, REVIEW } = PRACTICE_MODES;
// 移れる形。結果へは、解き終わったとき（FINISH）にも移る
const NEXT_MODES = { [CHOOSE]: [TIMED, OPEN], [RESULT]: [REVIEW, CHOOSE], [REVIEW]: [RESULT] };

const initialState = null;

const begin = (lessonId, at, mode = CHOOSE, startedAt = null) => ({
    lessonId,
    mode,
    // いまの問題（チャレンジ id）
    at,
    // チャレンジ id → `{values, answered}`（answer-problem.js と同じ形）
    answers: {},
    // 見直しで直している答え（answers と同じ形）。見直すたびに、計ったときの answers から始める
    review: null,
    // かかった時間（ms）
    ms: 0,
    // 計り始めた日時と、解き終えた日時
    startedAt,
    finishedAt: null,
    // 答えていない所を、もう知らせたか
    told: false,
    // 点（lib/lessons/answer-problems/practice.js の gradePractice）
    result: null,
    // 結果のあいだだけ: 初めて計って解いた点（レッスンの id → 点）と、この回の点がブラウザに残っているか（practice-store.js）
    scores: {},
    isKept: false,
    // ほかの問題が開くのを待って、移る形。`{mode, at, startedAt}`
    starting: null,
});

const stepIdsOf = ({ at }) => findChallenge(at).lesson.challenges.map(({ id }) => id);

/**
 * 形を変えるときに開く問題。計るとき・選び直すときは初めの問題、結果は最後の問題。
 * @param {object} state - 途中の状態。
 * @param {string} mode - PRACTICE_MODES。
 * @param {?string} [challengeId] - 見直す問題。
 * @returns {string} 問題（チャレンジ id）。
 */
export const practiceTarget = (state, mode, challengeId = null) => {
    const ids = stepIdsOf(state);
    if (mode === TIMED || mode === CHOOSE) return ids[0];
    if (mode === RESULT) return ids[ids.length - 1];
    return challengeId || state.at;
};

// 移る先の問題が開いている
const enter = (state, { at, mode, startedAt }) => {
    const here = { ...state, at, mode, starting: null };
    if (mode === REVIEW) return { ...here, review: state.answers };
    if (mode === RESULT) return { ...here, review: null };
    return begin(state.lessonId, at, mode, mode === TIMED ? startedAt : null);
};

const open = (state, challengeId) => {
    const found = findChallenge(challengeId);
    if (!found) return state;
    const { answerProblem: problem } = found.challenge;
    const lesson = problem && practiceLessonOf(problem.course, challengeId);
    if (!lesson) return null;
    if (!state || state.lessonId !== lesson.id) {
        const kept = loadAttempt(lesson);
        const fresh = begin(lesson.id, challengeId);
        return kept
            ? { ...fresh, ...kept, at: challengeId, ...(kept.mode === RESULT ? practiceScores(lesson.id) : {}) }
            : fresh;
    }
    const { mode, starting } = state;
    if (starting && starting.at === challengeId) return enter(state, starting);
    const here = { ...state, at: challengeId, starting: null };
    if (mode === TIMED || mode === RESULT) return here;
    // 見直しからは、結果に戻る
    if (mode === REVIEW) return { ...here, mode: RESULT, review: null };
    if (mode === OPEN && lesson.steps[0].id !== challengeId) return here;
    return begin(lesson.id, challengeId);
};

const choose = (state, { challengeId, mode, startedAt }) => {
    if (!(NEXT_MODES[state.mode] || []).includes(mode)) return state;
    const next = { at: practiceTarget(state, mode, challengeId), mode, startedAt };
    return next.at === state.at ? enter(state, next) : { ...state, starting: next };
};

const reduce = (state, action) => {
    if (action.type === OPEN_CHALLENGE) return open(state, action.challengeId);
    if (!state) return state;
    switch (action.type) {
        case CLOSE_LESSON:
        case ACTIVATE_DECK:
            return null;
        // 共有のパソコンで「自分の記録ではない」と答えたとき
        case CLEAR_PROGRESS:
            return begin(state.lessonId, state.at);
        case CANCEL_START_CHALLENGE:
            return state.starting ? { ...state, starting: null } : state;
        case CHOOSE_PRACTICE:
            return choose(state, action);
        case ANSWER_PRACTICE:
            if (state.mode === REVIEW) return { ...state, review: answerProblem(state.review, action.answer) };
            return [TIMED, OPEN].includes(state.mode)
                ? { ...state, answers: answerProblem(state.answers, action.answer) }
                : state;
        case ADD_TIME:
            return state.mode === TIMED && action.ms > 0 ? { ...state, ms: state.ms + action.ms } : state;
        case MARK_TOLD:
            return state.mode === TIMED ? { ...state, told: true } : state;
        case FINISH:
            return state.mode === TIMED
                ? { ...state, mode: RESULT, result: action.result, finishedAt: action.finishedAt }
                : state;
        default:
            return state;
    }
};

const isResult = (state) => Boolean(state) && [RESULT, REVIEW].includes(state.mode);
const isTimed = (state) => Boolean(state) && state.mode === TIMED;

/**
 * 変わったことを、ブラウザに残す（lib/lessons/answer-problems/practice-store.js）。できた印（lesson-mode.js）と同じく、どの
 * 画面が出ているかによらないように、ここで行う。残すのは、計っている途中と結果だけ。
 * @param {?object} state - 前の状態。
 * @param {?object} next - 新しい状態。
 * @param {object} action - action。
 * @returns {?object} 新しい状態。
 */
const keep = (state, next, action) => {
    if (action.type === CLEAR_PROGRESS) {
        clearPracticeRecords(action.clearedAt);
        return next;
    }
    if (next === state) {
        // ほかのレッスンを始めたあとは、前に残っていた途中を、ページを開いたときに自分では開かない
        if (!state && action.type === OPEN_CHALLENGE) shelveAttempt();
        return next;
    }
    if (isTimed(next)) keepAttempt(next);
    else if (isResult(next)) {
        if (isTimed(state)) return { ...next, ...finishAttempt(next) };
        if (!state) keepAttempt(next);
    } else if (!state) shelveAttempt();
    else if (isTimed(state) && !next && action.type !== OPEN_CHALLENGE && !action.quitsPractice) {
        // ほかの作品を開いたときなど。次に開くと、続きから
        shelveAttempt();
    } else if (isTimed(state) || isResult(state)) dropAttempt(state.startedAt);
    return next;
};

const reducer = (state = initialState, action) => keep(state, reduce(state, action), action);

/**
 * 形を変える。ほかの問題へ移るときは、その問題が開いたときに変わる（practiceTarget の問題を、呼ぶ側が始める）。
 * @param {string} mode - PRACTICE_MODES。
 * @param {object} [options] - オプション。
 * @param {?string} [options.challengeId] - 見直す問題。
 * @param {string} [options.startedAt] - 計り始めた日時（ISO 文字列）。
 * @returns {object} action。
 */
const choosePractice = (mode, { challengeId = null, startedAt = new Date().toISOString() } = {}) => ({
    type: CHOOSE_PRACTICE,
    mode,
    challengeId,
    startedAt,
});

/**
 * 答えを書く・答えたことを覚える。
 * @param {object} answer - answer-problem.js の action（setAnswer など）。
 * @returns {object} action。
 */
const answerPractice = (answer) => ({ type: ANSWER_PRACTICE, answer });

/**
 * 計った時間を足す。
 * @param {number} ms - 足す時間。
 * @returns {object} action。
 */
const addPracticeTime = (ms) => ({ type: ADD_TIME, ms });

/** @returns {object} 答えていない所を知らせた action。 */
const markPracticeTold = () => ({ type: MARK_TOLD });

/**
 * 解き終わる。
 * @param {object} result - 点。
 * @param {string} [finishedAt] - 解き終えた日時（ISO 文字列）。
 * @returns {object} action。
 */
const finishPractice = (result, finishedAt = new Date().toISOString()) => ({ type: FINISH, result, finishedAt });

/**
 * @param {object} state - Redux の state。
 * @returns {?object} 通し練習の途中の状態。
 */
const getPractice = (state) => state.scratchGui.lessonPractice || null;

export {
    reducer as default,
    initialState as lessonPracticeInitialState,
    addPracticeTime,
    answerPractice,
    choosePractice,
    finishPractice,
    getPractice,
    markPracticeTold,
};
