import { ja } from '../../lib/lessons/answer-problems/answer.locale';

/**
 * 答えを書く問題の画面の文言。文は lib/lessons/answer-problems/answer.locale.js（3 つの locale）。
 * @param {string} key - `gui.lessons.answer.` の後ろ。
 * @returns {object} message descriptor。
 */
export const answerMessage = (key) => {
    const id = `gui.lessons.answer.${key}`;
    return { id, defaultMessage: ja[id] };
};

/**
 * 問題文と同じ形の行番号。
 * @param {number} line - 問題文の行番号（1 から）。
 * @returns {string} `(01)` の形。
 */
export const lineLabel = (line) => `(${String(line).padStart(2, '0')})`;
