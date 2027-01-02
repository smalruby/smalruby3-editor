// === Smalruby: This file is Smalruby-specific (answer problems: the practice with a time and points) ===
// 通し練習（問題のコースの `practice`）の、途中の状態。1 つのまとまりで、そのまま保存できる形（JSON）にする。
// 通し練習を開いていないときは null。答えはここに持つ（ほかのコースの答えは answer-problem.js）。
import { practiceLessonOf } from '../lib/lessons/answer-problems/practice';
import { findChallenge } from '../lib/lessons/courses';
import answerProblem from './answer-problem';
import { ACTIVATE_DECK, CANCEL_START_CHALLENGE, CLEAR_PROGRESS, CLOSE_LESSON, OPEN_CHALLENGE } from './lesson-mode';

const CHOOSE_PRACTICE = 'scratch-gui/lesson-practice/CHOOSE';
const ANSWER_PRACTICE = 'scratch-gui/lesson-practice/ANSWER';
const ADD_TIME = 'scratch-gui/lesson-practice/ADD_TIME';
const MARK_TOLD = 'scratch-gui/lesson-practice/MARK_TOLD';
const FINISH = 'scratch-gui/lesson-practice/FINISH';

/** 形: 選ぶ所・時間を計って解く・答えを見ながら解く・結果。 */
export const PRACTICE_MODES = Object.freeze({
    CHOOSE: 'choose',
    TIMED: 'timed',
    OPEN: 'open',
    RESULT: 'result',
});
const { CHOOSE, TIMED, OPEN, RESULT } = PRACTICE_MODES;

const initialState = null;

const begin = (lessonId, at, mode = CHOOSE) => ({
    lessonId,
    mode,
    // いまの問題（チャレンジ id）
    at,
    // チャレンジ id → `{values, answered}`（answer-problem.js と同じ形）
    answers: {},
    // かかった時間（ms）
    ms: 0,
    // 答えていない所を、もう知らせたか
    told: false,
    // 点（lib/lessons/answer-problems/practice.js の gradePractice）
    result: null,
    // 「時間を計って解く」を選び、はじめの問題を開いているところか
    isStartingTimed: false,
});

const open = (state, challengeId) => {
    const found = findChallenge(challengeId);
    if (!found) return state;
    const { answerProblem: problem } = found.challenge;
    const lesson = problem && practiceLessonOf(problem.course, challengeId);
    if (!lesson) return null;
    const isFirst = lesson.steps[0].id === challengeId;
    if (!state || state.lessonId !== lesson.id) return begin(lesson.id, challengeId);
    if (state.mode === TIMED) return { ...state, at: challengeId };
    if (state.isStartingTimed && isFirst) return begin(lesson.id, challengeId, TIMED);
    if (state.mode === OPEN && !isFirst) return { ...state, at: challengeId };
    return begin(lesson.id, challengeId);
};

const choose = (state, mode) => {
    const isFirst = findChallenge(state.at).lesson.challenges[0].id === state.at;
    // 計るときは、いつもはじめの問題から。ほかの問題にいるときは、それが開くのを待つ
    if (mode === TIMED && !isFirst) return { ...state, isStartingTimed: true };
    return begin(state.lessonId, state.at, mode);
};

const reducer = function (state = initialState, action) {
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
            return state.isStartingTimed ? { ...state, isStartingTimed: false } : state;
        case CHOOSE_PRACTICE:
            return state.mode === CHOOSE ? choose(state, action.mode) : state;
        case ANSWER_PRACTICE:
            return [TIMED, OPEN].includes(state.mode)
                ? { ...state, answers: answerProblem(state.answers, action.answer) }
                : state;
        case ADD_TIME:
            return state.mode === TIMED && action.ms > 0 ? { ...state, ms: state.ms + action.ms } : state;
        case MARK_TOLD:
            return state.mode === TIMED ? { ...state, told: true } : state;
        case FINISH:
            return state.mode === TIMED ? { ...state, mode: RESULT, result: action.result } : state;
        default:
            return state;
    }
};

/**
 * 解き方を選ぶ。
 * @param {string} mode - PRACTICE_MODES の TIMED か OPEN。
 * @returns {object} action。
 */
const choosePractice = (mode) => ({ type: CHOOSE_PRACTICE, mode });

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
 * @returns {object} action。
 */
const finishPractice = (result) => ({ type: FINISH, result });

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
