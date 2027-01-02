// === Smalruby: This file is Smalruby-specific (answer problems: judge the choices of the blanks) ===
// 空欄の判定。選んだものを入れたプログラムを VM で動かし、途中で止まらずに、めざす表示になれば正解。
// 表示だけを見ると、配列の番号の外れるまちがいが正解と同じ表示になることがある（docs/lessons/README.md の「VM での記録」）。
import { compareOutput } from './edit-judge';
import { ANSWER_RESULTS } from './judge-answers';
import { fillBlanks, goalOf, sourceOf } from './problem-program';
import { runProgram } from './run-program';

/**
 * 空欄を確かめる。
 * @param {object} course - 問題のコース。
 * @param {object} step - 空欄の問題。
 * @param {object} values - 記号 → 選んだもの。
 * @returns {Promise<{kind: string, keys: ?Array<string>, wrongCount: ?number, reasons: ?Array<string>, record: ?object,
 *   rows: ?Array<object>, isByChance: ?boolean, isCarriedWrong: ?boolean}>} 結果（`ANSWER_RESULTS`）。まだ選んでいないものが
 *   あれば、その記号（`keys`）。ほかは、ちがう数・思いちがいの理由・動かした記録・表示の比べ（`compareOutput`）・まちがいが
 *   あるのに、たまたまめざす表示になったか・引き継いだ空欄（`carried`）にちがうものがあるか。
 */
export const judgeBlanks = async (course, step, values) => {
    const names = Object.keys(step.blanks);
    const keys = names.filter((name) => !values[name]);
    if (keys.length > 0) return { kind: ANSWER_RESULTS.EMPTY, keys };
    const record = await runProgram(sourceOf(course, fillBlanks(step.src, values)));
    const rows = compareOutput(record.out, await goalOf(course, step));
    const isGoal = !record.error && rows.every(({ same }) => same);
    // 空欄が多いと、まちがいどうしで打ち消し合って、めざす表示になる組がある（引き継いだ空欄もまちがえたとき）
    const wrong = names.filter((name) => values[name] !== step.key[name]);
    const isRight = isGoal && wrong.length === 0;
    return {
        kind: isRight ? ANSWER_RESULTS.RIGHT : ANSWER_RESULTS.WRONG,
        wrongCount: wrong.length,
        reasons: wrong.map((name) => ((step.why || {})[name] || {})[values[name]]).filter(Boolean),
        isByChance: isGoal && !isRight,
        isCarriedWrong: wrong.some((name) => step.carried && step.carried.names.includes(name)),
        record,
        rows,
    };
};
