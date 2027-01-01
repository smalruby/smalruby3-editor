// === Smalruby: This file is Smalruby-specific (answer problems: the line numbers of the problem) ===
// 日本語タブの本文は、冒頭の「問題の約束」（`# すべての配列の添字は 1 から始まる。` など）も 1 行に数える。
// 問題文の行番号は、約束の次の行が (01)。この 2 つの番号を対応させる。
import { withSettings } from '@smalruby/ja-notation';

/**
 * 約束の 1 行か（約束の文は、空の設定で書き直すと消える）。
 * @param {string} row - 本文の 1 行。
 * @returns {boolean} 約束なら true。
 */
export const isPromise = (row) => row.trim() !== '' && withSettings(row, {}) === '';

/**
 * 冒頭の約束が、何行あるか。約束と約束のあいだの空の行も数える。ふつうのコメントは、プログラムの行に数える。
 * @param {string} source - 日本語タブの本文。
 * @returns {number} 行の数。
 */
export const promiseLineCount = (source) => {
    const rows = source.split('\n');
    let count = 0;
    for (let i = 0; i < rows.length; i++) {
        if (isPromise(rows[i])) count = i + 1;
        else if (rows[i].trim() !== '') break;
    }
    return count;
};

/**
 * エディタの行を、問題文の行番号にする。
 * @param {string} source - 日本語タブの本文。
 * @param {number} editorLine - エディタの行（1 から）。
 * @returns {?number} 問題文の行番号（1 から）。約束の行には番号が無いので null。
 */
export const toProgramLine = (source, editorLine) => {
    const line = editorLine - promiseLineCount(source);
    return line >= 1 ? line : null;
};

/**
 * 問題文の行番号を、エディタの行にする。
 * @param {string} source - 日本語タブの本文。
 * @param {number} programLine - 問題文の行番号（1 から）。
 * @returns {number} エディタの行（1 から）。
 */
export const toEditorLine = (source, programLine) => programLine + promiseLineCount(source);
