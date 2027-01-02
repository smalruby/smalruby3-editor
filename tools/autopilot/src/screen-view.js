'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-view.js — EPIC を作らない小さな PR の確認の画面に、何を並べるかの純粋関数（#6118・EPIC #6034 の C2）。
 *
 * 画面は EPIC の確認と同じもの（templates/release-check/template.html）を使い、ここでは「合意した絵」の所に前の画面を入れたデータを作る。
 * 見る点は PR の分け（screen-sort.js）のもの。点の番号は分け直すたびに振り直すので、絵は番号でなく題で探す。
 * I/O・時計を持ち込まない（絵は release-shots-io.js、HTTP は screen-view-http.js）。
 */
const { latestOf, shotTitle, pairWith } = require('./release-view');
const { shortVersion } = require('./release-version');

/** この PR の画面を、AI が撮り終えて人間に渡したか（作業机・番・版の確かめが同じものを見る） */
const isScreenTurn = (item) => Boolean(item && item.status === 'DoD' && item.hitl && item.screenSort && item.screenSort.kind === 'human' && item.screenSort.shot);

/** 前の画面。無いときは「もともと無い」「撮れなかった」「まだ撮れていない」を書き分ける（D9） */
function beforeSide(title, records) {
    const mine = records.filter((r) => r.title === shotTitle(title));
    const taken = mine.filter((r) => r.file);
    if (taken.length) return latestOf(taken);
    const gap = mine.reduce((a, r) => (!a || r.takenAt > a.takenAt ? r : a), null);
    return { shots: [], version: null, why: !gap ? 'まだ撮れていません（AI が、前の画面をまだ置いていない）'
        : gap.none ? `前の画面は、もともとありません（${gap.missing}）` : `前の画面は、撮れませんでした（${gap.missing}）` };
}

function afterSide(title, records) {
    const mine = records.filter((r) => r.title === shotTitle(title));
    return mine.length ? latestOf(mine) : { shots: [], version: null, why: 'まだ撮れていません（AI が、この点の画面をまだ置いていない）' };
}

/** 答えたときに見ていた絵（直す前）。点の題（まとめ直した点は、もとの題も）で探し、答えたあとに撮ったものは使わない（#6119） */
function answeredSide(point, before, records) {
    if (!before) return null;
    const titles = [point.title, ...(point.parts || [])].map(shotTitle);
    const then = records.filter((r) => titles.includes(r.title) && (!before.at || r.takenAt <= before.at));
    return then.length ? latestOf(then) : { shots: [], version: before.version || null, why: '答えたときの画面は、残っていません' };
}

/**
 * 見る点ごとの絵と、画面の言葉。
 * @param {{sort:object, item:object, after:object[], before:object[], previewUrl:(string|null), points?:object[], talks?:object}} p sort は板の screenSort（screen-sort.js の sortView）、
 *   after・before は release-shots-io.js の listShots・listBefore、points は前の答えを付けた観点（release-page.js の形）、talks は点ごとのやりとり
 * @returns {{head:(string|null), previewUrl:(string|null), list:object[], points:object, small:object}} list は画面の観点、points は点ごとの絵（src はまだ無い）
 */
function screenPageData({ sort, item, after, before, previewUrl, points: asked, talks = {} }) {
    const pr = (item.prs || []).find((x) => x.number === sort.pr) || {};
    const list = (sort.points || []).map((p, i) => ({ id: `R${i + 1}`, title: p.title, open: '', do: '', ok: '', source: '', agreed: '', look: '', rest: '', files: p.files || [] }));
    const points = {};
    for (const p of asked || list) {
        const look = (side) => ({ ...side, look: side.shots.length ? '' : p.title });
        const pair = pairWith(p, afterSide(p.title, after), Number.isInteger(p.carriedFrom) ? null : answeredSide(p, p.before, after), talks[p.id]);
        points[p.id] = { ...pair, agreed: look(beforeSide(p.title, before)), now: look(pair.now) };
    }
    return { head: shortVersion(pr.head) || sort.shot || null, previewUrl, list, points, small: { side: '前の画面', reason: sort.reason, when: sort.when } };
}

module.exports = { isScreenTurn, screenPageData };
