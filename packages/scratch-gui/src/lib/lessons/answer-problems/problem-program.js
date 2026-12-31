// === Smalruby: This file is Smalruby-specific (answer problems: programs and answers of a problem) ===
// 問題のデータ（形は docs/lessons/README.md の「答えを書く問題」）から、プログラムと答えを取り出す。
// 答えはデータに書かず、プログラムを VM で動かして求める（./run-program.js）。
import { settingsSentences } from '@smalruby/ja-notation';
import { isPromise, promiseLineCount } from './program-lines';
import { runProgram } from './run-program';

/**
 * コースの中の問題を、id で探す。
 * @param {object} course - 問題のコース。
 * @param {string} id - 問題の id。
 * @returns {?object} 問題。無ければ null。
 */
export const findStep = (course, id) =>
    course.lessons.flatMap((lesson) => lesson.steps).find((step) => step.id === id) || null;

/**
 * 問題のプログラム（約束の行は入れない）。`srcOf` の問題は、指した問題のもの。
 * @param {object} course - 問題のコース。
 * @param {object} step - 問題。
 * @returns {?string} プログラム。無ければ null。
 */
export const programOf = (course, step) => {
    if (step.src) return step.src;
    const other = step.srcOf ? findStep(course, step.srcOf) : null;
    return (other && other.src) || null;
};

/**
 * プログラムの冒頭に、コースの約束（`settings`）のコメントを付ける。日本語タブに入れる本文・動かす本文は、
 * どれもこれを通す。生徒が約束の行を消しても、同じ意味で動く。書いてあった約束を替えても、プログラムの行番号は変わらない
 * （約束の上の空の行は、約束といっしょに外す。コメントの下にある約束は、行を残して空にする）。
 * @param {object} course - 問題のコース。
 * @param {string} program - プログラム（約束の行があってもよい）。
 * @returns {string} 本文。
 */
export const sourceOf = (course, program) => {
    const text = program.replace(/\r\n/g, '\n');
    const promises = settingsSentences(course.settings || {});
    if (promises.length === 0) return text;
    const rows = text.split('\n').slice(promiseLineCount(text));
    const isComment = (row) => /^\s*(?:#|\/\/|$)/.test(row);
    const firstCode = rows.findIndex((row) => !isComment(row));
    const headerEnd = firstCode < 0 ? rows.length : firstCode;
    return [...promises, ...rows.map((row, i) => (i < headerEnd && isPromise(row) ? '' : row))].join('\n');
};

/**
 * 空欄（`【ア】`）に、選んだものを入れる。同じ記号の空欄には、全部に入る。
 * @param {string} program - 空欄のあるプログラム。
 * @param {object} picks - `{ア: 'i'}`。選んでいない空欄は、そのまま残る。
 * @returns {string} プログラム。
 */
export const fillBlanks = (program, picks) =>
    program.replace(/【(.)】/g, (blank, name) =>
        Object.prototype.hasOwnProperty.call(picks, name) ? picks[name] : blank,
    );

/**
 * 問題といっしょに見せる表。表の問題は自分の表、ほかは `showTable` で指した問題の表。
 * @param {object} course - 問題のコース。
 * @param {object} step - 問題。
 * @returns {Promise<?{names: Array<string>, given: Array<Array<number>>, rows: Array<Array>, record: object}>} 列の名前・
 *   はじめから埋めておく欄（1）と生徒が書く欄（0）・正しい値・動かした記録（`runProgram`）。表を見せない問題は null。
 */
export const tableOf = async (course, step) => {
    const owner = step.kind === 'table' ? step : step.showTable && findStep(course, step.showTable);
    if (!owner || !owner.probe || !owner.src) return null;
    const record = await runProgram(sourceOf(course, owner.src), { probe: owner.probe });
    return { names: owner.names || owner.probe.cols, given: owner.given, rows: record.rows, record };
};

/**
 * 記録から、問いごとの回数を取り出す。
 * @param {object} record - 動かした記録（`runProgram`）。
 * @param {Array<{of: string, line: number}>} questions - 回数の問い。
 * @returns {Array<number>} 問いごとの回数（一度も動かない行は 0）。
 */
export const countsIn = (record, questions) => questions.map(({ of, line }) => record[of][line] || 0);

/**
 * 回数の問題の答え。
 * @param {object} course - 問題のコース。
 * @param {object} step - 回数の問題。
 * @returns {Promise<Array<number>>} 問いごとの回数（一度も動かない行は 0）。
 */
export const countAnswers = async (course, step) =>
    countsIn(await runProgram(sourceOf(course, programOf(course, step))), step.questions);

/**
 * 正しいプログラム（空欄を正しく埋めたもの・書きかえの答え）。
 * @param {object} step - 空欄か書きかえの問題。
 * @returns {string} プログラム。
 */
export const answerProgramOf = (step) => (step.kind === 'edit' ? step.answer : fillBlanks(step.src, step.key));

/**
 * めざす表示（正しいプログラムを動かしたときの表示）。
 * @param {object} course - 問題のコース。
 * @param {object} step - 空欄か書きかえの問題。
 * @returns {Promise<Array<string>>} 表示の行。
 */
export const goalOf = async (course, step) => (await runProgram(sourceOf(course, answerProgramOf(step)))).out;
