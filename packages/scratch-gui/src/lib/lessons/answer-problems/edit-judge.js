// === Smalruby: This file is Smalruby-specific (answer problems: judge a program the student wrote) ===
// 書きかえの判定。めざす表示になり、元の数をほかの数に替えても正しければ、正解。
// 書き方は問わない。答えの数をそのまま書いただけのもの・元の数の行を消したものは、正解にしない。
//
// `planEdit` が動かすプログラムを並べ、`runEditPlan` が VM で動かし、`judgeEdit` が結果から決める。`checkEdit` は、その全部。
import { wrappedLines } from '@smalruby/ja-notation';
import { sourceOf } from './problem-program';
import { runProgram } from './run-program';

/** 正解にならない理由。 */
export const EDIT_REASONS = Object.freeze({
    // 途中で止まった
    ERROR: 'error',
    // めざす表示とちがう
    OUTPUT: 'output',
    // 表示は合っているが、元の数の行が無い
    MISSING_LINE: 'missing-line',
    // 表示は合っているが、ほかの数にすると合わない
    OTHER_NUMBERS: 'other-numbers',
});

const WORD_RE = /[A-Za-z0-9_]/;
const TOKEN_RE = /[A-Za-z0-9_]+|\S/g;
// 字句の間。改行（と行末のコメント）は、かっこの中のものだけを空白と同じに読む（`findWritings`）
const GAP = '(?:\\s|[#＃][^\\n]*\\n)*';

const escapeRegExp = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/**
 * 半角の文字と、同じ意味の全角の文字（ja-notation は、同じものとして読む）。
 * @param {string} ch - 1 文字。
 * @returns {string} どちらにも合う正規表現の部分。
 */
const eitherWidth = (ch) => {
    if (!/[!-~]/.test(ch)) return escapeRegExp(ch);
    return `[${escapeRegExp(ch)}${String.fromCharCode(ch.charCodeAt(0) + 0xfee0)}]`;
};

/**
 * `mizu < 70` のような元の書き方を、空白・改行と全角・半角のちがいを気にせずに探す正規表現。
 * 名前や数の途中（`omizu < 70`・`mizu < 700`）には合わない。
 * @param {string} text - 元の書き方。
 * @returns {RegExp} 正規表現（1 つめの組は、前の 1 文字）。
 */
const looseRegExp = (text) => {
    const body = text
        .match(TOKEN_RE)
        .map((token) => [...token].map(eitherWidth).join(''))
        .join(GAP);
    const word = 'A-Za-z0-9_Ａ-Ｚａ-ｚ０-９';
    const before = WORD_RE.test(text[0]) ? `(^|[^${word}])` : '()';
    const after = WORD_RE.test(text[text.length - 1]) ? `(?![${word}])` : '';
    return new RegExp(before + body + after, 'gm');
};

const TEXT_RE = /"[^"]*"|'[^']*'|「[^」]*」|“[^”]*”/g;

// 文字列の中の記号は、コメントの始まりではない。`//` は、どのコースでも割り算（整数の商）
const isInComment = (before) => /[#＃]/.test(before.replace(TEXT_RE, ''));

/**
 * 元の書き方が、プログラムのどこにあるか。かっこの中の改行は、日本語タブと同じに、前の行の続きとして読む。
 * かっこの外の改行をまたぐもの・コメントの中から次の行へ続くものは、数えない。
 * @param {string} program - プログラム。
 * @param {string} from - 元の書き方。
 * @returns {Array<{start: number, end: number, before: string, lineBreaks: number}>} 初めと終わりの位置・同じ行の、
 *   そこより前・中にある改行の数。
 */
const findWritings = (program, from) => {
    const found = [...program.matchAll(looseRegExp(from))].map((match) => {
        const start = match.index + match[1].length;
        const end = match.index + match[0].length;
        return {
            start,
            end,
            before: program.slice(program.lastIndexOf('\n', start - 1) + 1, start),
            lineBreaks: program.slice(start, end).split('\n').length - 1,
        };
    });
    if (found.every(({ lineBreaks }) => lineBreaks === 0)) return found;
    const wrapped = new Set(wrappedLines(program));
    return found.filter(({ start, before, lineBreaks }) => {
        if (lineBreaks === 0) return true;
        const line = program.slice(0, start).split('\n').length;
        return (
            !isInComment(before) &&
            Array.from({ length: lineBreaks }, (_, i) => line + 1 + i).every((n) => wrapped.has(n))
        );
    });
};

/**
 * プログラムの元の数を、ほかの数に替える（書いてある所を全部）。止まった行の番号がずれないように、中にあった改行は残す。
 * @param {string} program - プログラム。
 * @param {Array<string>} alt - `[元の書き方, 替えたあと]`。
 * @returns {string} 替えたプログラム（元の書き方が無ければ、そのまま）。
 */
export const replaceNumbers = (program, [from, to]) => {
    // 改行を入れても続きの行になる所（かっこの中）
    const inside = Math.max(to.lastIndexOf('['), to.lastIndexOf('(')) + 1;
    let done = 0;
    const parts = findWritings(program, from).map(({ start, end, lineBreaks }) => {
        const kept = program.slice(done, start);
        done = end;
        return kept + to.slice(0, inside) + '\n'.repeat(lineBreaks) + to.slice(inside);
    });
    return parts.join('') + program.slice(done);
};

/**
 * 数を替えた所（文で見せる）。生徒が書いた行の頭から、替えた数まで（`i を 1 から 3 まで`）。改行してあっても 1 行にする。
 * コメントの中は数えない。
 * @param {string} program - 生徒が書いたプログラム。
 * @param {Array<string>} alt - `[元の書き方, 替えたあと]`。
 * @returns {{change: string, places: number}} 初めの 1 か所（元の書き方がコメントにしか無ければ、替えたあとの数だけ）と、
 *   替えた所の数。
 */
const changedPlaces = (program, [from, to]) => {
    const found = findWritings(program, from)
        .filter(({ before }) => !isInComment(before))
        .map(({ before }) => (before + to).trim());
    return { change: found.length > 0 ? found[0] : to, places: found.length };
};

/**
 * 表示の行を、めざす表示と並べる。行の終わりの空白のちがいは見ない。
 * @param {Array<string>} out - いまの表示。
 * @param {Array<string>} goal - めざす表示。
 * @returns {Array<{now: ?string, goal: ?string, same: boolean}>} 行ごとの組（無い行は null）。
 */
export const compareOutput = (out, goal) =>
    Array.from({ length: Math.max(out.length, goal.length) }, (_row, i) => {
        const now = i < out.length ? out[i] : null;
        const want = i < goal.length ? goal[i] : null;
        return { now, goal: want, same: now !== null && want !== null && now.trimEnd() === want.trimEnd() };
    });

const isGoal = ({ out, error, goal }) => !error && compareOutput(out, goal).every((row) => row.same);

/**
 * 書いたプログラムを確かめるために、動かすプログラム。はじめは書いたまま、続きは元の数を替えたもの（`alt`）。
 * @param {object} course - 問題のコース。
 * @param {object} step - 書きかえの問題。
 * @param {string} program - 生徒が書いたプログラム（冒頭に約束があってもよい）。
 * @returns {{runs: Array<{source: string, answer: string, change: ?string, places: number}>, missingLine: ?string}}
 *   動かす本文と、同じ数にした答えの本文（その表示が、めざす表示）と、数を替えた所（`changedPlaces`。書いたままなら null と 0）・
 *   書いたプログラムから消えている元の行（全部残っていれば null）。
 */
export const planEdit = (course, step, program) => {
    const missing = step.alt.find(([from]) => findWritings(program, from).length === 0);
    const run = (text, answer, changed) => ({
        source: sourceOf(course, text),
        answer: sourceOf(course, answer),
        ...changed,
    });
    return {
        runs: [
            run(program, step.answer, { change: null, places: 0 }),
            ...step.alt.map((alt) =>
                run(replaceNumbers(program, alt), replaceNumbers(step.answer, alt), changedPlaces(program, alt)),
            ),
        ],
        missingLine: missing
            ? step.src
                  .split('\n')
                  .find((row) => row.includes(missing[0]))
                  .trim()
            : null,
    };
};

/**
 * 判定のために動かすプログラム（`planEdit`）を、順に動かす。正解でないと分かったら、続きは動かさない。
 * @param {{runs: Array<{source: string, answer: string}>, missingLine: ?string}} plan - `planEdit` の結果。
 * @param {function(string): Promise<object>} [run] - 1 つを動かす関数。
 * @returns {Promise<Array<object>>} 動かした記録に、めざす表示（`goal`）を足したもの（`judgeEdit` に渡す）。
 */
export const runEditPlan = async ({ runs, missingLine }, run = runProgram) => {
    const results = [];
    for (const { source, answer } of runs) {
        const { out: goal } = await run(answer);
        const result = { ...(await run(source)), goal };
        results.push(result);
        if (!isGoal(result) || missingLine !== null) break;
    }
    return results;
};

/**
 * ほかの数で合わなかった 1 組。
 * @param {object} run - 動かした本文（`planEdit` の `runs` の 1 つ）。
 * @param {string} run.change - 数を替えた所（初めの 1 か所）。
 * @param {number} run.places - 数を替えた所の数。
 * @param {object} result - 動かした結果（`runEditPlan`）。
 * @param {Array<string>} result.out - 表示の行。
 * @param {?object} result.error - 止まったときの誤り。
 * @param {Array<string>} result.goal - めざす表示。
 * @returns {{change: string, places: number, error: ?object, row: ?{line: ?number, now: ?string, goal: ?string}}}
 *   数を替えた所と、その数・止まったときの誤り・初めてちがう表示の行（止まったときは null。`line` は何行めか。1 行だけの表示なら null）。
 */
const counterexampleOf = ({ change, places }, { out, error, goal }) => {
    if (error) return { change, places, error, row: null };
    const rows = compareOutput(out, goal);
    const index = rows.findIndex((row) => !row.same);
    const { now, goal: want } = rows[index];
    return { change, places, error: null, row: { line: rows.length > 1 ? index + 1 : null, now, goal: want } };
};

/**
 * 動かした結果から、正解かを決める（純粋関数）。
 * @param {object} plan - `planEdit` の結果。
 * @param {Array<object>} plan.runs - 動かす本文。
 * @param {?string} plan.missingLine - 消えている元の行。
 * @param {Array<{out: Array<string>, error: ?object, goal: Array<string>}>} results - `runEditPlan` の結果。
 *   正解でないと分かった所で終わっている。
 * @returns {{ok: boolean, reason: ?string, error: ?object, missingLine: ?string, counterexample: ?object,
 *   rows: Array<object>}} 正解か・正解にならない理由（`EDIT_REASONS`）・止まったときの誤り・消えている元の行・
 *   ほかの数で初めて合わなかった 1 組（`counterexampleOf`）・表示の比べ（`compareOutput`）。
 */
export const judgeEdit = ({ runs, missingLine }, results) => {
    const [first] = results;
    const verdict = (reason, counterexample = null) => ({
        ok: reason === null,
        reason,
        error: first.error,
        missingLine: reason === EDIT_REASONS.MISSING_LINE ? missingLine : null,
        counterexample,
        rows: compareOutput(first.out, first.goal),
    });
    if (first.error) return verdict(EDIT_REASONS.ERROR);
    if (!isGoal(first)) return verdict(EDIT_REASONS.OUTPUT);
    if (missingLine !== null) return verdict(EDIT_REASONS.MISSING_LINE);
    const broken = results.findIndex((result) => !isGoal(result));
    if (broken < 0) return verdict(null);
    return verdict(EDIT_REASONS.OTHER_NUMBERS, counterexampleOf(runs[broken], results[broken]));
};

/**
 * 書いたプログラムを動かして、判定する。
 * @param {object} course - 問題のコース。
 * @param {object} step - 書きかえの問題。
 * @param {string} program - 生徒が書いたプログラム。
 * @returns {Promise<object>} `judgeEdit` の結果と、書いたままで動かした記録（`record`。「1 行ずつ見る」に使う）。
 */
export const checkEdit = async (course, step, program) => {
    const plan = planEdit(course, step, program);
    const results = await runEditPlan(plan);
    return { ...judgeEdit(plan, results), record: results[0] };
};
