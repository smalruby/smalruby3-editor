// === Smalruby: This file is Smalruby-specific (answer problems: what the student wrote) ===
// 答えを書く問題（docs/lessons/README.md の「答えを書く問題」）で、生徒が書いた答え。チャレンジ id →
// `{values: {欄の key: 書いた文字}, answered: 1 回答えたか・答えを見たか}`。
// ページを開いているあいだだけ持つ。端末にもサーバーにも残さない。できた印は lesson-mode の記録（progress）。
import { CLEAR_PROGRESS } from './lesson-mode';

const SET_ANSWERS = 'scratch-gui/answer-problem/SET_ANSWERS';
const SET_ANSWER = 'scratch-gui/answer-problem/SET_ANSWER';
const MARK_ANSWERED = 'scratch-gui/answer-problem/MARK_ANSWERED';

const initialState = {};
export const EMPTY_ANSWER = Object.freeze({ values: Object.freeze({}), answered: false });

const reducer = function (state = initialState, action) {
    const entry = state[action.challengeId] || EMPTY_ANSWER;
    const update = (changes) => ({ ...state, [action.challengeId]: { ...entry, ...changes } });
    switch (action.type) {
        case SET_ANSWER:
            return update({ values: { ...entry.values, [action.key]: action.value } });
        case SET_ANSWERS:
            return update({ values: action.values });
        case MARK_ANSWERED:
            return entry.answered ? state : update({ answered: true });
        // 共有のパソコンで「自分の記録ではない」と答えたとき。前の人の答えも消す
        case CLEAR_PROGRESS:
            return initialState;
        default:
            return state;
    }
};

/**
 * 1 つの欄に書いた。
 * @param {string} challengeId - チャレンジ。
 * @param {string} key - 欄。
 * @param {string} value - 書いた文字。
 * @returns {object} action。
 */
const setAnswer = (challengeId, key, value) => ({ type: SET_ANSWER, challengeId, key, value });

/**
 * 全部の欄を入れかえる（答えを見たとき）。
 * @param {string} challengeId - チャレンジ。
 * @param {object} values - 欄 → 文字。
 * @returns {object} action。
 */
const setAnswers = (challengeId, values) => ({ type: SET_ANSWERS, challengeId, values });

/**
 * 欄を空にする（もう一度、自分で解くとき）。答えたことは覚えたまま。
 * @param {string} challengeId - チャレンジ。
 * @returns {object} action。
 */
const clearAnswers = (challengeId) => setAnswers(challengeId, {});

/**
 * 1 回答えた・答えを見た（これで動かせるようになる）。
 * @param {string} challengeId - チャレンジ。
 * @returns {object} action。
 */
const markAnswered = (challengeId) => ({ type: MARK_ANSWERED, challengeId });

export {
    clearAnswers,
    reducer as default,
    initialState as answerProblemInitialState,
    markAnswered,
    setAnswer,
    setAnswers,
};
