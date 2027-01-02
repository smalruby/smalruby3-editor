'use strict';
// SPDX-License-Identifier: MIT
/**
 * merged.js — 人間が GitHub でマージしたあとの「受け取りました」の知らせ・開き直した Issue の見分け・戻ったときの読み直しの
 * 間隔・親の種類の判断の**純粋関数**（#6166・EPIC #6055 の M1・M5・B1）。
 *
 * マージしたか・閉じたかは human-action.js の `prFate` の 1 か所で決める。ここは、それを読んだあと**いつまで何を覚えるか**だけを決める。
 * I/O・時計を持ち込まない（置き場と読み取りは merged-io.js）。
 */
const { prFate } = require('./human-action');

/** 片づいたあとも、マージを読んでからこの時間は知らせを出す（D16） */
const NOTICE_MS = 10 * 60_000;
/** 片づけてから Project の一覧に反映されるまでの遅れ。このあいだは「開き直した」とみなさない（D72） */
const SETTLE_MS = 120_000;
/** 同じ PR を読み直す間隔（D17） */
const REREAD_MS = 30_000;
/** 覚えておく「片づいたマージ」の数。古いものから忘れる */
const MAX_SETTLED = 300;

const ended = (it) => it.status === 'Close' || it.status === 'Done';
/** まだ Issue を閉じられていない片づけ（merge-tidy.js の tidyView）。Status が Close でも、片づいたとはみなさない（D27） */
const closing = (tidies, n) => (tidies || []).find((x) => x.issue === Number(n) && x.kind === 'merged' && x.left.includes('close')) || null;
const emptyMerged = () => ({ items: {}, settled: {}, parents: {} });

/**
 * マージを受け取ったことを覚える。同じ PR なら、読んだ時刻を変えない。
 * @param {object} store
 * @param {object} row 板の行
 * @param {{now:number, pr?:number}} o pr は、板の PR の様子がまだ古いとき（tick が先に気づいたとき）の番号
 * @returns {object}
 */
function noteMerged(store, row, { now, pr }) {
    const fate = prFate(row);
    const number = fate.state === 'merged' ? fate.pr.number : pr;
    if (!number || (store.items[row.issue] && store.items[row.issue].pr === number)) return store;
    // 🧱 infra の小さなタスクは、本番に出て Issue が閉じるまで片づいていない（D24）。EPIC の子は、いまと同じ（D74）
    const kid = Boolean(row.parent && row.parent.number != null && row.parent.epic !== false);
    const infra = (row.labels || []).includes('🧱 infra') && !kid;
    return { ...store, items: { ...store.items, [row.issue]: { pr: number, readAt: now, cleanedAt: null, infra } } };
}

/**
 * 板を読み直したあとの記録。新しいマージを足し、片づいたものを見て、用の済んだ知らせを消す。
 * @param {object} store
 * @param {{rows:object[], items:(object[]|null), now:number, tidies?:object[]}} o rows は板の行、items は Project の一覧（終わったものも入る。読めていなければ null）、tidies は残っている片づけ
 * @returns {object}
 */
function reconcileMerged(store, { rows, items, now, tidies }) {
    let next = store;
    for (const row of rows) if (row.hitl && prFate(row).state === 'merged') next = noteMerged(next, row, { now });
    const keep = {};
    const settled = { ...next.settled };
    for (const [n, rec] of Object.entries(next.items)) {
        const it = items && items.find((x) => x.issue === Number(n));
        const row = rows.find((x) => x.issue === Number(n));
        const done = Boolean(items) && !closing(tidies, n) && (!it || (ended(it) && (!rec.infra || Boolean(it.closedAt))));
        if (!done && rec.cleanedAt && now - rec.cleanedAt >= SETTLE_MS) continue; // 片づいたあと、開き直した（D71）
        if (row && row.epicCloseOffer) continue; // 子が残った EPIC は、［EPIC を閉じる］が人間の番（D25）
        // マージのあとに新しい PR が開いた・閉じた（D32）。まだ片づいていないので、受け取ったと言わない
        if (!done && !rec.cleanedAt && row && ['open', 'closed'].includes(prFate(row).state)) continue;
        if (done && !rec.cleanedAt) settled[n] = { pr: rec.pr, at: now };
        const cleanedAt = rec.cleanedAt || (done ? now : null);
        if (cleanedAt && now - rec.readAt >= NOTICE_MS) continue;
        keep[n] = { ...rec, cleanedAt };
    }
    const old = Object.entries(settled).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_SETTLED);
    return { ...next, items: keep, settled: Object.fromEntries(old) };
}

/**
 * 前に片づいたマージの PR の番号（無ければ 0）。板にまた出ている Issue は開き直したものなので、この番号までの PR を見ない（D72）。
 */
function settledPr(store, row, now) {
    const s = store.settled[row.issue];
    return s && now - s.at >= SETTLE_MS ? s.pr : 0;
}

/**
 * 作業机の上に出す知らせ。片づくまでと、読んでから 10 分のあいだ。サーバーの本番への作業が失敗したら stopped、3 回続けて Issue を閉じられなければ stuck を付け、文を替える（D73・D27）。
 * @param {object} store
 * @param {object[]} rows 板の行
 * @param {number} now
 * @param {{finished?:object[], tidies?:object[]}} [o] finished は finished.js の publicFinished（failed は、まだ出ていない先の失敗だけ）、tidies は残っている片づけ
 * @returns {{issue:number, stopped?:boolean, stuck?:boolean}[]}
 */
function mergedNotices(store, rows, now, { finished = [], tidies = [] } = {}) {
    const stopped = (n, pr) => finished.some((f) => f.issue === Number(n) && f.pr === pr && (f.failed || []).some((x) => x.where === 'infra'));
    return Object.entries(store.items).filter(([n, rec]) => {
        const row = (rows || []).find((x) => x.issue === Number(n));
        if (row && row.epicCloseOffer) return false;
        // tick が片づけたばかりで、一覧をまだ読み直していない
        const cleaned = rec.cleanedAt || (row && ended(row) && !rec.infra && !closing(tidies, n));
        return !cleaned || now - rec.readAt < NOTICE_MS;
    }).map(([n, rec]) => {
        const left = closing(tidies, n);
        return { issue: Number(n), ...(left && left.stuck ? { stuck: true } : stopped(n, rec.pr) ? { stopped: true } : {}) };
    });
}

/**
 * 親が EPIC か。Project の一覧（閉じたものも載る）→ 親のラベル → 前に分かった答え の順に決める（D35）。分からなければ null。
 * @param {{number:number}} parent
 * @param {{item:(object|null), label?:(boolean|null), kept:Object<number, boolean>}} o
 * @returns {boolean|null}
 */
function parentIsEpic(parent, { item, label, kept }) {
    if (item) return item.kind === 'EPIC' || (item.labels || []).includes('🧭 tracking');
    if (label != null) return label;
    return kept[parent.number] == null ? null : kept[parent.number];
}

/** モニターに戻ったときに読んでよいか。認証で止まっているときと、API の残りが少ないときは読まない（D22） */
function canReread({ now, last, pausedBy, skipLowPriority }) {
    return pausedBy !== 'auth' && !skipLowPriority && (last == null || now - last >= REREAD_MS);
}

module.exports = {
    NOTICE_MS, SETTLE_MS, REREAD_MS, emptyMerged, noteMerged, reconcileMerged, settledPr, mergedNotices, parentIsEpic, canReread,
};
