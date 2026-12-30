// === Smalruby: This file is Smalruby-specific (answer problems: a program written line by line) ===

/**
 * 1 行ずつ書いたプログラムを、1 つの文字列にする（字下げと行の番号が、データの中で見たままになる）。
 * @param {...string} rows - 行。
 * @returns {string} プログラム。
 */
export const lines = (...rows) => rows.join('\n');
