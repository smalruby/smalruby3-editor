// === Smalruby: This file is Smalruby-specific (answer problems: what a problem takes from the ones before) ===
// 前の問から持ってくる値: いっしょに見せる表（`showTable`）の値と、引き継いだ空欄（`carried`）の答え。
// 「答えを見ながら」では正しい値、自分の答えで進むときは生徒が書いた値になる。正しい値を画面に出してよいかは、ここだけで決める。

const valuesOf = (answers, id) => (answers[id] && answers[id].values) || {};

/**
 * 問題の画面に出す値。
 * @param {{id: string, showTable: ?string, carried: ?{from: string, names: Array<string>}, key: ?object}} step - 問題。
 * @param {object} answers - 書いた答え（reducers/answer-problem.js の、問題の id → `{values}`）。
 * @param {boolean} isOwn - 前の問から、正しい値ではなく、生徒が書いた値を持ってくるか。
 * @returns {{ownerOf: function(string): string, tableValues: ?object, values: object}}
 *   ownerOf: 欄の key → 書きかえたときに入れる問題の id（自分の答えで進むときの引き継いだ空欄は、もとの問題）。
 *   tableValues: 表に出す、生徒が書いた値。null なら正しい表を出す。
 *   values: 欄の key → 値。
 */
export const earlierAnswers = (step, answers, isOwn) => {
    const { carried = null, id, key, showTable = null } = step;
    const written = valuesOf(answers, id);
    const names = carried ? carried.names : [];
    const earlier = isOwn && carried ? valuesOf(answers, carried.from) : { ...key, ...written };
    return {
        ownerOf: (name) => (isOwn && names.includes(name) ? carried.from : id),
        tableValues: isOwn && showTable ? valuesOf(answers, showTable) : null,
        values: { ...written, ...Object.fromEntries(names.map((name) => [name, earlier[name] || ''])) },
    };
};
