// === Smalruby: This file is Smalruby-specific (answer problems: the kinds of problems) ===

/** 問題の種類。 */
export const PROBLEM_KINDS = Object.freeze({
    // 変数の表を埋める
    TABLE: 'table',
    // 実行される回数や、途中の値を答える
    COUNT: 'count',
    // 空欄を選んで埋める
    BLANK: 'blank',
    // プログラムを書きかえる
    EDIT: 'edit',
});
