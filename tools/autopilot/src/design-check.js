'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-check.js — 設計の案と検証の結果に共通の、欄ごとの形の検査（純粋関数・#6126・#6131）。
 * design.js と design-verify.js の両方が使う（どちらかに置くと、読み込みが循環する）。
 */
const { earlierProblems } = require('./consultation');

/** 1 つの案の項目・質問の数と、文の長さの上限（読める量にし、記録を太らせない） */
const MAX_ROWS = 30;
const MAX_TEXT = 1000;
/** 見本の HTML の合計の長さ（記録と答えに残るので、太らせない） */
const MAX_SAMPLE_HTML = 200000;
const ID_RE = /^[A-Za-z]\d{1,3}$/;

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** 文の欄 1 つの検査 */
function textProblems(name, v) {
    const t = str(v);
    return !t ? [`${name} が無い`] : t.length > MAX_TEXT ? [`${name} が長すぎる（${MAX_TEXT} 字まで）`] : [];
}

/** 前の決め（D12） */
function earlierOf(row) { return earlierProblems('前の決め', row.earlier).map((p) => `${row.id}: ${p}`); }

/** 質問の選択肢の検査 */
function optionProblems(id, q) {
    const ok = Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 6 && q.options.every((o) => !textProblems('', o).length);
    if (!ok) return [`${id}: options は 2〜6 個の文にする`];
    return Number.isInteger(q.recommend) && q.recommend >= 0 && q.recommend < q.options.length ? [] : [`${id}: recommend（おすすめの番号。0 から）が無い`];
}

/** 番号の形と重なり。問題のない行だけを返す */
function numberedRows(rows, out) {
    const seen = new Set();
    return rows.filter((row) => {
        if (!isObject(row) || typeof row.id !== 'string' || !ID_RE.test(row.id)) { out.push('項目・質問の番号（id）は T1・Q1 の形にする'); return false; }
        if (seen.has(row.id)) out.push(`${row.id}: 番号が重なっている`);
        seen.add(row.id);
        return true;
    });
}

/**
 * 結果ペイロードの `design` の形（contract.js が呼ぶ）。中身は design.js・design-verify.js が見て、差し戻しに使う。
 * ここに置くのは、contract.js から design.js を読むと循環するため。
 * @param {*} d
 * @returns {string[]}
 */
function designResultErrors(d) {
    if (!isObject(d)) return ['design must be an object'];
    const out = [];
    // 場面を書く worker には EPIC の番号を教えないので、書けない（e4）
    if (d.step !== 'scenes' && (!Number.isInteger(d.epic) || d.epic <= 0)) out.push('design.epic must be a positive integer');
    if (!Number.isInteger(d.run) || d.run <= 0) out.push('design.run must be a positive integer');
    if (d.step !== undefined) {
        if (typeof d.step !== 'string') out.push('design.step must be a string');
        if (!isObject(d.work)) out.push('design.work must be an object');
    } else if (!isObject(d.draft)) out.push('design.draft must be an object');
    return out;
}

module.exports = { MAX_ROWS, MAX_TEXT, MAX_SAMPLE_HTML, ID_RE, str, isObject, textProblems, earlierOf, optionProblems, numberedRows, designResultErrors };
