'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-marks.js — 確認の画面の絵に付ける印の形・上限・書き方の純粋関数（#6077・EPIC #6006 の B7・D3・D16・D37）。
 *
 * 1 つの印: `{n, round, version, file, x, y}`。round・version・file は release-shots-io.js が置いた絵をそのまま指し、
 * x・y は絵の左上からの割合（0〜100・小数 1 桁）。大きさを変えて見ても同じ所を指す。n は観点の中の番号で、
 * 取り消してもほかの印の番号を変えない（言葉で「2 の所」と書いたあとに、指す先がずれないように）。
 * 人間が書いたデータとして扱い、決まった形のものだけを通す。I/O を持ち込まない。
 */
const { SHOT_VERSION_RE, SHOT_FILE_RE } = require('./release-view');

/** 1 つの絵に付けられる数（D16） */
const MARKS_PER_SHOT = 20;
/** 1 回の答えの全部の印の数。結果のコメント（GitHub は 65536 字まで）に、言葉といっしょに収めるため */
const MARKS_MAX = 100;
const MARK_NO_MAX = 999;
/** 場所の言葉。上の段から、左・中央・右の順 */
const PLACES = ['左上', '上の中央', '右上', '左の中ほど', 'まん中', '右の中ほど', '左下', '下の中央', '右下'];
/** 確認の画面（テンプレート）に渡す決まり。同じ値を 2 か所に書かないため */
const MARK_RULES = { perShot: MARKS_PER_SHOT, max: MARKS_MAX, places: PLACES };

const inside = (v) => typeof v === 'number' && v >= 0 && v <= 100;
const round1 = (v) => Math.round(v * 10) / 10;
const shotPath = (m) => `round-${m.round}/${m.version}/${m.file}`;

/**
 * 印の一覧を確かめて、決まった形にそろえる。
 * @param {*} list 無ければ空とみなす
 * @returns {object[]|null} 1 つでも形が違えば null
 */
function cleanMarks(list) {
    if (list == null) return [];
    if (!Array.isArray(list) || list.length > MARKS_MAX) return null;
    const out = [];
    const numbers = new Set();
    const perShot = new Map();
    for (const m of list) {
        if (!m || !Number.isInteger(m.n) || m.n < 1 || m.n > MARK_NO_MAX || numbers.has(m.n)) return null;
        if (!Number.isInteger(m.round) || m.round < 1 || typeof m.version !== 'string' || !SHOT_VERSION_RE.test(m.version)) return null;
        if (typeof m.file !== 'string' || !SHOT_FILE_RE.test(m.file) || !inside(m.x) || !inside(m.y)) return null;
        const count = (perShot.get(shotPath(m)) || 0) + 1;
        if (count > MARKS_PER_SHOT) return null;
        perShot.set(shotPath(m), count);
        numbers.add(m.n);
        out.push({ n: m.n, round: m.round, version: m.version, file: m.file, x: round1(m.x), y: round1(m.y) });
    }
    return out;
}

/** 絵の中の場所を言葉にする */
function markPlace({ x, y }) {
    const third = (v) => Math.min(2, Math.floor(v * 3 / 100));
    return PLACES[third(y) * 3 + third(x)];
}

/** 置き場に無い絵に付いた印（撮り直しで外れた絵のものも） */
function unknownMarks(marks, records) {
    const known = new Set((records || []).filter((r) => r.file).map(shotPath));
    return (marks || []).filter((m) => !known.has(shotPath(m)));
}

/** 人間と AI が読む行。絵ごとに 1 行にまとめ、置き場の中のファイルの場所を付ける */
function marksLines(marks) {
    const byShot = new Map();
    for (const m of marks || []) byShot.set(shotPath(m), [...(byShot.get(shotPath(m)) || []), m]);
    return [...byShot].map(([file, list]) => `絵 \`${file}\` の${list.map((m) => `印 ${m.n}: 左から ${m.x}%・上から ${m.y}%（${markPlace(m)}）`).join('、')}`);
}

module.exports = { MARKS_PER_SHOT, MARKS_MAX, MARK_RULES, cleanMarks, markPlace, unknownMarks, marksLines };
