// === Smalruby: This file is Smalruby-specific (answer problems: move in the record of a program) ===
// 「1 行ずつ見る」の動き（純粋関数）。`steps` は trace-program.js の記録（次に動く行と、その直前の変数）。
import { TRACE_ERRORS } from './trace-program';

/**
 * 1 つ前の時点から変わった変数。
 * @param {Array<{vars: object}>} steps - 記録。
 * @param {number} position - 見ている時点。
 * @returns {Array<string>} 変数の名前。はじめの時点では空。
 */
export const changedNames = (steps, position) => {
    if (position === 0) return [];
    const before = steps[position - 1].vars;
    const now = steps[position].vars;
    return Object.keys(now).filter((name) => JSON.stringify(before[name]) !== JSON.stringify(now[name]));
};

/**
 * 次に、その行が動く時点。
 * @param {Array<{line: ?number}>} steps - 記録。
 * @param {number} position - 見ている時点。
 * @param {number} line - 問題文の行番号。
 * @returns {?number} 時点。この先は動かなければ null。
 */
export const nextStepAtLine = (steps, position, line) => {
    const found = steps.findIndex((step, i) => i > position && step.line === line);
    return found < 0 ? null : found;
};

/**
 * 記録は途中で切れたが、その行はこの先も動くか（終わらないくり返しの中の行）。
 * 記録の後ろの半分は、どれも終わらないくり返しの中とみなす。
 * @param {{error: ?{kind: string}, steps: Array<{line: ?number}>}} trace - 記録。
 * @param {number} line - 問題文の行番号。
 * @returns {boolean} この先も動くなら true。
 */
export const isCutOff = ({ error, steps }, line) =>
    Boolean(error) &&
    error.kind === TRACE_ERRORS.ENDLESS &&
    steps.slice(Math.floor(steps.length / 2)).some((step) => step.line === line);

/**
 * 表の行の始まりの時点（1 つ前の行の値になったとき。はじめの行は、プログラムのはじめ）。
 * @param {{rowSteps: Array<number>}} trace - 記録。
 * @param {number} row - 表の行（0 から）。
 * @returns {number} 時点。
 */
export const startOfRow = (trace, row) => (row === 0 ? 0 : trace.rowSteps[row - 1]);
