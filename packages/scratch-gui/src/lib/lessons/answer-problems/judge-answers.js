// === Smalruby: This file is Smalruby-specific (answer problems: judge the fields the student filled in) ===
// 表と回数の答え合わせ（純粋関数）。結果には、正しい値を入れない（画面が出してしまわないように）。
import { isBlankAnswer, isSameAnswer, readNumber } from './read-answer';

/** 答え合わせの結果の種類。空と数でないものは、答えた回数に数えない。 */
export const ANSWER_RESULTS = Object.freeze({
    EMPTY: 'empty',
    NOT_NUMBER: 'notNumber',
    WRONG: 'wrong',
    RIGHT: 'right',
});

/**
 * 表の、生徒が書く欄（上の行から、左の列から）。
 * @param {{given: Array<Array<?number>>, labels: ?Array<string>, rows: Array<Array>}} table - problem-program.js の tableOf の表。
 * @returns {Array<{key: string, label: ?string, row: number, col: number, expected: *}>} 欄。記号（`label`）は、表に `labels` があるときだけ。
 */
export const tableFields = ({ given, labels = null, rows }) =>
    rows
        .flatMap((cells, row) => cells.map((expected, col) => ({ key: `${row}-${col}`, row, col, expected })))
        .filter(({ row, col }) => given[row][col] === 0)
        .map((field, index) => (labels ? { ...field, label: labels[index] } : field));

/**
 * 回数と途中の値の問いの欄。
 * @param {Array} answers - problem-program.js の countAnswers。
 * @returns {Array<{key: string, expected: *}>} 欄。
 */
export const countFields = (answers) => answers.map((expected, index) => ({ key: String(index), expected }));

/**
 * 答え合わせをする。
 * @param {Array<{key: string, expected: *}>} fields - 欄（見る順）。
 * @param {object} values - 欄の key → 書いた文字。
 * @returns {{kind: string, keys: ?Array<string>}} 結果と、あてはまる欄（見る順。正解のときは無い）。
 */
export const judgeFields = (fields, values) => {
    const keysOf = (test) => fields.filter(test).map(({ key }) => key);
    const checks = [
        [ANSWER_RESULTS.EMPTY, ({ key }) => isBlankAnswer(values[key])],
        [
            ANSWER_RESULTS.NOT_NUMBER,
            ({ key, expected }) => typeof expected === 'number' && readNumber(values[key]) === null,
        ],
        [ANSWER_RESULTS.WRONG, ({ key, expected }) => !isSameAnswer(values[key], expected)],
    ];
    for (const [kind, test] of checks) {
        const keys = keysOf(test);
        if (keys.length > 0) return { kind, keys };
    }
    return { kind: ANSWER_RESULTS.RIGHT };
};
