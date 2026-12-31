'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-timing.js — リリース確認の人間の回にかかった時間の記録の判断（純粋関数）。
 *
 * 見たいのは 3 つ: 依頼から最初の回答まで・人間の判断にかかった時間・確認の往復の数。
 * 測るために人間に作業を頼まない。確認ページの「はじめる」「待っててね」「続ける」が時刻を残し、送る答えに写す（`timing`）。
 * 人間の作業の時刻なので、公開の Issue・PR には書かず、main checkout の状態の置き場にだけ持つ（release-timing-io.js）。
 */
const EVENT_TYPES = ['start', 'first-answer', 'pause', 'resume', 'away', 'submit'];
const EVENTS_MAX = 300;
/** めやすを出すのに要る記録の数。少ないうちは出さない（1 回だけの長い確認に引っぱられないように） */
const ESTIMATE_MIN_RECORDS = 3;

const ms = (v) => { const n = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(n) && n > 0 ? n : null; };
const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    if (!s.length) return null;
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * 新しく聞く件数（観点と「先に答えてほしい」）。前の回から引き継いだものは数えない。テンプレートの `asked()` と同じ決まり。
 * @param {{points:object[], decisions:object[]}} d
 * @returns {number}
 */
function askedItemCount(d) {
    return d.points.filter((p) => !Number.isInteger(p.carriedFrom)).length
        + d.decisions.filter((x) => x.tier === 'now' && !Number.isInteger(x.answeredRound)).length;
}

/**
 * 1 回の確認の記録を作る。timing は閲覧者のページが書いた値なので、知らない種類・数でない時刻・送ったあとの時刻は捨てる。
 * 「はじめる」が無い答え（モニターのダイアログ・古いページ）は、判断の時間を null にする（推測で埋めない）。
 * @param {{epic:number, round:number, requestedAt:*, submittedAt:*, timing?:object, ng?:number}} p
 * @returns {object}
 */
function buildTimingRecord(p) {
    const end = ms(p.submittedAt);
    const t = p.timing && typeof p.timing === 'object' ? p.timing : {};
    const events = (Array.isArray(t.events) ? t.events : []).slice(0, EVENTS_MAX)
        .filter((e) => e && EVENT_TYPES.includes(e.type) && Number.isFinite(e.at) && e.at > 0 && (!end || e.at <= end))
        .sort((a, b) => a.at - b.at);
    const at = (type) => { const e = events.find((x) => x.type === type); return e ? e.at : null; };
    const startedAt = at('start');
    let pausedMs = 0; let pauses = 0; let awayMs = 0; let from = null;
    for (const e of events) {
        if (startedAt == null || e.at < startedAt) continue;
        if (e.type === 'pause' && from == null) { from = e.at; pauses++; }
        if (e.type === 'resume' && from != null) { pausedMs += e.at - from; from = null; }
        // 待っててねのあいだの「離れた」は二重に引かない
        if (e.type === 'away' && from == null && Number.isFinite(e.from) && e.from >= startedAt && e.from < e.at) awayMs += e.at - e.from;
    }
    if (from != null && end) pausedMs += end - from;
    const items = Number.isInteger(t.items) && t.items > 0 && t.items <= 1000 ? t.items : null;
    return {
        epic: p.epic, round: p.round, requestedAt: ms(p.requestedAt), startedAt, firstAnswerAt: at('first-answer'), submittedAt: end,
        pauses, pausedMs, awayMs, workMs: startedAt != null && end ? Math.max(0, end - startedAt - pausedMs - awayMs) : null,
        items, ng: Number.isInteger(p.ng) ? p.ng : null,
    };
}

/**
 * 記録を足す。同じ EPIC・round は 1 件だけ（worker の再実行で増やさない）。前の記録に「はじめる」が無いときだけ置きかえる。
 * @param {object[]} records
 * @param {object} r
 * @returns {{records:object[], changed:boolean}}
 */
function addTimingRecord(records, r) {
    const i = records.findIndex((x) => x.epic === r.epic && x.round === r.round);
    if (i < 0) return { records: [...records, r], changed: true };
    if (records[i].startedAt != null || r.startedAt == null) return { records, changed: false };
    return { records: records.map((x, k) => (k === i ? r : x)), changed: true };
}

/**
 * めやすの時間（分）。前の確認の 1 件あたりの判断の時間の中央値から出す。記録が足りなければ null（ページは出さない）。
 * @param {object[]} records
 * @param {number} items
 * @returns {number|null}
 */
function estimateMinutes(records, items) {
    const per = records.filter((r) => r.workMs > 0 && r.items > 0).map((r) => r.workMs / r.items);
    if (per.length < ESTIMATE_MIN_RECORDS || !(items > 0)) return null;
    return Math.max(1, Math.round(median(per) * items / 60000));
}

/**
 * EPIC ごとのまとめ。往復は、人間が答えを送った回数。依頼から最初の回答・判断の時間は回ごとに出す。
 * @param {object[]} records
 * @returns {Array<{epic:number, roundTrips:number, rounds:object[]}>}
 */
function summarizeTiming(records) {
    const by = new Map();
    for (const r of [...records].sort((a, b) => a.epic - b.epic || a.round - b.round)) {
        if (!by.has(r.epic)) by.set(r.epic, []);
        by.get(r.epic).push({
            round: r.round, items: r.items, ng: r.ng, pauses: r.pauses, pausedMs: r.pausedMs, awayMs: r.awayMs, workMs: r.workMs,
            toStartMs: r.requestedAt && r.startedAt ? Math.max(0, r.startedAt - r.requestedAt) : null,
            toFirstAnswerMs: r.requestedAt && r.firstAnswerAt ? Math.max(0, r.firstAnswerAt - r.requestedAt) : null,
        });
    }
    return [...by].map(([epic, rounds]) => ({ epic, roundTrips: rounds.length, rounds }));
}

/** 時間の長さの文（無いものは「—」） */
function durationText(v) {
    if (v == null) return '—';
    const m = Math.round(v / 60000);
    return m < 1 ? '1 分より短い' : m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 時間 ${m % 60} 分`;
}

/** まとめを Markdown の表にする */
function renderTimingTable(summary) {
    const lines = ['| EPIC | 往復 | round | 依頼 → はじめる | 依頼 → 最初の回答 | 判断の時間 | 待っててね | 離れた時間 | 件数 | 気になる |',
        '|---|---|---|---|---|---|---|---|---|---|'];
    for (const e of summary) {
        for (const r of e.rounds) {
            lines.push(`| #${e.epic} | ${e.roundTrips} | ${r.round} | ${durationText(r.toStartMs)} | ${durationText(r.toFirstAnswerMs)} | ${durationText(r.workMs)} | `
                + `${r.pauses ? `${durationText(r.pausedMs)}（${r.pauses} 回）` : '無し'} | ${r.awayMs ? durationText(r.awayMs) : '無し'} | ${r.items == null ? '—' : r.items} | ${r.ng == null ? '—' : r.ng} |`);
        }
    }
    return lines.join('\n');
}

module.exports = {
    askedItemCount, buildTimingRecord, addTimingRecord, estimateMinutes, summarizeTiming, durationText, renderTimingTable,
};
