// === Smalruby: This file is Smalruby-specific (answer problems: judge the choices of the blanks) ===
// 空欄の判定（純粋関数）。選んだものを入れたプログラムを実行器で追い、めざす表示になれば正解。
// VM の表示だけを見ると、番号の外れるまちがいが正解と同じ表示になることがある（docs/lessons/README.md の「実行器で使える書き方」）。
import { compareOutput } from './edit-judge';
import { ANSWER_RESULTS } from './judge-answers';
import { fillBlanks, goalOf, sourceOf } from './problem-program';
import { traceProgram } from './trace-program';

/**
 * 空欄を確かめる。
 * @param {object} course - 問題のコース。
 * @param {object} step - 空欄の問題。
 * @param {object} values - 記号 → 選んだもの。
 * @returns {{kind: string, keys: ?Array<string>, wrongCount: ?number, reasons: ?Array<string>, trace: ?object,
 *   rows: ?Array<object>}} 結果（`ANSWER_RESULTS`）。まだ選んでいないものがあれば、その記号（`keys`）。ほかは、ちがう数・
 *   思いちがいの理由・実行器の記録・表示の比べ（`compareOutput`）。
 */
export const judgeBlanks = (course, step, values) => {
    const names = Object.keys(step.blanks);
    const keys = names.filter((name) => !values[name]);
    if (keys.length > 0) return { kind: ANSWER_RESULTS.EMPTY, keys };
    const trace = traceProgram(sourceOf(course, fillBlanks(step.src, values)));
    const rows = compareOutput(trace.out, goalOf(course, step));
    const isRight = !trace.error && rows.every(({ same }) => same);
    const wrong = isRight ? [] : names.filter((name) => values[name] !== step.key[name]);
    return {
        kind: isRight ? ANSWER_RESULTS.RIGHT : ANSWER_RESULTS.WRONG,
        wrongCount: wrong.length,
        reasons: wrong.map((name) => ((step.why || {})[name] || {})[values[name]]).filter(Boolean),
        trace,
        rows,
    };
};
